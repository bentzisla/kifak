import { normalizeHandle, type FullSummary, type LockedSummary, type SearchResponse } from "@app/sync-protocol";
import { and, asc, eq, gte, lt, ne, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db/client";
import { userStats, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { notFound, overBudget } from "../friends/http";
import { isUserId, notBlockedWith, relationJoins, relationOf } from "../friends/relations";
import { friendColumns, toFriendRow } from "../friends/views";
import type { RateLimiter } from "../lib/rateLimit";

const MAX_SEARCH_RESULTS = 20;
const SEARCH_BUDGET_PER_MINUTE = 20;
const MAX_QUERY_LENGTH = 64;

/** /v1/users: search by handle and a person's summary. */
export function userRoutes(deps: AppDeps, limiter: RateLimiter) {
  const r = new Hono<AppEnv>();

  /**
   * Search by handle (never by name or email): the exact handle first, then handles that start with the text, at most
   * MAX_SEARCH_RESULTS. Only people who allow it (`searchable`), never the caller, never anyone in a block with the caller
   * (either direction). Two index range scans in one D1 batch; each row costs a handful of reads, and the scan stops at
   * the limit. The text is compared as a range (`handle >= q AND handle < q+1`), not with LIKE, so it needs no escaping.
   */
  r.get("/search", async (c) => {
    const me = c.get("userId");
    const limited = overBudget(c, limiter, `search:${me}`, SEARCH_BUDGET_PER_MINUTE, 60_000, deps.now().getTime());
    if (limited) return limited;

    const raw = c.req.query("handle") ?? "";
    if (raw.length > MAX_QUERY_LENGTH) return apiError(c, 400, "bad_request", "Malformed request.");
    const q = normalizeHandle(raw).replace(/^@/, "");
    if (q.length < 3) return apiError(c, 400, "bad_request", "Type at least 3 characters.");
    // No handle is longer than 20 characters or has other characters: nothing to look up.
    if (q.length > 20 || /[^a-z0-9_א-ת]/.test(q)) return c.json<SearchResponse>({ users: [] });

    const d = db(c.env);
    const rel = relationJoins(me);
    const find = (match: SQL | undefined, limit: number) =>
      d
        .select({ id: users.id, displayName: users.displayName, handle: users.handle, visibility: users.visibility, ...rel.columns })
        .from(users)
        .leftJoin(rel.mine, rel.mineOn(users.id))
        .leftJoin(rel.theirs, rel.theirsOn(users.id))
        .where(and(match, eq(users.searchable, true), ne(users.id, me), notBlockedWith(me, users.id)))
        .orderBy(asc(users.handle))
        .limit(limit);

    // The smallest string above every handle that starts with q (handles hold only [a-z0-9_] or Hebrew letters).
    const after = q.slice(0, -1) + String.fromCharCode(q.charCodeAt(q.length - 1) + 1);
    const [exact, starts] = await d.batch([
      find(eq(users.handle, q), 1),
      find(and(gte(users.handle, q), lt(users.handle, after), ne(users.handle, q)), MAX_SEARCH_RESULTS),
    ]);
    return c.json<SearchResponse>({
      users: [...exact, ...starts].slice(0, MAX_SEARCH_RESULTS).flatMap((row) =>
        row.handle === null
          ? []
          : [{ id: row.id, displayName: row.displayName, handle: row.handle, relation: relationOf(row.mine, row.theirs), private: row.visibility === "private" }],
      ),
    });
  });

  /**
   * A person's summary. The caller themselves or someone the caller actively follows gets the full numbers; anyone else
   * gets the locked form (name, handle, relation, whether the account is private), with no stats and no avatar. Missing
   * people and people in a block with the caller (either direction) are the same 404.
   */
  r.get("/:userId/summary", async (c) => {
    const target = c.req.param("userId");
    if (!isUserId(target)) return notFound(c);
    const me = c.get("userId");
    const rel = relationJoins(me);

    const [row] = await db(c.env)
      .select({ ...friendColumns, visibility: users.visibility, streakLongest: userStats.streakLongest, totalXp: userStats.totalXp, ...rel.columns })
      .from(users)
      .leftJoin(userStats, eq(userStats.userId, users.id))
      .leftJoin(rel.mine, rel.mineOn(users.id))
      .leftJoin(rel.theirs, rel.theirsOn(users.id))
      .where(and(eq(users.id, target), notBlockedWith(me, users.id)))
      .limit(1);
    if (!row) return notFound(c);

    const isPrivate = row.visibility === "private";
    if (target === me || row.mine === "active") {
      return c.json<FullSummary>({
        ...toFriendRow(row, deps.now()),
        relation: target === me ? "self" : "following",
        locked: false,
        private: isPrivate,
        streakLongest: row.streakLongest ?? 0,
        totalXp: row.totalXp ?? 0,
      });
    }
    return c.json<LockedSummary>({
      id: row.id,
      displayName: row.displayName,
      handle: row.handle,
      relation: relationOf(row.mine, row.theirs),
      locked: true,
      private: isPrivate,
    });
  });

  return r;
}
