import { describe, expect, it } from 'vitest';

import {
  ACTIVE_GAP_CAP_MS,
  activeSecondsOf,
  LESSON_TIME_MIN_SAMPLES,
  measuredLessonMinutes,
  startActiveClock,
  tickActiveClock,
} from './lessonTime';
import { LESSON_MINUTES, levelEstimate, studyPace } from './level';

describe('active lesson time (ADR 0029 §1)', () => {
  it('sums the gaps between ticks', () => {
    let c = startActiveClock(1_000);
    c = tickActiveClock(c, 11_000);
    c = tickActiveClock(c, 31_000);
    expect(activeSecondsOf(c)).toBe(30);
  });

  it('cuts a pause: a gap over the cap counts as the cap', () => {
    let c = startActiveClock(0);
    c = tickActiveClock(c, 20_000);
    c = tickActiveClock(c, 20_000 + 10 * 60_000); // ten minutes away
    c = tickActiveClock(c, 20_000 + 10 * 60_000 + 5_000);
    expect(c.activeMs).toBe(20_000 + ACTIVE_GAP_CAP_MS + 5_000);
  });

  it('ignores a clock that moved backwards and goes on from there', () => {
    let c = startActiveClock(50_000);
    c = tickActiveClock(c, 40_000);
    expect(c.activeMs).toBe(0);
    c = tickActiveClock(c, 45_000);
    expect(c.activeMs).toBe(5_000);
  });
});

describe('measuredLessonMinutes', () => {
  it('needs enough lessons', () => {
    expect(measuredLessonMinutes(Array.from({ length: LESSON_TIME_MIN_SAMPLES - 1 }, () => 480))).toBeUndefined();
    expect(measuredLessonMinutes(Array.from({ length: LESSON_TIME_MIN_SAMPLES }, () => 480))).toBe(8);
  });

  it('leaves out tap-throughs and broken clocks', () => {
    expect(measuredLessonMinutes([480, 480, 480, 480, 480, 5, 99_999, Number.NaN])).toBe(8);
    expect(measuredLessonMinutes([480, 480, 480, 480, 5])).toBeUndefined();
  });
});

describe('the time left to a level uses the measured lesson length', () => {
  const sections = [{ id: 1, plannedLessons: 60 }];

  it('at the daily goal, longer lessons mean more months', () => {
    const base = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 10 });
    const measured = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 10, lessonMinutes: LESSON_MINUTES * 2 });
    expect(measured.monthsToNext).toBeCloseTo(base.monthsToNext * 2);
  });

  it('from history, the lessons per day stay and the minutes per day follow the measured length', () => {
    const xp = Array.from({ length: 14 }, () => 20); // two lessons a day
    const base = studyPace({ recentXpByDay: xp, dailyGoalMinutes: 5 });
    const measured = studyPace({ recentXpByDay: xp, dailyGoalMinutes: 5, lessonMinutes: LESSON_MINUTES * 2 });
    expect(measured.minutesPerDay).toBeCloseTo(base.minutesPerDay * 2);
    const a = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 5, paceMinutesPerDay: base.minutesPerDay });
    const b = levelEstimate({ sections, completedLessons: 0, dailyGoalMinutes: 5, paceMinutesPerDay: measured.minutesPerDay, lessonMinutes: LESSON_MINUTES * 2 });
    expect(b.monthsToNext).toBeCloseTo(a.monthsToNext);
  });
});
