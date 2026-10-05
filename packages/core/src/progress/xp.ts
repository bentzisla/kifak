import { daysEndingOn, type LocalDay } from './localDay';

/** docs/01-product-spec.md: 10 XP per lesson, +5 bonus at 100%. */
export const LESSON_XP = 10;
export const PERFECT_BONUS_XP = 5;
/** docs/screens/lesson-complete.md §3.1: 80-99% accuracy earns +2 per speaking exercise. */
export const SPEAK_BONUS_XP = 2;
/** docs/screens/practice.md: review hero card shows XPBadge +10. */
export const REVIEW_XP = 10;

export const DAILY_GOAL_MINUTES = [5, 10, 15, 20, 30, 45, 60] as const;
export type DailyGoalMinutes = (typeof DAILY_GOAL_MINUTES)[number];
/** Assumption (docs only list minutes): 2 XP per minute, so 5 min = one lesson. */
export const XP_PER_GOAL_MINUTE = 2;

export type XpSource = 'lesson' | 'review';
export type XpLogEntry = { amount: number; source: XpSource; localDay: LocalDay };

/** `accuracy` is a fraction 0..1. XP is never reduced for mistakes. */
export function lessonXp(input: { accuracy: number; speakCount?: number }): number {
  const { accuracy, speakCount = 0 } = input;
  if (accuracy >= 1) return LESSON_XP + PERFECT_BONUS_XP;
  if (accuracy >= 0.8) return LESSON_XP + SPEAK_BONUS_XP * Math.max(0, speakCount);
  return LESSON_XP;
}

export function reviewXp(): number {
  return REVIEW_XP;
}

// ---- XP v2 (ADR 0008 §5): XP pays for learning, not tapping ----------------------------------------------------

/** Lesson base XP, the 100% bonus and the production cap are the v1 constants; replays of a recent perfect lesson pay this. */
export const REPLAY_XP = 2;
/** +1 per first-try-correct production exercise, up to this many. */
export const PRODUCTION_BONUS_MAX_XP = 5;
export const REVIEW_XP_MIN = 2;
export const REVIEW_XP_MAX = 20;
export const CHECKPOINT_PASS_XP = 15;
export const CHECKPOINT_FAIL_XP = 5;

/**
 * Lesson XP v2: 10, +5 at 100% accuracy, +1 per first-try-correct production exercise (at most +5). A replay of a
 * lesson completed less than 24 h ago with at least 95% (`replayOfRecentPerfect`, decided by the app) earns exactly 2.
 * `accuracy` is a fraction 0..1. XP is never reduced for mistakes.
 */
export function lessonXpV2(input: {
  accuracy: number;
  productionFirstTryCorrect?: number;
  replayOfRecentPerfect?: boolean;
}): number {
  if (input.replayOfRecentPerfect) return REPLAY_XP;
  const production = Number.isFinite(input.productionFirstTryCorrect) ? Math.floor(input.productionFirstTryCorrect!) : 0;
  return (
    LESSON_XP +
    (input.accuracy >= 1 ? PERFECT_BONUS_XP : 0) +
    Math.min(PRODUCTION_BONUS_MAX_XP, Math.max(0, production))
  );
}

/** Review XP v2: `clamp(round(items reviewed x accuracy), 2, 20)`. `accuracy` is a fraction 0..1. */
export function reviewXpV2(input: { itemsReviewed: number; accuracy: number }): number {
  const raw = Math.round(input.itemsReviewed * input.accuracy);
  return Math.min(REVIEW_XP_MAX, Math.max(REVIEW_XP_MIN, Number.isFinite(raw) ? raw : 0));
}

/** An unassessed checkpoint pass (every speaking line skipped, or the dialogue dropped because the mic is off) earns this. */
export const CHECKPOINT_UNASSESSED_XP = 5;

/**
 * Checkpoint XP: a pass earns 15, a failed try 5. `assessed` is `CheckpointResult.assessed`: `false` (nothing was
 * assessed, the learner is let through) earns 5 whatever `passed` says; omitted counts as assessed.
 */
export function checkpointXp(passed: boolean, assessed?: boolean): number {
  if (assessed === false) return CHECKPOINT_UNASSESSED_XP;
  return passed ? CHECKPOINT_PASS_XP : CHECKPOINT_FAIL_XP;
}

export function xpOnDay(log: readonly XpLogEntry[], day: LocalDay): number {
  return log.reduce((sum, e) => (e.localDay === day ? sum + e.amount : sum), 0);
}

/** Profile graph ranges. The repo already stores XP per local day; these windows are filled with 0s. */
export const HISTORY_RANGES = [7, 30] as const;
export type HistoryRange = (typeof HISTORY_RANGES)[number];
/** How many days of XP the app keeps ready for the profile graph (the longer range). */
export const XP_HISTORY_DAYS = 30;

export type DailyXpPoint = { day: LocalDay; xp: number };

/**
 * Dense daily XP series: one point per day in `days`, 0 when `byDay` has no entry.
 * `byDay` is the sparse map from `ProgressRepo.xpByDay` (idle days omitted).
 */
export function dailyXpSeries(
  byDay: Readonly<Record<string, number | undefined>>,
  days: readonly LocalDay[],
): DailyXpPoint[] {
  return days.map((day) => ({ day, xp: byDay[day] ?? 0 }));
}

/** Last `range` local days ending on `today`, oldest first, idle days as 0. */
export function historyXpSeries(
  byDay: Readonly<Record<string, number | undefined>>,
  today: LocalDay,
  range: HistoryRange,
): DailyXpPoint[] {
  return dailyXpSeries(byDay, daysEndingOn(today, range));
}

export function dailyGoalXp(minutes: DailyGoalMinutes): number {
  return minutes * XP_PER_GOAL_MINUTE;
}

/** Days of history the adaptive goal looks at. */
export const ADAPTIVE_GOAL_DAYS = 7;

/**
 * Today's goal in XP: the chosen goal, nudged toward what the learner actually does. `recent` = XP of each of the last
 * `ADAPTIVE_GOAL_DAYS` days before today (0 for idle days). With fewer than 2 active days the chosen goal stands;
 * otherwise the target is 15% above the average active day, rounded to 5 XP and kept between half and double the chosen goal.
 */
export function adaptiveGoalXp(minutes: DailyGoalMinutes, recent: readonly number[]): number {
  const base = dailyGoalXp(minutes);
  const active = recent.filter((x) => x > 0);
  if (active.length < 2) return base;
  const avg = active.reduce((a, b) => a + b, 0) / active.length;
  const target = Math.round((avg * 1.15) / 5) * 5;
  const lo = Math.max(10, Math.round(base / 2));
  return Math.min(base * 2, Math.max(lo, target));
}

export type DailyGoalProgress = { done: number; goal: number; left: number; fraction: number; reached: boolean };

export function dailyGoalProgress(done: number, goal: number): DailyGoalProgress {
  const fraction = goal > 0 ? Math.min(1, done / goal) : 1;
  return { done, goal, left: Math.max(0, goal - done), fraction, reached: done >= goal };
}
