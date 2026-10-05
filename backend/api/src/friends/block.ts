import { and, eq, or, sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { blocks, follows, users } from "../db/schema";

/** Most people one account can block, so GET /v1/blocks stays one bounded query. */
export const MAX_BLOCKS = 500;

export type BlockResult = "ok" | "not_found" | "limit";

/**
 * The caller blocks `targetId`, and every follow between the two (either direction, active or pending) goes away in the
 * same transaction. The block is written first and the deletes only run while it exists, so a concurrent follow either
 * lands before the block (and is deleted with it) or sees the block and writes nothing (see `followUser`): no follow
 * can survive a block. Blocking again is harmless. Blocking someone who has blocked the caller works and looks the same,
 * so the answer never says who blocked whom.
 */
export async function blockUser(d: Db, meId: string, targetId: string, nowIso: string): Promise<BlockResult> {
  const [inserted] = await d.batch([
    d
      .insert(blocks)
      .select(
        sql`SELECT ${meId}, u.id, ${nowIso} FROM users u WHERE u.id = ${targetId} AND (SELECT count(*) FROM blocks b WHERE b.blocker_id = ${meId}) < ${MAX_BLOCKS}`,
      )
      .onConflictDoNothing()
      .returning({ id: blocks.blockedId }),
    d
      .delete(follows)
      .where(
        and(
          or(
            and(eq(follows.followerId, meId), eq(follows.followeeId, targetId)),
            and(eq(follows.followerId, targetId), eq(follows.followeeId, meId)),
          ),
          sql`EXISTS (SELECT 1 FROM blocks b WHERE b.blocker_id = ${meId} AND b.blocked_id = ${targetId})`,
        ),
      ),
  ]);
  if (inserted.length > 0) return "ok";

  // Nothing was inserted: already blocked, no such person, or the cap.
  const [existing, target, count] = await d.batch([
    d.select({ id: blocks.blockedId }).from(blocks).where(and(eq(blocks.blockerId, meId), eq(blocks.blockedId, targetId))).limit(1),
    d.select({ id: users.id }).from(users).where(eq(users.id, targetId)).limit(1),
    d.select({ n: sql<number>`count(*)` }).from(blocks).where(eq(blocks.blockerId, meId)),
  ]);
  if (existing[0]) return "ok";
  if (!target[0]) return "not_found";
  return Number(count[0]?.n ?? 0) >= MAX_BLOCKS ? "limit" : "not_found";
}
