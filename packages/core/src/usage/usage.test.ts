import { describe, expect, it } from 'vitest';
import {
  USAGE_DAYS_KEPT,
  USAGE_LESSONS_PER_DAY,
  finishedUsageDays,
  parseUsageLog,
  pruneUsageLog,
  recordUsage,
  skippedKinds,
  withoutUsageDays,
  type UsageLog,
} from './index';

const lesson = (lessonId: string, extra: object = {}) => ({ type: 'lesson' as const, lessonId, firstTryShare: 0.8, ...extra });

describe('recordUsage', () => {
  it('notes a finished lesson with its time, first-try share, answer times and skipped kinds', () => {
    const log = recordUsage({}, '2026-11-22', lesson('u03.l2', {
      activeSeconds: 312.4,
      latencies: [
        { kind: 'tile_build', ms: 9000, firstTryCorrect: true },
        { kind: 'tile_build', ms: 5000, firstTryCorrect: false },
        { kind: 'read_select', ms: 2100, firstTryCorrect: true },
      ],
      skipped: { speak: 2, listen_select: 0 },
    }), false);
    expect(log).toEqual({
      '2026-11-22': {
        lessons: [{ lessonId: 'u03.l2', completed: true, firstTryShare: 0.8, activeSeconds: 312 }],
        kinds: { tile_build: { ms: [9000, 5000], skipped: 0 }, read_select: { ms: [2100], skipped: 0 }, speak: { ms: [], skipped: 2 } },
        lessonsDone: 1,
        reviews: 0,
        goalMet: false,
      },
    });
  });

  it('notes a left lesson with where it was left, counts reviews, and keeps the goal met once it was', () => {
    let log = recordUsage({}, '2026-11-22', { type: 'left', lessonId: 'u03.l2', leftAt: 5, activeSeconds: 40 }, false);
    log = recordUsage(log, '2026-11-22', { type: 'review' }, true);
    log = recordUsage(log, '2026-11-22', { type: 'left', lessonId: 'u03.l3' }, false);
    expect(log['2026-11-22']).toEqual({
      lessons: [{ lessonId: 'u03.l2', completed: false, leftAt: 5, activeSeconds: 40 }, { lessonId: 'u03.l3', completed: false }],
      kinds: {},
      lessonsDone: 0,
      reviews: 1,
      goalMet: true,
    });
  });

  it('does not change the log it was given', () => {
    const before: UsageLog = recordUsage({}, '2026-11-22', lesson('u01.l1'), false);
    const copy = JSON.parse(JSON.stringify(before));
    recordUsage(before, '2026-11-22', lesson('u01.l2', { latencies: [{ kind: 'speak', ms: 1, firstTryCorrect: true }] }), true);
    expect(before).toEqual(copy);
  });

  it('caps the plays listed for a day but keeps counting them', () => {
    let log: UsageLog = {};
    for (let i = 0; i < USAGE_LESSONS_PER_DAY + 3; i++) log = recordUsage(log, '2026-11-22', lesson('u01.l1'), false);
    expect(log['2026-11-22']!.lessons).toHaveLength(USAGE_LESSONS_PER_DAY);
    expect(log['2026-11-22']!.lessonsDone).toBe(USAGE_LESSONS_PER_DAY + 3);
  });

  it('drops days older than the days kept', () => {
    let log = recordUsage({}, '2026-11-10', lesson('u01.l1'), false);
    log = recordUsage(log, '2026-11-16', lesson('u01.l2'), false);
    log = recordUsage(log, '2026-11-22', lesson('u01.l3'), false);
    expect(Object.keys(log).sort()).toEqual(['2026-11-16', '2026-11-22']);
    expect(USAGE_DAYS_KEPT).toBe(7);
    expect(Object.keys(pruneUsageLog({ '2026-11-15': log['2026-11-22']!, '2026-11-14': log['2026-11-22']!, '2026-11-23': log['2026-11-22']! }, '2026-11-22'))).toEqual(['2026-11-15']);
  });
});

