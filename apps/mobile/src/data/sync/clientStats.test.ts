import type { PathStep, SessionEvent, SyncEvent } from '@app/core';
import { ClientStats } from '@app/sync-protocol';
import { describe, expect, it } from 'vitest';

import { idN, session } from '../testing/eventLogContract';
import { computeClientStats, weekStartOf } from './clientStats';

const steps: PathStep[] = [
  { kind: 'lesson', lessonId: 'u01.l1' },
  { kind: 'lesson', lessonId: 'u01.l2' },
  { kind: 'checkpoint', unitId: 'u01' },
  { kind: 'lesson', lessonId: 'u02.l1' },
];

/** A session on `day` that graded these items. */
function played(n: number, day: string, grades: [string, 'again' | 'hard' | 'good' | 'easy'][], over: Partial<SessionEvent> = {}): SessionEvent {
  return session(n, `${day}T09:00:00.000Z`, {
    localDay: day,
    reviews: grades.map(([itemId, grade]) => ({ itemId, grade, at: `${day}T09:00:00.000Z` })),
    ...over,
  });
}

const stats = (over: Partial<Parameters<typeof computeClientStats>[0]> = {}) =>
  computeClientStats({ cardsCount: 0, events: [], steps, completed: new Set<string>(), today: '2026-10-07', ...over });

// 2026-10-04 is a Sunday: the week of Wednesday 10-07 runs 10-04 .. 10-10.
describe('weekStartOf', () => {
  it.each([
    ['2026-10-04', '2026-10-04'], // Sunday
    ['2026-10-05', '2026-10-04'],
    ['2026-10-07', '2026-10-04'],
    ['2026-10-10', '2026-10-04'], // Saturday
    ['2026-10-11', '2026-10-11'],
    ['2026-01-01', '2025-12-28'], // across the year
  ])('%s starts on %s', (day, sunday) => {
    expect(weekStartOf(day)).toBe(sunday);
  });
});

describe('computeClientStats', () => {
  it('is all zero and null for a learner who has not started', () => {
    expect(stats()).toEqual({ learnedItems: 0, strengthenedWeek: 0, currentStepId: null, completedLessons: 0 });
  });

  it('learnedItems is the number of cards', () => {
    expect(stats({ cardsCount: 42 }).learnedItems).toBe(42);
  });

  it('strengthenedWeek counts DISTINCT items graded good or easy, in this Sunday-based week only', () => {
    const events: SyncEvent[] = [
      played(1, '2026-10-03', [['w.old', 'good']]), // the Saturday before: last week
      played(2, '2026-10-04', [['w.a', 'good'], ['w.b', 'easy'], ['w.c', 'again']]), // Sunday: this week
      played(3, '2026-10-06', [['w.a', 'good'], ['w.d', 'hard'], ['w.e', 'easy']]), // w.a again: counted once
      played(4, '2026-10-10', [['w.f', 'good']]), // Saturday: still this week
      played(5, '2026-10-11', [['w.g', 'good']]), // next Sunday: next week
    ];

    expect(stats({ events }).strengthenedWeek).toBe(4); // w.a, w.b, w.e, w.f
  });

  it('on a Sunday the week is just starting: last week does not count', () => {
    const events = [played(1, '2026-10-03', [['w.a', 'good']]), played(2, '2026-10-04', [['w.b', 'good']])];

    expect(stats({ events, today: '2026-10-04' }).strengthenedWeek).toBe(1);
  });

  it('counts every kind of session, and ignores events that are not sessions', () => {
    const events: SyncEvent[] = [
      played(1, '2026-10-05', [['w.a', 'good']], { sessionKind: 'review', stepId: undefined }),
      played(2, '2026-10-05', [['w.b', 'good']], { sessionKind: 'checkpoint', stepId: 'checkpoint:u01' }),
      { id: idN(3), type: 'prefs', createdAt: '2026-10-05T09:00:00.000Z', updatedAt: '2026-10-05T09:00:00.000Z', values: { speechCheck: false } },
      { id: idN(4), type: 'baseline', createdAt: '2026-10-05T09:00:00.000Z', cards: {}, completedSteps: [], xpByDay: { '2026-10-05': 10 } },
    ];

    expect(stats({ events }).strengthenedWeek).toBe(2);
  });

  it('currentStepId is the furthest completed step, even when an earlier one is missing', () => {
    expect(stats({ completed: new Set(['lesson:u01.l1', 'lesson:u01.l2']) }).currentStepId).toBe('lesson:u01.l2');
    expect(stats({ completed: new Set(['lesson:u01.l1', 'checkpoint:u01']) }).currentStepId).toBe('checkpoint:u01');
    expect(stats({ completed: new Set(['lesson:u01.l1', 'lesson:u02.l1']) }).currentStepId).toBe('lesson:u02.l1');
    expect(stats({ completed: new Set(['lesson:u09.l9']) }).currentStepId).toBeNull(); // not on this path
  });

  it('completedLessons counts the lesson steps of the path that are completed, not checkpoints', () => {
    const completed = new Map([
      ['lesson:u01.l1', {}],
      ['lesson:u01.l2', {}],
      ['checkpoint:u01', {}],
      ['lesson:u09.l9', {}], // a lesson that is no longer on the path
    ]);

    expect(stats({ completed }).completedLessons).toBe(2);
  });

  it('is always a valid ClientStats of the protocol, whatever the input', () => {
    const wild = stats({ cardsCount: 1e9, completed: new Set(['lesson:u01.l1']) });

    expect(ClientStats.safeParse(wild).success).toBe(true);
    expect(wild.learnedItems).toBe(100_000);
    expect(ClientStats.safeParse(stats({ cardsCount: Number.NaN })).success).toBe(true);
    // A step id the protocol would not accept becomes null instead of failing every sync.
    expect(stats({ steps: [{ kind: 'lesson', lessonId: 'U01 L1' }], completed: new Set(['lesson:U01 L1']) }).currentStepId).toBeNull();
  });
});

describe('completedLessons and catch-up lessons (ADR 0023 §5)', () => {
  // u01.l2 is a lesson added behind the learner, who completed u01.l1, the checkpoint and u02.l1.
  const completed = new Set(['lesson:u01.l1', 'checkpoint:u01', 'lesson:u02.l1']);
  // One lesson in Section 1 and two in Section 2: A1 is reached at the end of Section 2 (ADR 0027), after 3 lessons.
  const sections = [{ id: 1, plannedLessons: 1 }, { id: 2, plannedLessons: 2 }];

  it('counts completed lessons only (a catch-up lesson not played is not counted)', () => {
    expect(stats({ completed }).completedLessons).toBe(2);
  });

  it('with the level scale, caps the count below the level the catch-up lesson holds back', () => {
    // u01 belongs to A1: 2 lessons are below A1 anyway; 3 completed (the end of Section 2 = A1) is capped to 2.
    const all = new Set([...completed, 'lesson:u02.l2']);
    const four: PathStep[] = [...steps, { kind: 'lesson', lessonId: 'u02.l2' }];
    expect(stats({ steps: four, completed: all }).completedLessons).toBe(3);
    expect(stats({ steps: four, completed: all, sections }).completedLessons).toBe(2);
    expect(stats({ steps: four, completed: new Set([...all, 'lesson:u01.l2']), sections }).completedLessons).toBe(4);
  });
});
