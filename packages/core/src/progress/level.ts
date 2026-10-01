/**
 * "Where am I on the scale of spoken Arabic?" (CEFR-style levels) and a rough time-to-goal estimate.
 *
 * Pure, no clock, no I/O. The numbers below are ROUGH ESTIMATES for a Hebrew speaker learning spoken
 * Levantine only (no MSA, little reading), not a measurement; the UI must say so.
 */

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

export type LevelEstimate = {
  position: LevelPosition;
  /** The level reached so far (floor of the position). */
  level: Level;
  /** The next level on the scale, or undefined at B2. */
  nextLevel?: Level;
  /** 0..1 progress from `level` to `nextLevel`. */
  fractionToNext: number;
  hoursDone: number;
  hoursToTarget: number;
  hoursToNext: number;
  /** Study hours per month at the daily goal (30 days). */
  hoursPerMonth: number;
  monthsToTarget: number;
  monthsToNext: number;
};

export function levelEstimate(input: {
  sections: readonly LevelSection[];
  completedLessons: number;
  dailyGoalMinutes: number;
}): LevelEstimate {
  const position = levelPosition(input.sections, input.completedLessons);
  const idx = Math.min(Math.floor(position), LEVELS.length - 1);
  const level = LEVELS[idx]!;
  const nextLevel = LEVELS[idx + 1];
  const hoursDone = hoursAt(position);
  const hoursToTarget = Math.max(0, CUMULATIVE_HOURS[TARGET_LEVEL] - hoursDone);
  const hoursToNext = nextLevel ? Math.max(0, CUMULATIVE_HOURS[nextLevel] - hoursDone) : 0;
  const hoursPerMonth = (Math.max(1, input.dailyGoalMinutes) / 60) * 30;
  return {
    position,
    level,
    nextLevel,
    fractionToNext: nextLevel ? position - idx : 1,
    hoursDone,
    hoursToTarget,
    hoursToNext,
    hoursPerMonth,
    monthsToTarget: hoursToTarget / hoursPerMonth,
    monthsToNext: hoursToNext / hoursPerMonth,
  };
}
