/**
 * "Where am I on the scale of spoken Arabic?" (CEFR-style levels) and a rough time-to-goal estimate.
 *
 * Pure, no clock, no I/O. This is the MATERIAL the learner finished, placed on the CEFR scale (ADR 0027 §1), not a
 * measurement; what the app can vouch for is `provenLevel` (./proven.ts). The UI must say so.
 */

import { LESSON_XP, XP_PER_GOAL_MINUTE } from './xp';

/** The scale stops at B2 (ADR 0027 §6): the app never claims C1 or C2. */
export const LEVELS = ['Pre-A1', 'A1', 'A2', 'B1', 'B2'] as const;
export type Level = (typeof LEVELS)[number];

/** Scale coordinate: Pre-A1 = 0, A1 = 1, A2 = 2, B1 = 3, B2 = 4; fractions are progress toward the next level. */
export type LevelPosition = number;

/**
 * Minutes one path lesson takes, for the time estimate: the daily goal counts 2 XP a minute (`XP_PER_GOAL_MINUTE`) and a
 * lesson pays 10 XP (`LESSON_XP`), so 5 minutes. ADR 0027 §4: time comes from the lessons left, not from guided hours.
 * This is the default; a learner with enough measured lessons gets their own average (`measuredLessonMinutes`, ADR 0029 §1).
 */
export const LESSON_MINUTES = LESSON_XP / XP_PER_GOAL_MINUTE;

/** Target level of the estimate. */
export const TARGET_LEVEL: Level = 'B2';

/**
 * The levels the app draws as its scale: Pre-A1 up to the target, which is the top of `LEVELS` (ADR 0027 §6).
 */
export const SCALE_LEVELS: readonly Level[] = LEVELS.slice(0, LEVELS.indexOf(TARGET_LEVEL) + 1);

/**
 * Calendar days before today used for pace-based time-to-B2 (idle days count as 0 so the estimate
 * reflects real calendar pace, not only energetic study days).
 */
export const PACE_LOOKBACK_DAYS = 14;
/** Need at least this many days with XP in the lookback before trusting history over the daily goal. */
export const PACE_MIN_ACTIVE_DAYS = 2;

/**
 * Where each course section (docs/07 §5, content/course.yaml `cefr`) starts and ends on the scale. ADR 0027 §1: a level is
 * reached at the end of the section that completes its word list (ADR 0022 §2): A1 at U16 (end of Section 2), A2 at U24
 * (Section 3), B1 at U42 (Section 5), B2 at U62 (Section 7). Section 1
 * (survival Arabic) covers the first half of A1 and Section 4 (a bridge, ADR 0022 §2) the first half of B1; Section 6
 * (B1+) the first half of B2. `LEVEL_LAST_UNIT` (./catchUp.ts) names the same boundaries for the catch-up cap.
 * Section 0 (sounds, reading) is pre-level and Sections 8-9 (deepening, past B2, ADR 0027 §6) post-level: neither is mapped.
 */
export const SECTION_BANDS: Record<number, readonly [number, number]> = {
  1: [0, 0.5],
  2: [0.5, 1],
  3: [1, 2],
  4: [2, 2.5],
  5: [2.5, 3],
  6: [3, 3.5],
  7: [3.5, 4],
};

export type LevelSection = { id: number; plannedLessons: number };

/**
 * Lessons counted for a unit that is not written yet, by its section. Sections 5-7 (B1 to B2) plan at least 12 lessons a
 * unit (ADR 0028 §1, docs/07 §7); counting them at the 5 of the early units made the time to B2 look a third of the plan.
 */
