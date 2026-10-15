import { and, eq, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { blocks, follows, users } from "../db/schema";
import type { FollowStatus } from "./relations";

/** Most follows (active and pending) one account can have, so the Friends list stays one bounded query. */
export const MAX_FOLLOWING = 200;

/** Most pending (not yet answered) incoming requests one account holds, so the request list is fully shown and answerable. */
export const MAX_PENDING_REQUESTS = 200;

export type FollowResult =
  | { ok: true; relation: "following" | "requested" }
  | { ok: false; error: "self" | "handle_required" | "not_found" | "limit" };

const relationFor = (status: FollowStatus) => (status === "active" ? "following" : "requested") as "following" | "requested";

/**
 * The caller follows `targetId` (POST /v1/follows/:id and POST /v1/invites/:code/accept share this, so the rules are one).
 *
 * The write is ONE conditional statement, so the checks and the insert cannot be separated by a concurrent block or
 * account deletion: the target must exist, the caller must have a handle, neither may have blocked the other, and the
 * caller must be under the follow cap (or already have this row). A private target makes it `pending`, otherwise
 * `active`, EXCEPT when `viaInvite` is set: the follow comes through the target's own invite link, and sharing that link
 * is the approval, so it is `active` whatever their visibility (new accounts are private by default, so this is the
 * normal way two friends connect). A repeat is harmless; a `pending` row whose target has since opened their account, or
 * who is now followed through their invite link, becomes `active`, and an `active` row is never downgraded. Only when
 * nothing was written do further reads work out why, to answer the caller.
 *
 * A private account holds at most MAX_PENDING_REQUESTS unanswered requests; past that a new one is refused with the same
 * answer as an unknown person (`not_found`), which does not tell the caller the account is full. Old requests expire in
 * the daily sweep (friends/sweepRequests.ts).
 */
export async function followUser(d: Db, meId: string, targetId: string, nowIso: string, viaInvite = false): Promise<FollowResult> {
  if (meId === targetId) return { ok: false, error: "self" };

  const status = viaInvite ? sql`'active'` : sql`CASE t.visibility WHEN 'private' THEN 'pending' ELSE 'active' END`;
  const written = await d.all<{ status: FollowStatus }>(sql`
    INSERT INTO follows (follower_id, followee_id, status, created_at)
    SELECT ${meId}, t.id, ${status}, ${nowIso}
    FROM users t
    WHERE t.id = ${targetId}
      AND EXISTS (SELECT 1 FROM users m WHERE m.id = ${meId} AND m.handle IS NOT NULL)
      AND NOT EXISTS (
        SELECT 1 FROM blocks
        WHERE (blocks.blocker_id = ${meId} AND blocks.blocked_id = ${targetId}) OR (blocks.blocker_id = ${targetId} AND blocks.blocked_id = ${meId}))
      AND (
        EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ${meId} AND f.followee_id = ${targetId})
        OR (SELECT count(*) FROM follows f WHERE f.follower_id = ${meId}) < ${MAX_FOLLOWING})
      AND (
        (${status}) = 'active'
        OR EXISTS (SELECT 1 FROM follows f WHERE f.follower_id = ${meId} AND f.followee_id = ${targetId})
        OR (SELECT count(*) FROM follows f WHERE f.followee_id = ${targetId} AND f.status = 'pending') < ${MAX_PENDING_REQUESTS})
    ON CONFLICT (follower_id, followee_id) DO UPDATE SET status = excluded.status
      WHERE follows.status = 'pending' AND excluded.status = 'active'
    RETURNING status`);
  const row = written[0];
  if (row) return { ok: true, relation: relationFor(row.status) };

  // Nothing was written: refused, or already following with nothing to change.
  const [me, target, blocked, existing, count] = await d.batch([
    d.select({ handle: users.handle }).from(users).where(eq(users.id, meId)).limit(1),
    d.select({ id: users.id }).from(users).where(eq(users.id, targetId)).limit(1),
    d
      .select({ one: sql<number>`1` })
      .from(blocks)
      .where(or(and(eq(blocks.blockerId, meId), eq(blocks.blockedId, targetId)), and(eq(blocks.blockerId, targetId), eq(blocks.blockedId, meId))))
      .limit(1),
    d.select({ status: follows.status }).from(follows).where(and(eq(follows.followerId, meId), eq(follows.followeeId, targetId))).limit(1),
    d.select({ n: sql<number>`count(*)` }).from(follows).where(eq(follows.followerId, meId)),
  ]);
  // An unknown person and a block (either way) come first, so a caller who has no handle yet cannot tell, from
  // `handle_required` here and a 404 after choosing one, that someone is blocking them or does not exist.
  if (!target[0] || blocked[0]) return { ok: false, error: "not_found" };
  if (!me[0]?.handle) return { ok: false, error: "handle_required" };
  if (existing[0]) return { ok: true, relation: relationFor(existing[0].status) };
  return { ok: false, error: Number(count[0]?.n ?? 0) >= MAX_FOLLOWING ? "limit" : "not_found" };
}
