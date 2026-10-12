import { describe, expect, it } from 'vitest';
import { newCard, reviewPressure } from '../srs';
import {
  REVIEW_DUE_THRESHOLD, completeStep, continueAction, continueLabel, dailyGoalProgress, dailyGoalXp,
  dayDiff, displayStreak, emptyStreak, lessonOrdinal, lessonXp, recordActivity, reviewXp, stepStatus,
  toLocalDay, unitIdOfLessonId, xpOnDay,
  type PathStep, type StreakState,
} from './index';

describe('localDay', () => {
  it('uses the given time zone', () => {
    const d = new Date('2026-03-31T22:30:00Z');
    expect(toLocalDay(d, 'UTC')).toBe('2026-03-31');
    expect(toLocalDay(d, 'Asia/Jerusalem')).toBe('2026-04-01');
  });
  it('dayDiff across month, leap year and DST', () => {
    expect(dayDiff('2026-01-31', '2026-02-01')).toBe(1);
    expect(dayDiff('2028-02-28', '2028-03-01')).toBe(2);
    expect(dayDiff('2026-03-26', '2026-03-29')).toBe(3);
    expect(dayDiff('2026-02-05', '2026-02-01')).toBe(-4);
  });
});

describe('streak', () => {
  it('same day no-op, next day +1, gap resets, longest kept', () => {
    let s = recordActivity(emptyStreak, '2026-05-01');
    expect(s).toEqual({ current: 1, longest: 1, lastDay: '2026-05-01' });
    expect(recordActivity(s, '2026-05-01')).toBe(s);
    s = recordActivity(s, '2026-05-02');
    s = recordActivity(s, '2026-05-03');
    expect(s.current).toBe(3);
    s = recordActivity(s, '2026-05-06');
    expect(s).toEqual({ current: 1, longest: 3, lastDay: '2026-05-06' });
  });
  it('continues across a month boundary', () => {
    const s = recordActivity({ current: 4, longest: 4, lastDay: '2026-01-31' }, '2026-02-01');
    expect(s.current).toBe(5);
  });
  it('continues across the Israel DST change day', () => {
    // Clocks go forward 2026-03-27 02:00 local; evening activity on consecutive days.
    const tz = 'Asia/Jerusalem';
    const instants = ['2026-03-26T20:00:00Z', '2026-03-27T20:00:00Z', '2026-03-28T20:00:00Z'];
    let s: StreakState = emptyStreak;
    for (const i of instants) s = recordActivity(s, toLocalDay(new Date(i), tz));
    expect(s.current).toBe(3);
  });
  it('displayStreak is 0 once lastDay is older than yesterday', () => {
    const s: StreakState = { current: 7, longest: 9, lastDay: '2026-05-10' };
    expect(displayStreak(s, '2026-05-10')).toBe(7);
    expect(displayStreak(s, '2026-05-11')).toBe(7);
    expect(displayStreak(s, '2026-05-12')).toBe(0);
    expect(displayStreak(emptyStreak, '2026-05-12')).toBe(0);
  });
});

describe('xp', () => {
  it('lesson XP with perfect bonus, never reduced', () => {
    expect(lessonXp({ accuracy: 1 })).toBe(15);
    expect(lessonXp({ accuracy: 0.9 })).toBe(10);
    expect(lessonXp({ accuracy: 0.9, speakCount: 3 })).toBe(16);
    expect(lessonXp({ accuracy: 0.5 })).toBe(10);
    expect(reviewXp()).toBe(10);
  });
  it('xpOnDay and daily goal', () => {
    const log = [
      { amount: 10, source: 'lesson' as const, localDay: '2026-05-01' },
      { amount: 15, source: 'lesson' as const, localDay: '2026-05-02' },
      { amount: 10, source: 'review' as const, localDay: '2026-05-02' },
    ];
    expect(xpOnDay(log, '2026-05-02')).toBe(25);
    expect(xpOnDay(log, '2026-05-03')).toBe(0);
    expect(dailyGoalXp(10)).toBe(20);
    expect(dailyGoalProgress(5, 20)).toEqual({ done: 5, goal: 20, left: 15, fraction: 0.25, reached: false });
    expect(dailyGoalProgress(30, 20)).toMatchObject({ left: 0, fraction: 1, reached: true });
  });
});

