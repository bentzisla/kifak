import { describe, expect, it } from 'vitest';
import { CUMULATIVE_HOURS, hoursAt, levelEstimate, levelPosition } from './index';

const sections = [1, 2, 3, 4, 5].map((id) => ({ id, plannedLessons: 40 }));

describe('level', () => {
  it('starts at Pre-A1 with the full distance ahead', () => {
    const e = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 10 });
    expect(e.level).toBe('Pre-A1');
    expect(e.nextLevel).toBe('A1');
    expect(e.hoursToTarget).toBe(500);
    expect(e.monthsToTarget).toBe(100); // 5 h/month
    expect(e.monthsToNext).toBe(12);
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
  it('level labels flip at the anchors', () => {
    expect(levelEstimate({ sections, completedLessons: 40, dailyGoalMinutes: 10 }).level).toBe('A1');
    expect(levelEstimate({ sections, completedLessons: 80, dailyGoalMinutes: 10 }).level).toBe('A2');
  });
  it('ignores sections without a band or lessons', () => {
    expect(levelPosition([{ id: 0, plannedLessons: 5 }, { id: 1, plannedLessons: 10 }], 5)).toBeCloseTo(0.5);
  });
});
