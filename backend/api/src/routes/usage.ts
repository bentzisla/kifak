import { MAX_USAGE_BODY_BYTES, UsageBatch } from "@app/sync-protocol";
import { Hono } from "hono";
import { db } from "../db/client";
import { usageDays } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { readValidated } from "../lib/body";
import { createRateLimiter } from "../lib/rateLimit";

/** Batches one isolate accepts per minute from one `cf-connecting-ip` (an app sends one a day). */
export const USAGE_PER_IP_PER_MINUTE = 5;
/** Batches one isolate accepts per minute, from everyone together. */
export const USAGE_PER_MINUTE = 30;
/** Batches one isolate accepts per 24 hours: a ceiling on the D1 rows a flood can write (7 rows a batch at most). */
export const USAGE_PER_DAY = 5_000;
/** A day is stored only when it is at most this many days before the server's UTC date (the app keeps 7, plus time zones). */
export const USAGE_OLDEST_DAY = 9;
const MINUTE_MS = 60_000;
const DAY_MS = 24 * 60 * 60 * 1000;

const utcDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * POST /v1/usage: the anonymous daily usage batch of ADR 0029 §2, stored in `usage_days`.
 *
 * - No sign-in: a guest's app sends it too, and a signed-in app sends it without its token. The route is mounted in
 *   app.ts BEFORE the /v1 router and its auth gate, so an Authorization header is never read, and nothing here can link
 *   a batch to an account: the only identity is the random `analyticsId` the device made.
 * - The body is bounded and validated by the strict `UsageBatch` schema: closed patterns and numbers only, no field for
 *   a user id, a device id, an email, a name or free text. Nothing else of the request is stored: no IP (it is only a
 *   limiter key, in memory), no user agent, no time of day (`received_on` is a UTC date).
 * - One row per (analytics id, day). A day that is already stored is left as it is (the app sends a day once; a retry
 *   after a lost answer changes nothing). A day in the future or older than USAGE_OLDEST_DAY days is dropped silently.
 * - Limits per isolate (in memory, best effort like lib/rateLimit.ts), checked before the body is read: per client,
 *   everybody per minute, and everybody per day so that a flood cannot spend the database's daily write quota.
 * - The answer is 204 with no body whatever was stored, so it tells a caller nothing about what the table holds.
 */
export function usageRoutes(deps: Pick<AppDeps, "now">) {
  const r = new Hono<AppEnv>();
  const limiter = createRateLimiter(1_000);

  r.post("/", async (c) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");

    const nowMs = deps.now().getTime();
    const ip = c.req.header("cf-connecting-ip") ?? "unknown";
    let verdict = limiter.hit(`usage:ip:${ip}`, USAGE_PER_IP_PER_MINUTE, MINUTE_MS, nowMs);
    if (verdict.ok) verdict = limiter.hit("usage", USAGE_PER_MINUTE, MINUTE_MS, nowMs);
    if (verdict.ok) verdict = limiter.hit("usage:day", USAGE_PER_DAY, DAY_MS, nowMs);
    if (!verdict.ok) {
      c.header("Retry-After", String(verdict.retryAfterSeconds));
      return apiError(c, 429, "rate_limited", "Too many requests. Try again later.");
    }

    const batch = await readValidated(c, UsageBatch, MAX_USAGE_BODY_BYTES);
    const receivedOn = utcDay(nowMs);
    // Local days run up to 14 hours ahead of UTC, so "tomorrow" in UTC can be a finished day somewhere.
    const newest = utcDay(nowMs + DAY_MS);
    const oldest = utcDay(nowMs - USAGE_OLDEST_DAY * DAY_MS);
    const seen = new Set<string>();
    const rows = batch.days
      .filter((d) => d.day >= oldest && d.day <= newest && !seen.has(d.day) && seen.add(d.day))
      .map((d) => ({
        analyticsId: batch.analyticsId,
        day: d.day,
        receivedOn,
        appVersion: batch.appVersion,
        platform: batch.platform,
        contentSchemaVersion: batch.contentSchemaVersion,
        lessonsDone: d.lessonsDone,
        reviews: d.reviews,
        goalMet: d.goalMet,
        lessons: JSON.stringify(d.lessons),
        kinds: JSON.stringify(d.kinds),
      }));
    // One statement per day (11 bound values each): D1 allows 100 bound values in a statement.
    const database = db(c.env);
    for (const row of rows) await database.insert(usageDays).values(row).onConflictDoNothing();
    return c.body(null, 204);
  });

  return r;
}
