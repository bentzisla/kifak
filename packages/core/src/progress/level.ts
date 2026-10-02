/**
 * "Where am I on the scale of spoken Arabic?" (CEFR-style levels) and a rough time-to-goal estimate.
 *
 * Pure, no clock, no I/O. The numbers below are ROUGH ESTIMATES for a Hebrew speaker learning spoken
 * Levantine only (no MSA, little reading), not a measurement; the UI must say so.
 */

import { XP_PER_GOAL_MINUTE } from './xp';

export const LEVELS = ['Pre-A1', 'A1', 'A2', 'B1', 'B2'] as const;
export type Level = (typeof LEVELS)[number];

/** Scale coordinate: Pre-A1 = 0, A1 = 1, A2 = 2, B1 = 3, B2 = 4; fractions are progress toward the next level. */
export type LevelPosition = number;

/**
 * ROUGH ESTIMATE of cumulative guided-study hours needed to reach each level, for a Hebrew speaker learning
 * spoken Levantine only (Hebrew and Arabic share a lot of roots and sounds, which helps). Pre-A1 = 0h.
 * B2 in particular also needs lots of real conversation beyond any app.
 */
export const CUMULATIVE_HOURS: Record<Level, number> = { 'Pre-A1': 0, A1: 60, A2: 150, B1: 300, B2: 500 };

/** Target level of the estimate. */
export const TARGET_LEVEL: Level = 'B2';

/**
 * Calendar days before today used for pace-based time-to-B2 (idle days count as 0 so the estimate
 * reflects real calendar pace, not only energetic study days).
 */
export const PACE_LOOKBACK_DAYS = 14;
/** Need at least this many days with XP in the lookback before trusting history over the daily goal. */
export const PACE_MIN_ACTIVE_DAYS = 2;

/**
 * Where each course section (docs/04 §5, content/course.yaml `cefr`) starts and ends on the scale.
 * 1 = Pre-A1 -> A1, 2 = A1 -> A2, 3 = A2, 4 = A2 -> B1, 5 = B1. Single-level bands are given a width so
 * progress keeps moving: A2 (section 3) covers 2 -> 2.5, then section 4 covers 2.5 -> 3 and B1 (section 5) 3 -> 3.5.
 * Section 0 (sounds) is pre-level and not mapped.
 */
export const SECTION_BANDS: Record<number, readonly [number, number]> = {
  1: [0, 1],
  2: [1, 2],
  3: [2, 2.5],
  4: [2.5, 3],
  5: [3, 3.5],
};

export type LevelSection = { id: number; plannedLessons: number };

/** Hours at a scale coordinate, linear between the level anchors (clamped to 0..B2). */
export function hoursAt(position: LevelPosition): number {
  const p = Math.max(0, Math.min(LEVELS.length - 1, position));
  const lo = Math.floor(p);
  const hi = Math.min(lo + 1, LEVELS.length - 1);
  const a = CUMULATIVE_HOURS[LEVELS[lo]!];
  const b = CUMULATIVE_HOURS[LEVELS[hi]!];
  return a + (b - a) * (p - lo);
}

/** Scale coordinate after `completedLessons` lessons, walking `sections` (course order) through their CEFR bands. */
export function levelPosition(sections: readonly LevelSection[], completedLessons: number): LevelPosition {
  let left = Math.max(0, completedLessons);
  let pos = 0;
  for (const s of sections) {
    const band = SECTION_BANDS[s.id];
    if (!band || s.plannedLessons <= 0) continue;
    const used = Math.min(left, s.plannedLessons);
    pos = band[0] + ((band[1] - band[0]) * used) / s.plannedLessons;
    left -= used;
    if (left <= 0) break;
  }
  return pos;
}

export type StudyPace = {
  /** Average study minutes per calendar day used for the time estimate. */
  minutesPerDay: number;
  /** True when derived from recent XP history; false when falling back to the daily goal. */
  fromHistory: boolean;
  /** Days in the lookback window that had any XP. */
  activeDays: number;
};

/**
 * Average study minutes per calendar day from recent XP.
 * `recentXpByDay` is one entry per lookback day (zeros for idle days). Converts XP → minutes with
 * `XP_PER_GOAL_MINUTE`. Needs ≥ `PACE_MIN_ACTIVE_DAYS` active days; otherwise falls back to the daily goal.
 */