export function plannedLessonsOfUnwrittenUnit(sectionId: number): number {
  return sectionId >= 5 && sectionId <= 7 ? 12 : 5;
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
function lessonMinutesOf(measured: number | undefined): number {
  return measured !== undefined && Number.isFinite(measured) && measured > 0 ? measured : LESSON_MINUTES;
}

export function studyPace(input: {
  recentXpByDay: readonly number[];
  dailyGoalMinutes: number;
  /**
   * The learner's measured minutes per lesson (`measuredLessonMinutes`). XP counts lessons, not minutes, so a pace
   * from history is the lessons played per day times this length; the daily goal is already in real minutes.
   */
  lessonMinutes?: number;
}): StudyPace {
  const goal = Math.max(1, input.dailyGoalMinutes);
  const days = input.recentXpByDay;
  if (days.length === 0) return { minutesPerDay: goal, fromHistory: false, activeDays: 0 };
  const activeDays = days.filter((x) => x > 0).length;
  if (activeDays < PACE_MIN_ACTIVE_DAYS) {
    return { minutesPerDay: goal, fromHistory: false, activeDays };
  }
  const totalXp = days.reduce((a, b) => a + b, 0);
  const minutes = (totalXp / days.length / XP_PER_GOAL_MINUTE) * (lessonMinutesOf(input.lessonMinutes) / LESSON_MINUTES);
  return {
    minutesPerDay: Math.max(1, Math.min(120, minutes)),
    fromHistory: true,
    activeDays,
  };
}

/**
 * Lessons on the path needed to reach `position` on the scale (the inverse of `levelPosition`, rounded up): 0 at the start,
 * every planned lesson when `position` is past the last band.
 */
export function lessonsToReach(sections: readonly LevelSection[], position: LevelPosition): number {
  let used = 0;
  for (const s of sections) {
    const band = SECTION_BANDS[s.id];
    if (!band || s.plannedLessons <= 0) continue;
    if (position <= band[0]) return used;
    if (position <= band[1]) return used + Math.ceil((s.plannedLessons * (position - band[0])) / (band[1] - band[0]) - 1e-9);
    used += s.plannedLessons;
  }
  return used;
}

/**
 * The plan's time to the end of the B2 material (docs/00 §1, ADR 0028 §4): two years at 15 minutes a day. It is more than
 * the lessons alone take, because it counts review, practice and repeats.
 */
export const PLAN_MONTHS_TO_TARGET = 24;
export const PLAN_MINUTES_PER_DAY = 15;

export type LevelEstimate = {
  position: LevelPosition;
  /** The level the finished material reaches (floor of the position). */
  level: Level;
  /** The next level on the scale, or undefined at B2 (the top, ADR 0027 §6). */
  nextLevel?: Level;
  /** 0..1 progress from `level` to `nextLevel`. */
  fractionToNext: number;
  /** Lessons finished on the guided path (inputs echoed for UI). */
  completedLessons: number;
  /** Planned lessons across mapped sections (Sections 8-9 are past the scale, ADR 0027 §6; B2 also needs outside practice). */
  plannedLessons: number;
  /** Lessons on the path up to the end of the B2 material. */
  lessonsAtTarget: number;
  /** 0..1 of the lessons up to the end of the B2 material. */
  fractionToTarget: number;
  /** Lessons left to the next level's boundary and to B2 (0 when there). */
  lessonsToNext: number;
  lessonsToTarget: number;
  /** Minutes/day used for months-to-* (history pace or daily goal). */
  paceMinutesPerDay: number;
  /** Whether the estimate used recent XP history or the daily goal fallback. */
  paceSource: 'history' | 'goal';
  /** Active days in the pace lookback (0 when unknown / goal fallback with no history). */
  paceActiveDays: number;
  /** Months (30 days) of lessons at the pace, each as long as the learner's measured lesson (default `LESSON_MINUTES`), to the next level and to B2. */
  monthsToTarget: number;
  monthsToNext: number;
  /**
   * Months to the end of the B2 material by the plan (`PLAN_MONTHS_TO_TARGET` at `PLAN_MINUTES_PER_DAY`), for the share of
   * the lessons still ahead and scaled by the learner's pace: twice the minutes a day, half the time. Never under
   * `monthsToNext`. What the level map shows (Ben, 2026-11-22), since lessons alone promise B2 far too early.
   */
  planMonthsToTarget: number;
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
  /** The learner's measured minutes per lesson (ADR 0029 §1); default `LESSON_MINUTES`. */
  lessonMinutes?: number;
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
  const lessonsAtTarget = lessonsToReach(input.sections, LEVELS.indexOf(TARGET_LEVEL));
  const lessonsToTarget = Math.max(0, lessonsAtTarget - completedLessons);
  const lessonsToNext = nextLevel ? Math.max(0, lessonsToReach(input.sections, idx + 1) - completedLessons) : 0;
  const paceMinutesPerDay = Math.max(1, input.paceMinutesPerDay ?? input.dailyGoalMinutes);
  const paceSource = input.paceSource ?? (input.paceMinutesPerDay != null ? 'history' : 'goal');
  const lessonMinutes = lessonMinutesOf(input.lessonMinutes);
  const months = (lessons: number) => (lessons * lessonMinutes) / paceMinutesPerDay / 30;
  return {
    position,
    level,
    nextLevel,
    fractionToNext: nextLevel ? position - idx : 1,
    completedLessons,
    plannedLessons,
    lessonsAtTarget,
    fractionToTarget: lessonsAtTarget > 0 ? Math.min(1, completedLessons / lessonsAtTarget) : 1,
    lessonsToNext,
    lessonsToTarget,
    paceMinutesPerDay,
    paceSource,
    paceActiveDays: input.paceActiveDays ?? 0,
    monthsToTarget: months(lessonsToTarget),
    monthsToNext: months(lessonsToNext),
    planMonthsToTarget:
      lessonsAtTarget > 0 && lessonsToTarget > 0
        ? Math.max(months(lessonsToNext), PLAN_MONTHS_TO_TARGET * (lessonsToTarget / lessonsAtTarget) * (PLAN_MINUTES_PER_DAY / paceMinutesPerDay))
        : 0,
  };
}
