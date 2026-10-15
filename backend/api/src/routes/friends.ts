import type { BlocksResponse, FollowersResponse, FollowingResponse, FollowResponse } from "@app/sync-protocol";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db/client";
import { blocks, follows, userStats, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { blockUser } from "../friends/block";
import { followUser, MAX_FOLLOWING, MAX_PENDING_REQUESTS } from "../friends/follow";
import { followRefused, notFound } from "../friends/http";
import { isUserId, notBlockedWith } from "../friends/relations";
import { byRecentActivity, friendColumns, toFriendRow } from "../friends/views";

/** Incoming follow requests shown on the Friends tab: all of them, since a target holds at most MAX_PENDING_REQUESTS. */
const MAX_REQUESTS_SHOWN = MAX_PENDING_REQUESTS;
/** Rows of the followers and blocked lists. */
const MAX_LIST_ROWS = 200;
/** `followersCount` stops counting here, so a very popular account does not make every refresh read thousands of index entries. */
const FOLLOWERS_COUNT_CAP = 1000;

/**
 * Follows, the Friends list, followers and blocks (docs/screens/friends.md and friend-profile.md §8).
 *
 * Every handler acts for `c.get("userId")`, the identity of the verified token. A person in the path (`:userId`) is only
 * ever the OTHER side of a relationship with the caller: the queries below always put the caller on one side
 * (`follower_id = me` to unfollow, `followee_id = me` to approve or remove a follower), so nobody can change a relationship
 * they are not part of. A path id that is not a UUID is answered like an unknown one.
 */
export function friendsRoutes(deps: AppDeps) {
  const r = new Hono<AppEnv>();

  // ---- Following ------------------------------------------------------------------------------------------------

  r.post("/follows/:userId", async (c) => {
    const target = c.req.param("userId");
    if (!isUserId(target)) return notFound(c);
    const result = await followUser(db(c.env), c.get("userId"), target, deps.now().toISOString());
    return result.ok ? c.json<FollowResponse>({ relation: result.relation }) : followRefused(c, result.error, "self_follow");
  });

  // Unfollow, or cancel a request not yet approved. Always 204: whether there was anything to remove is not revealed.
  r.delete("/follows/:userId", async (c) => {
    const target = c.req.param("userId");
    if (!isUserId(target)) return notFound(c);
    await db(c.env).delete(follows).where(and(eq(follows.followerId, c.get("userId")), eq(follows.followeeId, target)));
    return c.body(null, 204);
  });

  /**
   * The Friends tab in one round trip (3 statements in one D1 batch): the people the caller actively follows, the pending
   * requests to the caller, and how many followers they have. The friend rows come from one join of follows, users and
   * user_stats, are put in order in code (`byRecentActivity`: newest activity first, never by XP) and carry no XP field.
   */
  r.get("/following", async (c) => {
    const now = deps.now();
    const me = c.get("userId");
    const d = db(c.env);
    const activeFollowers = d
      .select({ one: sql<number>`1`.as("one") })
      .from(follows)
      .where(and(eq(follows.followeeId, me), eq(follows.status, "active")))
      .limit(FOLLOWERS_COUNT_CAP)
      .as("active_followers");

    const [friends, requests, followers] = await d.batch([
      d
        .select(friendColumns(me))
        .from(follows)
        .innerJoin(users, eq(users.id, follows.followeeId))
        .leftJoin(userStats, eq(userStats.userId, users.id))
        .where(and(eq(follows.followerId, me), eq(follows.status, "active"), notBlockedWith(me, users.id)))
        .limit(MAX_FOLLOWING), // follows are capped at MAX_FOLLOWING, so this is every one of them; sorted below
      d
        .select({ id: users.id, displayName: users.displayName, handle: users.handle })
        .from(follows)
        .innerJoin(users, eq(users.id, follows.followerId))
        .where(and(eq(follows.followeeId, me), eq(follows.status, "pending"), notBlockedWith(me, users.id)))
        .orderBy(desc(follows.createdAt), desc(follows.followerId)) // the order of idx_follows_followee, so no sort step
        .limit(MAX_REQUESTS_SHOWN),
      d.select({ n: sql<number>`count(*)` }).from(activeFollowers),
    ]);
    return c.json<FollowingResponse>({
      following: friends.map((row) => toFriendRow(row, now)).sort(byRecentActivity),
      requests,
      followersCount: Number(followers[0]?.n ?? 0),
    });
  });

  // ---- Followers ------------------------------------------------------------------------------------------------

  // Active followers, newest first, a page of MAX_LIST_ROWS. `?cursor=` is the `nextCursor` of the previous page
  // ("<created_at>|<follower id>"); the response has a `nextCursor` only when more follow (an app that never sends one gets page 1).
  r.get("/followers", async (c) => {
    const me = c.get("userId");
    const raw = c.req.query("cursor");
    const at = raw === undefined ? null : /^(\d{4}-\d\d-\d\dT[\d:.]+Z)\|([0-9a-f-]{36})$/.exec(raw);
    if (raw !== undefined && !at) return apiError(c, 400, "bad_request", "Malformed request.");
    const rows = await db(c.env)
      .select({ id: users.id, displayName: users.displayName, handle: users.handle, avatarUrl: users.avatarUrl, createdAt: follows.createdAt })
      .from(follows)
      .innerJoin(users, eq(users.id, follows.followerId))
      .where(
        and(
          eq(follows.followeeId, me),
          eq(follows.status, "active"),
          notBlockedWith(me, users.id),
          at ? sql`(${follows.createdAt}, ${follows.followerId}) < (${at[1]}, ${at[2]})` : undefined,
        ),
      )
      .orderBy(desc(follows.createdAt), desc(follows.followerId)) // the order of idx_follows_followee, so no sort step
      .limit(MAX_LIST_ROWS + 1);
    const page = rows.slice(0, MAX_LIST_ROWS);
    const last = page[page.length - 1];
    return c.json<FollowersResponse>({
      followers: page.map(({ createdAt: _createdAt, ...person }) => person),
      ...(rows.length > MAX_LIST_ROWS && last ? { nextCursor: `${last.createdAt}|${last.id}` } : {}),
    });
  });

  // Approve a pending request to the caller. Approving an active follower again is fine; there is no request otherwise (404).
  r.post("/followers/:userId/approve", async (c) => {
    const requester = c.req.param("userId");
    if (!isUserId(requester)) return notFound(c);
    const me = c.get("userId");
    const d = db(c.env);
    const approved = await d
      .update(follows)
      .set({ status: "active" })
      .where(and(eq(follows.followerId, requester), eq(follows.followeeId, me), eq(follows.status, "pending")))
      .returning({ id: follows.followerId });
    if (approved.length > 0) return c.body(null, 204);
    const [already] = await d
      .select({ id: follows.followerId })
      .from(follows)
      .where(and(eq(follows.followerId, requester), eq(follows.followeeId, me)))
      .limit(1);
    return already ? c.body(null, 204) : notFound(c);
  });

  // Remove a follower, or decline a request. Silent: the other person is not told, and always 204.
  r.delete("/followers/:userId", async (c) => {
    const follower = c.req.param("userId");
    if (!isUserId(follower)) return notFound(c);
    await db(c.env).delete(follows).where(and(eq(follows.followerId, follower), eq(follows.followeeId, c.get("userId"))));
    return c.body(null, 204);
  });

  // ---- Blocks ---------------------------------------------------------------------------------------------------

  r.post("/blocks/:userId", async (c) => {
    const target = c.req.param("userId");
    if (!isUserId(target)) return notFound(c);
    const me = c.get("userId");
    if (target === me) return apiError(c, 400, "self_block", "You cannot block yourself.");
    const result = await blockUser(db(c.env), me, target, deps.now().toISOString());
    if (result === "limit") return apiError(c, 409, "block_limit", "You have blocked as many people as the app allows.");
    // 204 for a person who does not exist too (nothing is stored): the answer must not tell which ids are accounts.
    return c.body(null, 204);
  });

  r.delete("/blocks/:userId", async (c) => {
    const target = c.req.param("userId");
    if (!isUserId(target)) return notFound(c);
    await db(c.env).delete(blocks).where(and(eq(blocks.blockerId, c.get("userId")), eq(blocks.blockedId, target)));
    return c.body(null, 204);
  });

  // The caller's own block list. It never includes avatars, and never the people who blocked the caller.
  r.get("/blocks", async (c) => {
    const rows = await db(c.env)
      .select({ id: users.id, displayName: users.displayName, handle: users.handle })
      .from(blocks)
      .innerJoin(users, eq(users.id, blocks.blockedId))
      .where(eq(blocks.blockerId, c.get("userId")))
      .orderBy(desc(blocks.createdAt), asc(users.id))
      .limit(MAX_LIST_ROWS);
    return c.json<BlocksResponse>({ blocked: rows.map((row) => ({ ...row, avatarUrl: null })) });
  });

  return r;
}
