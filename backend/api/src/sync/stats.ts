import { addLocalDays, deriveStreak, toLocalDay, weekdaySun0 } from "@app/core";
import type { UserStats } from "@app/sync-protocol";
import type { userStats } from "../db/schema";
import { SERVER_TIME_ZONE } from "./limits";

type StatsRow = typeof userStats.$inferSelect;

/** The Sunday on or before `day` (Israeli weeks start on Sunday). */
export const weekStartOf = (day: string): string => addLocalDays(day, -weekdaySun0(day));

/** The Sunday of the current week in Israel: the `weekStart` of a learner with no activity yet. */
export const currentWeekStart = (now: Date): string => weekStartOf(toLocalDay(now, SERVER_TIME_ZONE));

export type DayXp = { day: string; xp: number };

export type DerivedStats = {
  lastActiveDay: string | null;
  weekStart: string;
  weekXp: number;
  streakCurrent: number;
  streakLongest: number;
  /** Bit i (0 = Sunday) set = a session on day i of the week that starts on `weekStart`. */
  weekDaysMask: number;
};

/**
 * Streak, last active day and this-week XP from a learner's session days.
 *
 * `activeDays` are the distinct days with a session, newest first, as many as the caller read. `recentXp` holds
 * the XP of at least the days of the newest week; days before that week in it are ignored.
 *
 * The week is the one that contains `lastActiveDay`, not the calendar week of `now`: it is recomputed when
 * sessions arrive, so a learner who has been away keeps the numbers of the week they last played, and a reader
 * compares `weekStart` with the current Sunday to know that. `streakCurrent` is likewise the run that ends on
 * `lastActiveDay` (a reader shows 0 when that day is before yesterday, like core's `displayStreak`).
 * `streakLongest` never drops below `storedLongest`, so reading only the newest days cannot shrink a record.
 * `weekDaysMask` marks the days of that same week that have sessions. It comes from `recentXp`, which already holds
 * every active day from the week's Sunday to `lastActiveDay`, so it costs no extra read, it starts over by itself when
 * a session opens a new week (the week is the one of the newest day), and a session from an earlier week sets no bit.
 */
export function deriveStats(activeDays: readonly string[], recentXp: readonly DayXp[], storedLongest: number, now: Date): DerivedStats {
  const lastActiveDay = activeDays[0] ?? null;
  const weekStart = lastActiveDay === null ? currentWeekStart(now) : weekStartOf(lastActiveDay);
  const streak = deriveStreak(activeDays, { current: 0, longest: storedLongest, lastDay: null });
  return {
    lastActiveDay,
    weekStart,
    weekXp: recentXp.filter((d) => d.day >= weekStart).reduce((sum, d) => sum + d.xp, 0),
    streakCurrent: streak.current,
    streakLongest: streak.longest,
    weekDaysMask: recentXp.reduce((mask, d) => (d.day >= weekStart ? mask | (1 << weekdaySun0(d.day)) : mask), 0),
  };
}

/** The wire shape of a stored stats row; a learner without a row gets zeroes and this week's Sunday. */
export function toUserStats(row: StatsRow | undefined, now: Date): UserStats {
  if (!row) {
    return {
      totalXp: 0,
      weekXp: 0,
      weekStart: currentWeekStart(now),
      streakCurrent: 0,
      streakLongest: 0,
      lastActiveDay: null,
      currentStepId: null,
      learnedItems: 0,
      strengthenedWeek: 0,
      updatedAt: now.toISOString(),
    };
  }
  return {
    totalXp: row.totalXp,
    weekXp: row.weekXp,
    weekStart: row.weekStart ?? currentWeekStart(now),
    streakCurrent: row.streakCurrent,
    streakLongest: row.streakLongest,
    lastActiveDay: row.lastActiveDay,
    currentStepId: row.currentStepId,
    learnedItems: row.learnedItems,
    strengthenedWeek: row.strengthenedWeek,
    updatedAt: row.updatedAt,
  };
}