export function studyPace(input: {
  recentXpByDay: readonly number[];
  dailyGoalMinutes: number;
}): StudyPace {
  const goal = Math.max(1, input.dailyGoalMinutes);
  const days = input.recentXpByDay;
  if (days.length === 0) return { minutesPerDay: goal, fromHistory: false, activeDays: 0 };
  const activeDays = days.filter((x) => x > 0).length;
  if (activeDays < PACE_MIN_ACTIVE_DAYS) {
    return { minutesPerDay: goal, fromHistory: false, activeDays };
  }
  const totalXp = days.reduce((a, b) => a + b, 0);
  const minutes = totalXp / days.length / XP_PER_GOAL_MINUTE;
  return {
    minutesPerDay: Math.max(1, Math.min(120, minutes)),
    fromHistory: true,
    activeDays,
  };
}

export type LevelEstimate = {
  position: LevelPosition;
  /** The level reached so far (floor of the position). */
  level: Level;
  /** The next level on the scale, or undefined at B2. */
  nextLevel?: Level;
  /** 0..1 progress from `level` to `nextLevel`. */
  fractionToNext: number;
  /** Lessons finished on the guided path (inputs echoed for UI). */
  completedLessons: number;
  /** Planned lessons across mapped sections (path to ~B1+; B2 still needs outside practice). */
  plannedLessons: number;
  /** 0..1 of cumulative study hours toward B2. */
  fractionToTarget: number;
  hoursDone: number;
  hoursToTarget: number;
  hoursToNext: number;
  /** Study hours per month at the pace used for the estimate (30 days). */
  hoursPerMonth: number;
  /** Minutes/day used for months-to-* (history pace or daily goal). */
  paceMinutesPerDay: number;
  /** Whether the estimate used recent XP history or the daily goal fallback. */
  paceSource: 'history' | 'goal';
  /** Active days in the pace lookback (0 when unknown / goal fallback with no history). */
  paceActiveDays: number;
  monthsToTarget: number;
  monthsToNext: number;
};

export function levelEstimate(input: {
  sections: readonly LevelSection[];
  completedLessons: number;
  dailyGoalMinutes: number;
  /**
   * When set, used for months-to-* instead of `dailyGoalMinutes` (e.g. recent XP pace, or a
   * what-if override). Pass the result of `studyPace` or a manual minutes/day value.
   */
  paceMinutesPerDay?: number;
  /** Defaults to `'history'` when `paceMinutesPerDay` is set, otherwise `'goal'`. */
  paceSource?: 'history' | 'goal';
  paceActiveDays?: number;
}): LevelEstimate {
  const completedLessons = Math.max(0, input.completedLessons);
  const plannedLessons = input.sections.reduce(
    (n, s) => n + (SECTION_BANDS[s.id] ? Math.max(0, s.plannedLessons) : 0),
    0,
  );
  const position = levelPosition(input.sections, completedLessons);
  const idx = Math.min(Math.floor(position), LEVELS.length - 1);
  const level = LEVELS[idx]!;
  const nextLevel = LEVELS[idx + 1];
  const hoursDone = hoursAt(position);
  const targetHours = CUMULATIVE_HOURS[TARGET_LEVEL];
  const hoursToTarget = Math.max(0, targetHours - hoursDone);
  const hoursToNext = nextLevel ? Math.max(0, CUMULATIVE_HOURS[nextLevel] - hoursDone) : 0;
  const paceMinutesPerDay = Math.max(1, input.paceMinutesPerDay ?? input.dailyGoalMinutes);
  const paceSource = input.paceSource ?? (input.paceMinutesPerDay != null ? 'history' : 'goal');
  const hoursPerMonth = (paceMinutesPerDay / 60) * 30;
  return {
    position,
    level,
    nextLevel,
    fractionToNext: nextLevel ? position - idx : 1,
    completedLessons,
    plannedLessons,
    fractionToTarget: targetHours > 0 ? Math.min(1, hoursDone / targetHours) : 1,
    hoursDone,
    hoursToTarget,
    hoursToNext,
    hoursPerMonth,
    paceMinutesPerDay,
    paceSource,
    paceActiveDays: input.paceActiveDays ?? 0,
    monthsToTarget: hoursToTarget / hoursPerMonth,
    monthsToNext: hoursToNext / hoursPerMonth,
  };
}
