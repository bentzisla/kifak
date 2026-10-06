import { USER_ID_PATTERN, type Relation } from "@app/sync-protocol";
import { and, eq, sql, type AnyColumn, type SQL, type SQLWrapper } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import { blocks, follows } from "../db/schema";

/** Users are created with a UUID; anything else cannot name one, so a path param that is not one is a 404 without a query. */
export const isUserId = (s: string): boolean => USER_ID_PATTERN.test(s);

export type FollowStatus = "active" | "pending";

/** How the caller stands with a person, from the caller's follow of them and their follow of the caller (a missing row is null). */
export function relationOf(mine: FollowStatus | null, theirs: FollowStatus | null): Relation {
  if (mine === "active") return "following";
  if (mine === "pending") return "requested";
  return theirs === "active" ? "follows_you" : "none";
}

/**
 * No block between the caller and `other`, in either direction. Every query that returns another person's data
 * carries it: a block hides each side from the other everywhere, whatever the follow rows say.
 *
 * It is two separate `NOT EXISTS`, one per direction, on purpose. Each is a primary-key seek on `blocks` that costs no
 * row read when nothing is found. The same test written as one `NOT EXISTS (... a OR b)` makes SQLite use a multi-index
 * OR plan that D1 bills at two rows per person checked (measured: 50 friends cost 100 extra reads).
 */
export const notBlockedWith = (me: string, other: SQLWrapper): SQL =>
  sql`NOT EXISTS (SELECT 1 FROM ${blocks} WHERE ${blocks.blockerId} = ${me} AND ${blocks.blockedId} = ${other}) AND NOT EXISTS (SELECT 1 FROM ${blocks} WHERE ${blocks.blockerId} = ${other} AND ${blocks.blockedId} = ${me})`;

/**
 * The two follow rows between the caller and the people a query returns, as aliased LEFT JOINs:
 * `mine` is the caller's follow of the person, `theirs` the person's follow of the caller. Usage:
 *
 *   const rel = relationJoins(me);
 *   d.select({ ..., ...rel.columns }).from(users).leftJoin(rel.mine, rel.mineOn(users.id)).leftJoin(rel.theirs, rel.theirsOn(users.id))
 *
 * `columns` are aliased on purpose: D1 returns a batch's rows as objects, and Drizzle maps them by position, so two
 * selected columns that are both called `status` would collapse into one and every field after them would shift.
 */
export function relationJoins(me: string) {
  const mine = alias(follows, "f_mine");
  const theirs = alias(follows, "f_theirs");
  return {
    mine,
    theirs,
    columns: {
      mine: sql<FollowStatus | null>`${mine.status}`.as("mine_status"),
      theirs: sql<FollowStatus | null>`${theirs.status}`.as("theirs_status"),
    },
    mineOn: (person: AnyColumn) => and(eq(mine.followerId, me), eq(mine.followeeId, person)),
    theirsOn: (person: AnyColumn) => and(eq(theirs.followerId, person), eq(theirs.followeeId, me)),
  };
}
