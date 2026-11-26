import { describe, expect, it } from 'vitest';
import { LESSON_MINUTES, SCALE_LEVELS, levelEstimate, lessonsToReach, levelPosition, studyPace } from './index';

const sections = [1, 2, 3, 4, 5, 6, 7, 8, 9].map((id) => ({ id, plannedLessons: 40 }));

describe('the plan\'s time to the end of the B2 material', () => {
  it('is two years from the start at 15 minutes a day, and shrinks with a faster pace and with progress', () => {
    const at = (completedLessons: number, pace: number) => levelEstimate({ sections, completedLessons, dailyGoalMinutes: pace }).planMonthsToTarget;
    expect(at(0, 15)).toBeCloseTo(24);
    expect(at(0, 30)).toBeCloseTo(12);
    expect(at(0, 60)).toBeCloseTo(6);
    expect(at(0, 5)).toBeCloseTo(72);
    expect(at(140, 15)).toBeCloseTo(12);
    expect(at(280, 15)).toBe(0);
  });

  it('is never under the time to the next level', () => {
    const e = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 15, lessonMinutes: 200 });
    expect(e.planMonthsToTarget).toBeCloseTo(e.monthsToNext);
  });
});

describe('level', () => {
  it('starts at Pre-A1 with the lessons to the end of the B2 material ahead', () => {
    const e = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 10 });
    expect(e.level).toBe('Pre-A1');
    expect(e.nextLevel).toBe('A1');
    expect(e.lessonsAtTarget).toBe(280); // the end of Section 7
    expect(e.lessonsToTarget).toBe(280);
    expect(e.lessonsToNext).toBe(80); // the end of Section 2
    expect(LESSON_MINUTES).toBe(5);
    expect(e.monthsToTarget).toBeCloseTo((280 * 5) / 10 / 30); // two lessons a day
    expect(e.monthsToNext).toBeCloseTo((80 * 5) / 10 / 30);
    expect(e.plannedLessons).toBe(280); // Sections 8-9 are past the scale (ADR 0027 §6)
    expect(e.completedLessons).toBe(0);
    expect(e.fractionToTarget).toBe(0);
    expect(e.paceSource).toBe('goal');
  });
  it('moves through the section bands of ADR 0027: A1 at the end of Section 2, A2 of 3, B1 of 5, B2 of 7', () => {
    expect(levelPosition(sections, 40)).toBeCloseTo(0.5);
    expect(levelPosition(sections, 80)).toBeCloseTo(1);
    expect(levelPosition(sections, 100)).toBeCloseTo(1.5);
    expect(levelPosition(sections, 120)).toBeCloseTo(2);
    expect(levelPosition(sections, 160)).toBeCloseTo(2.5);
    expect(levelPosition(sections, 200)).toBeCloseTo(3);
    expect(levelPosition(sections, 240)).toBeCloseTo(3.5);
    expect(levelPosition(sections, 280)).toBeCloseTo(4);
    expect(levelPosition(sections, 320)).toBe(4); // Sections 8-9 add no level (ADR 0027 §6)
    expect(levelPosition(sections, 10_000)).toBe(4);
  });
  it('lessonsToReach inverts levelPosition', () => {
    for (const n of [0, 13, 40, 80, 97, 120, 200, 279, 280]) expect(lessonsToReach(sections, levelPosition(sections, n))).toBe(n);
    expect(lessonsToReach(sections, 7)).toBe(280);
  });
  it('shortens with a bigger daily goal and with progress', () => {
    const a = levelEstimate({ sections, completedLessons: 10, dailyGoalMinutes: 10 });
    const b = levelEstimate({ sections, completedLessons: 10, dailyGoalMinutes: 20 });
    const c = levelEstimate({ sections, completedLessons: 20, dailyGoalMinutes: 10 });
    expect(b.monthsToTarget).toBeCloseTo(a.monthsToTarget / 2);
    expect(c.monthsToTarget).toBeLessThan(a.monthsToTarget);
  });
  it('uses paceMinutesPerDay when provided', () => {
    const goal = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 10 });
    const paced = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 10, paceMinutesPerDay: 20, paceSource: 'history' });
    expect(paced.monthsToTarget).toBeCloseTo(goal.monthsToTarget / 2);
    expect(paced.paceSource).toBe('history');
    expect(paced.paceMinutesPerDay).toBe(20);
  });
  it('level labels flip at the boundaries', () => {
    expect(levelEstimate({ sections, completedLessons: 79, dailyGoalMinutes: 10 }).level).toBe('Pre-A1');
    expect(levelEstimate({ sections, completedLessons: 80, dailyGoalMinutes: 10 }).level).toBe('A1');
    expect(levelEstimate({ sections, completedLessons: 120, dailyGoalMinutes: 10 }).level).toBe('A2');
    expect(levelEstimate({ sections, completedLessons: 199, dailyGoalMinutes: 10 }).level).toBe('A2');
    expect(levelEstimate({ sections, completedLessons: 200, dailyGoalMinutes: 10 }).level).toBe('B1');
  });
  it('stops at B2 (ADR 0027 §6): the estimate hits zero there, and Sections 8-9 never raise the level', () => {
    const b2 = levelEstimate({ sections, completedLessons: 280, dailyGoalMinutes: 10 });
    expect(b2.level).toBe('B2');
    expect(b2.position).toBe(4);
    expect(b2.nextLevel).toBeUndefined();
    expect(b2.lessonsToTarget).toBe(0);
    expect(b2.monthsToTarget).toBe(0);
    expect(b2.monthsToNext).toBe(0);
    expect(b2.fractionToTarget).toBe(1);
    const end = levelEstimate({ sections, completedLessons: 360, dailyGoalMinutes: 10 });
    expect(end.level).toBe('B2');
    expect(end.position).toBe(4);
  });
  it('progresses mid-course: section 6 lessons move the position and shorten the way to B2', () => {
    const before = levelEstimate({ sections, completedLessons: 200, dailyGoalMinutes: 10 });
    const after = levelEstimate({ sections, completedLessons: 220, dailyGoalMinutes: 10 });
    expect(after.position).toBeGreaterThan(before.position);
    expect(after.monthsToTarget).toBeLessThan(before.monthsToTarget);
    expect(after.level).toBe('B1');
  });
  it('the learner map stops at the target level', () => {
    expect(SCALE_LEVELS).toEqual(['Pre-A1', 'A1', 'A2', 'B1', 'B2']);
  });
  it('ignores sections without a band or lessons', () => {
    expect(levelPosition([{ id: 0, plannedLessons: 5 }, { id: 1, plannedLessons: 10 }], 5)).toBeCloseTo(0.25);
  });
});

describe('studyPace', () => {
  it('falls back to the daily goal with little history', () => {
    expect(studyPace({ recentXpByDay: [20, 0, 0, 0], dailyGoalMinutes: 10 })).toEqual({
      minutesPerDay: 10,
      fromHistory: false,
      activeDays: 1,
    });
    expect(studyPace({ recentXpByDay: [], dailyGoalMinutes: 15 }).minutesPerDay).toBe(15);
  });
  it('averages XP over the full lookback including idle days', () => {
    // 14 days, 7 active at 20 XP (= 10 min) each → 140 XP / 14 / 2 = 5 min/day
    const days = Array.from({ length: 14 }, (_, i) => (i % 2 === 0 ? 20 : 0));
    const pace = studyPace({ recentXpByDay: days, dailyGoalMinutes: 10 });
    expect(pace.fromHistory).toBe(true);
    expect(pace.activeDays).toBe(7);
    expect(pace.minutesPerDay).toBeCloseTo(5);
  });
});
