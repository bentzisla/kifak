import { dayDiff, type LocalDay } from './localDay';

export type StreakState = { current: number; longest: number; lastDay: LocalDay | null };

export const emptyStreak: StreakState = { current: 0, longest: 0, lastDay: null };

/** Record a lesson/review on `day`. No freeze or repair (ADR 0002). */
export function recordActivity(state: StreakState, day: LocalDay): StreakState {
  if (state.lastDay !== null) {
    const diff = dayDiff(state.lastDay, day);
    if (diff <= 0) return state; // same day (or clock moved back): no-op
    if (diff === 1) {
      const current = state.current + 1;
      return { current, longest: Math.max(state.longest, current), lastDay: day };
    }
  }
  return { current: 1, longest: Math.max(state.longest, 1), lastDay: day };
}

/** Streak to show on `today`: 0 once a full day was missed (lastDay before yesterday). */
export function displayStreak(state: StreakState, today: LocalDay): number {
  if (state.lastDay === null) return 0;
  return dayDiff(state.lastDay, today) > 1 ? 0 : state.current;
}
