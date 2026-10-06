import { MAX_REPORT_NOTE, ReportRequest } from "@app/sync-protocol";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db/client";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { overBudget } from "../friends/http";
import { readValidated, SMALL_BODY_BYTES } from "../lib/body";
import type { RateLimiter } from "../lib/rateLimit";
import { cleanText, truncate } from "../lib/text";

/** Reports a reporter may file per 24 hours. The database enforces it (below); the in-memory limiter is a first line per isolate. */
export const REPORTS_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * POST /v1/reports: tell the owner about a handle or name. The reporter is the token's user. The row is only a record
 * for manual handling: nothing happens to the reported person, and they are never told.
 *
 * The 5-a-day limit is part of the INSERT itself (a count of the reporter's rows from the last 24 hours), so it holds
 * across isolates and restarts, which the in-memory limiter cannot promise. The answers do not depend on the reported
 * person: 204 for a stored report AND for an id that is not an account (nothing is stored), and 429 once the reporter
 * is at the limit whoever the id belongs to. So neither "does this id exist" nor "was this person reported before" can be
 * read from a response.
 */
export function reportRoutes(deps: AppDeps, limiter: RateLimiter) {
  const r = new Hono<AppEnv>();

  r.post("/", async (c) => {
    const body = await readValidated(c, ReportRequest, SMALL_BODY_BYTES);
    const me = c.get("userId");
    if (body.userId === me) return apiError(c, 400, "bad_request", "Malformed request.");
    const now = deps.now();
    const limited = overBudget(c, limiter, `report:${me}`, REPORTS_PER_DAY, DAY_MS, now.getTime());
    if (limited) return limited;

    const note = body.note === undefined ? null : truncate(cleanText(body.note), MAX_REPORT_NOTE) || null;
    const since = new Date(now.getTime() - DAY_MS).toISOString();
    const d = db(c.env);
    // One statement that only inserts for a person who exists (a foreign key violation would otherwise be a 500) and
    // while the reporter has filed fewer than REPORTS_PER_DAY reports in the last 24 hours (an index range on
    // idx_reports_reporter, at most 5 entries read).
    const inserted = await d.all<{ id: number }>(sql`
      INSERT INTO reports (reporter_id, target_id, reason, note, created_at)
      SELECT ${me}, u.id, ${body.reason}, ${note}, ${now.toISOString()} FROM users u
      WHERE u.id = ${body.userId}
        AND (SELECT count(*) FROM reports r WHERE r.reporter_id = ${me} AND r.created_at > ${since}) < ${REPORTS_PER_DAY}
      RETURNING id`);
    if (inserted.length > 0) return c.body(null, 204);

    // Nothing was stored: the reporter is at the limit, or the id is not an account. Only the limit is told.
    const [recent] = await d.all<{ n: number; oldest: string | null }>(
      sql`SELECT count(*) AS n, min(created_at) AS oldest FROM reports WHERE reporter_id = ${me} AND created_at > ${since}`,
    );
    if (Number(recent?.n ?? 0) >= REPORTS_PER_DAY) {
      // The next slot opens when the oldest report of the last 24 hours is a day old.
      const opens = (recent?.oldest ? Date.parse(recent.oldest) : now.getTime()) + DAY_MS;
      c.header("Retry-After", String(Math.max(1, Math.ceil((opens - now.getTime()) / 1000))));
      return apiError(c, 429, "rate_limited", "Too many reports today. Try again tomorrow.");
    }
    return c.body(null, 204);
  });

  return r;
}
