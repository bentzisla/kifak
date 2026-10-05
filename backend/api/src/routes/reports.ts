import { MAX_REPORT_NOTE, ReportRequest } from "@app/sync-protocol";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db/client";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { notFound, overBudget } from "../friends/http";
import { readValidated, SMALL_BODY_BYTES } from "../lib/body";
import type { RateLimiter } from "../lib/rateLimit";
import { cleanText, truncate } from "../lib/text";

/** Reports a user may file per day. In memory per isolate like the other limits (lib/rateLimit.ts): best effort. */
const REPORTS_PER_DAY = 5;
const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * POST /v1/reports: tell the owner about a handle or name. The reporter is the token's user. The row is only a record
 * for manual handling: nothing happens to the reported person, and they are never told. The reporter does not learn
 * anything either (204 whether or not the person had been reported before).
 */
export function reportRoutes(deps: AppDeps, limiter: RateLimiter) {
  const r = new Hono<AppEnv>();

  r.post("/", async (c) => {
    const body = await readValidated(c, ReportRequest, SMALL_BODY_BYTES);
    const me = c.get("userId");
    if (body.userId === me) return apiError(c, 400, "bad_request", "Malformed request.");
    const limited = overBudget(c, limiter, `report:${me}`, REPORTS_PER_DAY, DAY_MS, deps.now().getTime());
    if (limited) return limited;

    const note = body.note === undefined ? null : truncate(cleanText(body.note), MAX_REPORT_NOTE) || null;
    // One statement that only inserts for a person who exists (a foreign key violation would otherwise be a 500).
    const inserted = await db(c.env).all<{ id: number }>(sql`
      INSERT INTO reports (reporter_id, target_id, reason, note, created_at)
      SELECT ${me}, u.id, ${body.reason}, ${note}, ${deps.now().toISOString()} FROM users u WHERE u.id = ${body.userId}
      RETURNING id`);
    return inserted.length > 0 ? c.body(null, 204) : notFound(c);
  });

  return r;
}
