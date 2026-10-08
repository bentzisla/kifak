import type { FriendRow } from "@app/sync-protocol";
import { sql } from "drizzle-orm";
import { follows, userStats, users } from "../db/schema";
import { currentWeekStart } from "../sync/stats";

/**
 * The columns of a friend row, selected from `users` LEFT JOIN `user_stats`. Listed field by field, so a column added to
 * either table later is never exposed by accident, and `totalXp` is not among them: no list can carry XP.
 *
 * `mutual` is whether the person follows `me` (the caller) back, actively: an `EXISTS` on the follows primary key, so it
 * costs one index seek per person and no joined row. Aliased on purpose (see `relationJoins`): D1 rows map by position.
 */
export const friendColumns = (me: string) => ({
  id: users.id,
  displayName: users.displayName,
  handle: users.handle,
  avatarUrl: users.avatarUrl,
  streakCurrent: userStats.streakCurrent,
  lastActiveDay: userStats.lastActiveDay,
  weekDaysMask: userStats.weekDaysMask,
  weekStart: userStats.weekStart,
  strengthenedWeek: userStats.strengthenedWeek,
  currentStepId: userStats.currentStepId,
  completedLessons: userStats.completedLessons,
  mutual: sql<number>`EXISTS (SELECT 1 FROM ${follows} WHERE ${follows.followerId} = ${users.id} AND ${follows.followeeId} = ${me} AND ${follows.status} = 'active')`.as("mutual"),
});

type JoinedFriend = {
  id: string;
  displayName: string;
  handle: string | null;
  avatarUrl: string | null;
  // The stats columns are null for a person who has not synced yet (no `user_stats` row).
  streakCurrent: number | null;
  lastActiveDay: string | null;
  weekDaysMask: number | null;
  weekStart: string | null;
  strengthenedWeek: number | null;
  currentStepId: string | null;
  completedLessons: number | null;
  /** 1 / 0 from SQLite (see `friendColumns`). */
  mutual: number | boolean;
};

const collator = new Intl.Collator("he");

/**
 * The order of the Friends tab: most recent activity first, people with none last, then by name, then by id so the
 * order is total. Never by XP (a row has no XP). Done here rather than by the database because a sort in SQL costs D1
 * one more row read per friend, and a list is at most MAX_FOLLOWING long.
 */
export function byRecentActivity(a: FriendRow, b: FriendRow): number {
  if (a.lastActiveDay !== b.lastActiveDay) {
    if (a.lastActiveDay === null) return 1;
    if (b.lastActiveDay === null) return -1;
    return a.lastActiveDay < b.lastActiveDay ? 1 : -1;
  }
  return collator.compare(a.displayName, b.displayName) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** A person with no stats yet reads as zeroes and the current week, like the owner's own `stats` do. */
export function toFriendRow(r: JoinedFriend, now: Date): FriendRow {
  return {
    id: r.id,
    displayName: r.displayName,
    handle: r.handle,
    avatarUrl: r.avatarUrl,
    streakCurrent: r.streakCurrent ?? 0,
    lastActiveDay: r.lastActiveDay,
    weekDaysMask: r.weekDaysMask ?? 0,
    weekStart: r.weekStart ?? currentWeekStart(now),
    strengthenedWeek: r.strengthenedWeek ?? 0,
    currentStepId: r.currentStepId,
    completedLessons: r.completedLessons ?? 0,
    mutual: Boolean(r.mutual),
  };
}
