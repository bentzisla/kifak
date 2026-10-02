import { describe, expect, it } from 'vitest';
import { CUMULATIVE_HOURS, hoursAt, levelEstimate, levelPosition, studyPace } from './index';

const sections = [1, 2, 3, 4, 5].map((id) => ({ id, plannedLessons: 40 }));

describe('level', () => {
  it('starts at Pre-A1 with the full distance ahead', () => {
    const e = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 10 });
    expect(e.level).toBe('Pre-A1');
    expect(e.nextLevel).toBe('A1');
    expect(e.hoursToTarget).toBe(500);
    expect(e.monthsToTarget).toBe(100); // 5 h/month
    expect(e.monthsToNext).toBe(12);
    expect(e.plannedLessons).toBe(200);
    expect(e.completedLessons).toBe(0);
    expect(e.fractionToTarget).toBe(0);
    expect(e.paceSource).toBe('goal');
  });
  it('moves through section bands', () => {
    expect(levelPosition(sections, 20)).toBeCloseTo(0.5);
    expect(levelPosition(sections, 40)).toBeCloseTo(1);
    expect(levelPosition(sections, 60)).toBeCloseTo(1.5);
    expect(levelPosition(sections, 80)).toBeCloseTo(2);
    expect(levelPosition(sections, 100)).toBeCloseTo(2.25);
    expect(levelPosition(sections, 10_000)).toBeCloseTo(3.5);
  });
  it('interpolates hours between anchors', () => {
    expect(hoursAt(1)).toBe(CUMULATIVE_HOURS.A1);
    expect(hoursAt(1.5)).toBe(105);
    expect(hoursAt(9)).toBe(500);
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
    const paced = levelEstimate({
      sections,
      completedLessons: 0,
      dailyGoalMinutes: 10,
      paceMinutesPerDay: 20,
      paceSource: 'history',
    });
    expect(paced.monthsToTarget).toBeCloseTo(goal.monthsToTarget / 2);
    expect(paced.paceSource).toBe('history');
    expect(paced.paceMinutesPerDay).toBe(20);
  });
  it('level labels flip at the anchors', () => {
    expect(levelEstimate({ sections, completedLessons: 40, dailyGoalMinutes: 10 }).level).toBe('A1');
    expect(levelEstimate({ sections, completedLessons: 80, dailyGoalMinutes: 10 }).level).toBe('A2');
  });
  it('ignores sections without a band or lessons', () => {
    expect(levelPosition([{ id: 0, plannedLessons: 5 }, { id: 1, plannedLessons: 10 }], 5)).toBeCloseTo(0.5);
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