describe('path', () => {
  const path: PathStep[] = [
    { kind: 'lesson', lessonId: 'u01.l1' },
    { kind: 'lesson', lessonId: 'u01.l2' },
    { kind: 'checkpoint', unitId: 'u01' },
    { kind: 'lesson', lessonId: 'u02.l1' },
  ];
  it('statuses and locking', () => {
    expect([0, 1, 2].map((i) => stepStatus({ nextIndex: 1 }, i))).toEqual(['done', 'current', 'locked']);
  });
  it('completes only the current step; replay is a no-op', () => {
    const s0 = { nextIndex: 0 };
    expect(completeStep(s0, 2, path)).toBe(s0);
    const s1 = completeStep(s0, 0, path);
    expect(s1).toEqual({ nextIndex: 1 });
    expect(completeStep(s1, 0, path)).toBe(s1);
    expect(completeStep({ nextIndex: 4 }, 4, path)).toEqual({ nextIndex: 4 });
  });
  it('Continue priority', () => {
    expect(REVIEW_DUE_THRESHOLD).toBe(10);
    expect(continueAction({ path, state: { nextIndex: 1 }, dueReviewCount: 9 })).toEqual({ kind: 'lesson', lessonId: 'u01.l2' });
    expect(continueAction({ path, state: { nextIndex: 1 }, dueReviewCount: 10 })).toEqual({ kind: 'review' });
    expect(continueAction({ path, state: { nextIndex: 2 }, dueReviewCount: 0 })).toEqual({ kind: 'checkpoint', unitId: 'u01' });
    expect(continueAction({ path, state: { nextIndex: 4 }, dueReviewCount: 0 })).toEqual({ kind: 'finished' });
    expect(continueAction({ path, state: { nextIndex: 2 }, dueReviewCount: 10 })).toEqual({ kind: 'review' });
    expect(continueAction({ path, state: { nextIndex: 4 }, dueReviewCount: 10 })).toEqual({ kind: 'review' });
  });
  it('Continue starts the section refresh while its gate is closed, even at the end of the path (ADR 0009 §3)', () => {
    const closed = { kind: 'refresh', sectionId: 1, stepId: 'checkpoint:u01', count: 3, endOfPath: false } as const;
    expect(continueAction({ path, state: { nextIndex: 3 }, dueReviewCount: 0, sectionRefresh: closed })).toEqual({ kind: 'refresh', sectionId: 1, count: 3 });
    expect(continueAction({ path, state: { nextIndex: 4 }, dueReviewCount: 0, sectionRefresh: { ...closed, endOfPath: true } })).toEqual({ kind: 'refresh', sectionId: 1, count: 3 });
    expect(continueAction({ path, state: { nextIndex: 3 }, dueReviewCount: 0, sectionRefresh: { kind: 'open' } })).toEqual({ kind: 'lesson', lessonId: 'u02.l1' });
    expect(continueLabel({ kind: 'refresh', sectionId: 1, count: 3 })).toEqual({
      caption: 'רענון סוף הסקשן',
      detail: '3 מילים שלא תרגלתם מזמן',
      accessibilityLabel: 'המשך, רענון סוף הסקשן, 3 מילים שלא תרגלתם מזמן',
    });
  });
  it('Continue uses reviewPressure instead of dueReviewCount when given (ADR 0008 §2)', () => {
    const at1 = { path, state: { nextIndex: 1 } };
    // Pressure below the threshold wins over a high due count (many rare words are due).
    expect(continueAction({ ...at1, dueReviewCount: 20, reviewPressure: 9.9 })).toEqual({ kind: 'lesson', lessonId: 'u01.l2' });
    // Pressure at the threshold wins over a low due count (a few core words are due).
    expect(continueAction({ ...at1, dueReviewCount: 5, reviewPressure: 10 })).toEqual({ kind: 'review' });
    expect(continueAction({ ...at1, dueReviewCount: 0, reviewPressure: REVIEW_DUE_THRESHOLD })).toEqual({ kind: 'review' });
    // A pressure of 0 is a value, not "absent".
    expect(continueAction({ ...at1, dueReviewCount: 50, reviewPressure: 0 })).toEqual({ kind: 'lesson', lessonId: 'u01.l2' });
    // Absent: dueReviewCount as before.
    expect(continueAction({ ...at1, dueReviewCount: 10, reviewPressure: undefined })).toEqual({ kind: 'review' });
    expect(continueAction({ ...at1, dueReviewCount: 9, reviewPressure: undefined })).toEqual({ kind: 'lesson', lessonId: 'u01.l2' });
    // Finished path + pressure: still a review.
    expect(continueAction({ path, state: { nextIndex: 4 }, dueReviewCount: 0, reviewPressure: 10 })).toEqual({ kind: 'review' });
    expect(continueAction({ path, state: { nextIndex: 4 }, dueReviewCount: 0, reviewPressure: 3 })).toEqual({ kind: 'finished' });
  });
  it('Continue with real review pressure: 5 core words due start a review, 12 rare ones do not', () => {
    const now = new Date('2026-06-01T08:00:00Z');
    const due = (n: number, prefix: string) =>
      Array.from({ length: n }, (_, i) => ({ itemId: `${prefix}${i}`, card: { ...newCard(now), due: now.toISOString() } }));
    const core = due(5, 'core');
    const rare = due(12, 'rare');
    const importanceOf = (id: string) => (id.startsWith('core') ? 1 : 5);
    const pressure = (s: typeof core) => reviewPressure(s, now, importanceOf);
    const at1 = { path, state: { nextIndex: 1 } };
    expect(continueAction({ ...at1, dueReviewCount: core.length, reviewPressure: pressure(core) })).toEqual({ kind: 'review' });
    expect(continueAction({ ...at1, dueReviewCount: rare.length, reviewPressure: pressure(rare) })).toEqual({ kind: 'lesson', lessonId: 'u01.l2' });
  });
  it('lessonOrdinal from path ids', () => {
    expect(lessonOrdinal('u01.l1')).toBe(1);
    expect(lessonOrdinal('u04.l12')).toBe(12);
    expect(lessonOrdinal('checkpoint.u01')).toBeUndefined();
  });
  it('unitIdOfLessonId extracts unit from lesson, checkpoint and review ids', () => {
    // Regular lessons
    expect(unitIdOfLessonId('u05.l3')).toBe('u05');
    expect(unitIdOfLessonId('u01.l1')).toBe('u01');
    expect(unitIdOfLessonId('u82.l16')).toBe('u82');
    // Checkpoint lessons
    expect(unitIdOfLessonId('checkpoint.u05')).toBe('u05');
    expect(unitIdOfLessonId('checkpoint.u01')).toBe('u01');
    // Review lessons return undefined
    expect(unitIdOfLessonId('review.2026-10-05')).toBeUndefined();
    expect(unitIdOfLessonId('review.2026-01-01')).toBeUndefined();
    // Invalid ids
    expect(unitIdOfLessonId('invalid')).toBeUndefined();
    expect(unitIdOfLessonId('u05')).toBeUndefined();
    expect(unitIdOfLessonId('')).toBeUndefined();
  });
  it('Continue labels name the destination honestly', () => {
    const lesson = continueLabel(
      { kind: 'lesson', lessonId: 'u01.l2' },
      { lessonType: 'frame', unitTitleHe: 'שלום! מה נשמע?', unitNumber: 1 },
    );
    expect(lesson).toEqual({
      caption: "שיעור 2 · תבניות · כ-5 דק'",
      detail: 'יחידה 1 · שלום! מה נשמע?',
      accessibilityLabel: "המשך, שיעור 2 · תבניות · כ-5 דק', יחידה 1 · שלום! מה נשמע?",
    });
    const story = continueLabel({ kind: 'lesson', lessonId: 'u10.l6' }, { lessonType: 'story', unitNumber: 10 });
    expect(story!.caption).toBe("סיפור · כ-5 דק'");
    expect(story!.accessibilityLabel).toBe("המשך, סיפור · כ-5 דק', יחידה 10");
    expect(continueLabel({ kind: 'checkpoint', unitId: 'u01' }, { unitTitleHe: 'שלום! מה נשמע?', unitNumber: 1 })).toEqual({
      caption: 'אתגר דיבור',
      detail: 'יחידה 1 · שלום! מה נשמע?',
      accessibilityLabel: 'המשך, אתגר דיבור, יחידה 1 · שלום! מה נשמע?',
    });
    expect(continueLabel({ kind: 'review' })).toEqual({
      caption: 'חזרה קצרה',
      accessibilityLabel: 'המשך, חזרה קצרה',
    });
    expect(continueLabel({ kind: 'finished' })).toBeNull();
  });
});
