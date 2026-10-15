import { normalizeHandle, RecentDay, type FullSummary, type LockedSummary, type SearchResponse } from "@app/sync-protocol";
import { and, asc, eq, gte, lt, ne, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { z } from "zod";
import { db } from "../db/client";
import { userStats, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { notFound, overBudget } from "../friends/http";
import { isUserId, notBlockedWith, relationJoins, relationOf } from "../friends/relations";
import { friendColumns, toFriendRow } from "../friends/views";
import type { RateLimiter } from "../lib/rateLimit";
import { activityDaysOf } from "../sync/stats";

const MAX_SEARCH_RESULTS = 10;
/** From this many characters an exact handle is looked up (the 400 under it stays, so a one-letter probe is not a request). */
const EXACT_MATCH_FROM = 3;
/** Only from this many characters are handles that START with the text listed. Short prefixes would list everyone ("dan" is 100 people). */
const PREFIX_MATCH_FROM = 5;
const SEARCH_BUDGET_PER_MINUTE = 20;
const MAX_QUERY_LENGTH = 64;

const RecentDays = z.array(RecentDay).max(7);

/** The stored `recent_days` JSON as the summary's field; NULL, malformed or invalid JSON leaves the field out (an old row, or one not computed yet). */
function recentDaysField(stored: string | null): { recentDays?: RecentDay[] } {
  if (stored === null) return {};
  try {
    const parsed = RecentDays.safeParse(JSON.parse(stored));
    return parsed.success ? { recentDays: parsed.data } : {};
  } catch {
    return {};
  }
}

/** /v1/users: search by handle and a person's summary. */
export function userRoutes(deps: AppDeps, limiter: RateLimiter) {
  const r = new Hono<AppEnv>();

  /**
   * Search by handle (never by name or email), to find a person whose handle you were given, not to browse: from 3
   * characters the exact handle, and only from 5 also the handles that start with the text (so a 3 or 4 letter probe
   * answers at most one person, not a list of everyone called "dana..."), at most MAX_SEARCH_RESULTS, the exact one first.
   * Only people who allow it (`searchable`), never the caller, never anyone in a block with the caller (either
   * direction). An exact lookup is one index seek; the prefix is an index range scan in the same D1 batch; each row costs a
   * handful of reads, and the scan stops at the limit. The text is compared as a range (`handle >= q AND handle < q+1`),
   * not with LIKE, so it needs no escaping.
   */
  r.get("/search", async (c) => {
    const me = c.get("userId");
    const limited = overBudget(c, limiter, `search:${me}`, SEARCH_BUDGET_PER_MINUTE, 60_000, deps.now().getTime());
    if (limited) return limited;

    const raw = c.req.query("handle") ?? "";
    if (raw.length > MAX_QUERY_LENGTH) return apiError(c, 400, "bad_request", "Malformed request.");
    const q = normalizeHandle(raw).replace(/^@/, "");
    if (q.length < EXACT_MATCH_FROM) return apiError(c, 400, "bad_request", "Type at least 3 characters.");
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
    const exactQuery = find(eq(users.handle, q), 1);
    let rows: Awaited<typeof exactQuery>;
    if (q.length < PREFIX_MATCH_FROM) {
      rows = await exactQuery;
    } else {
      const [exact, starts] = await d.batch([exactQuery, find(and(gte(users.handle, q), lt(users.handle, after), ne(users.handle, q)), MAX_SEARCH_RESULTS)]);
      rows = [...exact, ...starts];
    }
    return c.json<SearchResponse>({
      users: rows.slice(0, MAX_SEARCH_RESULTS).flatMap((row) =>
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
      .select({
        ...friendColumns(me),
        visibility: users.visibility,
        searchable: users.searchable,
        streakLongest: userStats.streakLongest,
        totalXp: userStats.totalXp,
        activityMask: userStats.activityMask,
        recentDays: userStats.recentDays,
        ...rel.columns,
      })
      .from(users)
      .leftJoin(userStats, eq(userStats.userId, users.id))
      .leftJoin(rel.mine, rel.mineOn(users.id))
      .leftJoin(rel.theirs, rel.theirsOn(users.id))
      .where(and(eq(users.id, target), notBlockedWith(me, users.id)))
      .limit(1);
    if (!row) return notFound(c);
    // A person who is not searchable is not discoverable by id either: the summary is the same 404 as for an unknown id unless the
    // two are already related (the caller follows them or asked to, or they follow the caller or asked to).
    if (!row.searchable && target !== me && row.mine === null && row.theirs === null) return notFound(c);

    const isPrivate = row.visibility === "private";
    if (target === me || row.mine === "active") {
      return c.json<FullSummary>({
        ...toFriendRow(row, deps.now()),
        relation: target === me ? "self" : "following",
        locked: false,
        private: isPrivate,
        streakLongest: row.streakLongest ?? 0,
        totalXp: row.totalXp ?? 0,
        activity30: activityDaysOf(row.activityMask ?? 0, row.lastActiveDay),
        ...recentDaysField(row.recentDays),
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
