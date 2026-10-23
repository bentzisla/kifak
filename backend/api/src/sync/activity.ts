import { and, eq, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { events } from "../db/schema";
import type { DayXp } from "./stats";

export type Activity = {
  /** Distinct local days with a session, newest first, at most `lookbackDays`. */
  activeDays: string[];
  /** XP and session count per day for the newest day and the 6 before it (which contain the newest week). */
  recentDays: DayXp[];
};

/**
 * What the stats need from the event log, in one round of D1 calls and without reading every session.
 *
 * `SELECT DISTINCT local_day ... ORDER BY local_day DESC LIMIT 400` has to walk the index entry of EVERY session
 * until it has met 400 days, and D1 bills rows read per entry scanned: a learner with 5 sessions a day pays ~2000
 * reads per push. The recursive query below instead jumps from each active day to the next older one with an
 * index seek (`MAX(local_day) WHERE local_day < previous`), so it reads about one entry per active day. The week's
 * XP (and the sessions per day of the friend day chart) then comes from a second, narrow range scan: the sessions of the newest day and the six days before it,
 * which contain the week (weeks start on Sunday) and are at most 7 x 40 rows. Both statements run against the
 * covering index (user_id, local_day, xp), so no table row is read.
 *
 * Only COUNTED sessions are read (`counted = 1`, audit B7: a session received more than FRIEND_COUNT_GRACE_DAYS after its
 * local day is stored but does not feed the friend numbers). The index idx_events_user_counted_day_xp
 * (migration 0009) leads with `counted`, so uncounted rows are never scanned.
 */
export async function readActivity(d: Db, userId: string, lookbackDays: number): Promise<Activity> {
  // Two statements side by side: Drizzle cannot put a raw `sql` statement into a D1 batch, and they do not depend on each other.
  const [days, recent] = await Promise.all([
    d.all<{ day: string | null }>(sql`
      WITH RECURSIVE active(day) AS (
        SELECT MAX(local_day) FROM events WHERE user_id = ${userId} AND counted = 1 AND local_day IS NOT NULL
        UNION ALL
        SELECT (SELECT MAX(local_day) FROM events WHERE user_id = ${userId} AND counted = 1 AND local_day < active.day)
        FROM active WHERE active.day IS NOT NULL
        LIMIT ${lookbackDays}
      )
      SELECT day FROM active WHERE day IS NOT NULL`),
    d
      .select({ day: events.localDay, xp: sql<number>`sum(${events.xp})`, n: sql<number>`count(*)` })
      .from(events)
      .where(
        and(
          eq(events.userId, userId),
          eq(events.counted, 1),
          sql`${events.localDay} >= date((SELECT MAX(local_day) FROM events WHERE user_id = ${userId} AND counted = 1 AND local_day IS NOT NULL), '-6 days')`,
        ),
      )
      .groupBy(events.localDay),
  ]);
  return {
    activeDays: days.flatMap((row) => (row.day === null ? [] : [row.day])),
    recentDays: recent.flatMap((row) => (row.day === null ? [] : [{ day: row.day, xp: Number(row.xp), n: Number(row.n) }])),
  };
}
