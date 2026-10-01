import type { LocalDay } from './localDay';

/** docs/01-product-spec.md: 10 XP per lesson, +5 bonus at 100%. */
export const LESSON_XP = 10;
export const PERFECT_BONUS_XP = 5;
/** docs/screens/lesson-complete.md §3.1: 80-99% accuracy earns +2 per speaking exercise. */
export const SPEAK_BONUS_XP = 2;
/** docs/screens/practice.md: review hero card shows XPBadge +10. */
export const REVIEW_XP = 10;

export const DAILY_GOAL_MINUTES = [5, 10, 15, 20] as const;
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

export function xpOnDay(log: readonly XpLogEntry[], day: LocalDay): number {
  return log.reduce((sum, e) => (e.localDay === day ? sum + e.amount : sum), 0);
}

export function dailyGoalXp(minutes: DailyGoalMinutes): number {
  return minutes * XP_PER_GOAL_MINUTE;
}

export type DailyGoalProgress = { done: number; goal: number; left: number; fraction: number; reached: boolean };

export function dailyGoalProgress(done: number, goal: number): DailyGoalProgress {
  const fraction = goal > 0 ? Math.min(1, done / goal) : 1;
  return { done, goal, left: Math.max(0, goal - done), fraction, reached: done >= goal };
}
