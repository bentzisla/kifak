import { addLocalDays, dayDiff, deriveStreak, toLocalDay, weekdaySun0 } from "@app/core";
import type { UserStats } from "@app/sync-protocol";
import type { userStats } from "../db/schema";
import { ACTIVITY_DAYS, SERVER_TIME_ZONE } from "./limits";

type StatsRow = typeof userStats.$inferSelect;

/** The Sunday on or before `day` (Israeli weeks start on Sunday). */
export const weekStartOf = (day: string): string => addLocalDays(day, -weekdaySun0(day));

/** The Sunday of the current week in Israel: the `weekStart` of a learner with no activity yet. */
export const currentWeekStart = (now: Date): string => weekStartOf(toLocalDay(now, SERVER_TIME_ZONE));

/** One day's XP and number of sessions (every kind). */
export type DayXp = { day: string; xp: number; n: number };

export type DerivedStats = {
  lastActiveDay: string | null;
  weekStart: string;
  weekXp: number;
  streakCurrent: number;
  streakLongest: number;
  /** Bit i (0 = Sunday) set = a session on day i of the week that starts on `weekStart`. */
  weekDaysMask: number;
  /** Bit i (0 = `lastActiveDay`) set = a session on the day i days before `lastActiveDay`, for i below ACTIVITY_DAYS. */
  activityMask: number;
  /** The days with a session among the 7 that end on `lastActiveDay`, oldest first (the friend day chart; stored as JSON in `user_stats.recent_days`). */
  recentDays: { d: string; xp: number; n: number }[];
};

/**
 * The activity mask of a learner: bit i is a session on the day i days before `lastActiveDay` (bit 0 is `lastActiveDay`
 * itself). `activeDays` is the learner's distinct active days in any order; days older than ACTIVITY_DAYS are ignored.
 * Always recomputed from the log, never incremented, so a session that arrives late (an offline device) sets its own bit.
 */
export function activityMaskOf(activeDays: readonly string[], lastActiveDay: string | null): number {
  if (lastActiveDay === null) return 0;
  return activeDays.reduce((mask, day) => {
    const back = dayDiff(day, lastActiveDay);
    return back >= 0 && back < ACTIVITY_DAYS ? mask | (1 << back) : mask;
  }, 0);
}

/** The active days an activity mask stands for, oldest first (what the friend summary sends as `activity30`). */
export function activityDaysOf(mask: number, lastActiveDay: string | null): string[] {
  if (lastActiveDay === null) return [];
  const days: string[] = [];
  for (let back = ACTIVITY_DAYS - 1; back >= 0; back--) if (mask & (1 << back)) days.push(addLocalDays(lastActiveDay, -back));
  return days;
}

/** The entries of the 7 days that end on `lastActiveDay`, oldest first, in the shape stored in `user_stats.recent_days`. */
export function recentDaysOf(days: readonly DayXp[], lastActiveDay: string | null): DerivedStats["recentDays"] {
  if (lastActiveDay === null) return [];
  const from = addLocalDays(lastActiveDay, -6);
  return days
    .filter((x) => x.day >= from && x.day <= lastActiveDay)
    .map((x) => ({ d: x.day, xp: x.xp, n: x.n }))
    .sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));
}

/**
 * Streak, last active day and this-week XP from a learner's session days.
 *
 * `activeDays` are the distinct days with a session, newest first, as many as the caller read. `recentDays` holds
 * the XP and session count of at least the days of the newest week; days before that week in it are ignored for the
 * week's numbers, and the result's own `recentDays` is the 7 days that end on `lastActiveDay` (oldest first, days without a session absent).
 *
 * The week is the one that contains `lastActiveDay`, not the calendar week of `now`: it is recomputed when
 * sessions arrive, so a learner who has been away keeps the numbers of the week they last played, and a reader
 * compares `weekStart` with the current Sunday to know that. `streakCurrent` is likewise the run that ends on
 * `lastActiveDay` (a reader shows 0 when that day is before yesterday, like core's `displayStreak`).
 * `streakLongest` never drops below `storedLongest`, so reading only the newest days cannot shrink a record.
 * `weekDaysMask` marks the days of that same week that have sessions. It comes from `recentDays`, which already holds
 * every active day from the week's Sunday to `lastActiveDay`, so it costs no extra read, it starts over by itself when
 * a session opens a new week (the week is the one of the newest day), and a session from an earlier week sets no bit.
 * `activityMask` is the same idea over the 30 days that end on `lastActiveDay`, from `activeDays` (which holds up to
 * 400 days, so it always covers them), likewise at no extra read.
 */
export function deriveStats(activeDays: readonly string[], recentDays: readonly DayXp[], storedLongest: number, now: Date): DerivedStats {
  const lastActiveDay = activeDays[0] ?? null;
  const weekStart = lastActiveDay === null ? currentWeekStart(now) : weekStartOf(lastActiveDay);
  const streak = deriveStreak(activeDays, { current: 0, longest: storedLongest, lastDay: null });
  return {
    lastActiveDay,
    weekStart,
    weekXp: recentDays.filter((d) => d.day >= weekStart).reduce((sum, d) => sum + d.xp, 0),
    streakCurrent: streak.current,
    streakLongest: streak.longest,
    weekDaysMask: recentDays.reduce((mask, d) => (d.day >= weekStart ? mask | (1 << weekdaySun0(d.day)) : mask), 0),
    activityMask: activityMaskOf(activeDays, lastActiveDay),
    recentDays: recentDaysOf(recentDays, lastActiveDay),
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