describe('finishedUsageDays', () => {
  it('reports the days before today, oldest first, with a median per kind, and never today', () => {
    let log = recordUsage({}, '2026-11-20', lesson('u01.l1', {
      latencies: [3000, 1000, 2000, 10_000].map((ms) => ({ kind: 'tile_build' as const, ms, firstTryCorrect: true })),
      skipped: { speak: 1 },
    }), true);
    log = recordUsage(log, '2026-11-21', { type: 'review' }, false);
    log = recordUsage(log, '2026-11-22', lesson('u01.l2'), false);
    expect(finishedUsageDays(log, '2026-11-22')).toEqual([
      {
        day: '2026-11-20',
        lessons: [{ lessonId: 'u01.l1', completed: true, firstTryShare: 0.8 }],
        kinds: [{ kind: 'speak', count: 0, skipped: 1 }, { kind: 'tile_build', count: 4, medianSeconds: 2.5, skipped: 0 }],
        lessonsDone: 1,
        reviews: 0,
        goalMet: true,
      },
      { day: '2026-11-21', lessons: [], kinds: [], lessonsDone: 0, reviews: 1, goalMet: false },
    ]);
    expect(finishedUsageDays(log, '2026-11-20')).toEqual([]);
    // A week later the two old days are too old to send; the 22nd is the only one left.
    expect(finishedUsageDays(log, '2026-11-29').map((d) => d.day)).toEqual(['2026-11-22']);
  });

  it('withoutUsageDays removes the days that were delivered', () => {
    let log = recordUsage({}, '2026-11-21', { type: 'review' }, false);
    log = recordUsage(log, '2026-11-22', { type: 'review' }, false);
    expect(Object.keys(withoutUsageDays(log, ['2026-11-21']))).toEqual(['2026-11-22']);
  });
});

describe('skippedKinds', () => {
  const ex = (kind: string) => ({ kind }) as never;
  const lessonOf = { exercises: [ex('intro_card'), ex('speak'), ex('listen_select'), ex('speak'), ex('tile_build'), ex('listen_type')] };
  const slot = (authoredIndex: number) => ({ exercise: lessonOf.exercises[authoredIndex]!, authoredIndex });

  it('counts speaking and listening exercises that were never graded, removed up front or passed over', () => {
    // Listening was off: both listening exercises are not in the session. The second speak was passed with the mic off.
    const state = { exercises: [slot(0), slot(1), slot(3), slot(4)], firstTry: { 1: 'correct', 3: 'wrong' } as never };
    expect(skippedKinds(lessonOf, state)).toEqual({ listen_select: 1, listen_type: 1, speak: 1 });
  });

  it('is empty when everything was answered, and never counts other kinds', () => {
    const state = { exercises: [0, 1, 2, 3, 4, 5].map(slot), firstTry: { 1: 'correct', 2: 'almost', 3: 'wrong', 5: 'correct' } as never };
    expect(skippedKinds(lessonOf, state)).toEqual({});
  });
});

describe('parseUsageLog', () => {
  it('reads back what recordUsage wrote', () => {
    const log = recordUsage(recordUsage({}, '2026-11-22', lesson('u03.l2', { activeSeconds: 100, latencies: [{ kind: 'speak', ms: 1500, firstTryCorrect: true }], skipped: { listen_type: 1 } }), true), '2026-11-22', { type: 'left', lessonId: 'r01.l2', leftAt: 3 }, true);
    expect(parseUsageLog(JSON.parse(JSON.stringify(log)))).toEqual(log);
  });

  it('drops anything malformed instead of throwing', () => {
    expect(parseUsageLog(undefined)).toEqual({});
    expect(parseUsageLog([1])).toEqual({});
    expect(
      parseUsageLog({
        'not-a-day': {},
        '2026-11-22': {
          lessons: [{ lessonId: 'בית', completed: true }, { lessonId: 'u01.l1' }, 7, { lessonId: 'u01.l1', completed: true, firstTryShare: 4, activeSeconds: -1 }],
          kinds: { 'Bad Kind': { ms: [1] }, speak: { ms: [5, 'x', -1], skipped: 'many' } },
          reviews: 'two',
          goalMet: 'yes',
        },
      }),
    ).toEqual({ '2026-11-22': { lessons: [{ lessonId: 'u01.l1', completed: true }], kinds: { speak: { ms: [5], skipped: 0 } }, lessonsDone: 0, reviews: 0, goalMet: false } });
  });
});
