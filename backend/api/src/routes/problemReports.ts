import {
  MAX_PROBLEM_REPORT_WITH_SCREENSHOT_BODY_BYTES,
  PROBLEM_REPORT_SCREENSHOTS_PER_DAY,
  PROBLEM_REPORT_SCREENSHOTS_STORED,
  PROBLEM_REPORTS_PER_DAY,
  PROBLEM_REPORTS_PER_MINUTE,
  ProblemReport,
  scrubProblemReport,
  type ProblemReportResponse,
} from "@app/sync-protocol";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { db, lastSeenDbSize, type Db } from "../db/client";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { readValidated } from "../lib/body";
import type { RateLimiter } from "../lib/rateLimit";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;

/**
 * No screenshot is stored while the database is above this size (Workers Free: 500 MB per D1 database). It is lower than
 * the events' guard (MAX_DB_BYTES_FOR_EVENTS, 400 MB), so screenshots can never be what stops sync. The size is the one
 * this isolate last saw in a batch's `meta.size_after` (db/client.ts); an isolate that has seen none does not block.
 */
export const MAX_DB_BYTES_FOR_SCREENSHOTS = 300 * 1024 * 1024;

/** The bytes of a base64 text that `ProblemReportScreenshot` already checked (well-formed, bounded). */
function decodeBase64(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/**
 * Stores the screenshot of the report this request just stored; false when it is left out. One statement, after the
 * report's own INSERT: it only finds a report row created at this request's time, so a retry of a stored report never
 * gets one added, and it counts the user's screenshots in the same statement (index ranges of
 * idx_problem_report_screenshots_user_day, at most 100 entries). A failure here keeps the report: it is answered as
 * stored without its screenshot, which the app accepts as delivered.
 */
async function storeScreenshot(
  d: Db,
  s: { userId: string; reportId: string; screenshot: string; now: string; since: string },
): Promise<boolean> {
  const size = lastSeenDbSize();
  if (size !== undefined && size > MAX_DB_BYTES_FOR_SCREENSHOTS) return false;
  const jpeg = decodeBase64(s.screenshot);
  try {
    const rows = await d.all<{ report_id: string }>(sql`
      INSERT INTO problem_report_screenshots (user_id, report_id, bytes, created_at, jpeg)
      SELECT ${s.userId}, ${s.reportId}, ${jpeg.byteLength}, ${s.now}, ${jpeg}
      WHERE EXISTS (SELECT 1 FROM problem_reports p WHERE p.user_id = ${s.userId} AND p.id = ${s.reportId} AND p.created_at = ${s.now})
        AND (SELECT count(*) FROM problem_report_screenshots x WHERE x.user_id = ${s.userId} AND x.created_at > ${s.since}) < ${PROBLEM_REPORT_SCREENSHOTS_PER_DAY}
        AND (SELECT count(*) FROM problem_report_screenshots x WHERE x.user_id = ${s.userId}) < ${PROBLEM_REPORT_SCREENSHOTS_STORED}
      ON CONFLICT (user_id, report_id) DO NOTHING
      RETURNING report_id`);
    return rows.length > 0;
  } catch (e) {
    console.error(JSON.stringify({ type: "problem_report_screenshot_failed", error: e instanceof Error ? e.name : "unknown" }));
    return false;
  }
}

/**
 * POST /v1/problem-reports (ADR 0011): a signed-in learner reports an exercise or a screen. (Not /v1/reports: that path is the
 * friends feature's report of a handle or name, routes/reports.ts.) The reporter is the token's user; the body names nobody.
 *
 * - 5 a minute per user (the in-memory limiter, like the other routes, before the body is read) and 30 per rolling 24 hours,
 *   which the database enforces: the INSERT only selects a row while the user's rows of the last 24 hours number fewer than 30
 *   (an index range on idx_problem_reports_user_day), so the limit holds across isolates and restarts.
 * - Idempotent: the key is (user_id, id) and the id is made by the app. An id that is already stored answers 200 with
 *   `duplicate: true` and writes nothing, also when the user is at the daily limit (the app is then told its retry arrived).
 * - The free text is scrubbed here again with the app's rules (a modified or older client is not trusted). No read endpoint:
 *   scripts/reports.mjs reads D1 with the owner's login.
 * - An optional screenshot (ADR 0011 §4a; the schema checked that it is base64 of a JPEG of at most 400 KB) goes to its own
 *   table, in a second statement right after the report's, and only together with a report this request stored: never onto
 *   a stored one (a retry). It is left out, and the report still stored (`screenshotDropped`), past 10 screenshots in 24 hours or 100
 *   stored for this user, or while the database is above MAX_DB_BYTES_FOR_SCREENSHOTS. The body limit is the one with a
 *   screenshot (about 550 KB); without one, the schema's field limits keep a report under 4 KB.
 */
export function problemReportRoutes(deps: AppDeps, limiter: RateLimiter) {
  const r = new Hono<AppEnv>();

  r.post("/", async (c) => {
    const me = c.get("userId");
    const nowMs = deps.now().getTime();
    const verdict = limiter.hit(`problem-report:${me}`, PROBLEM_REPORTS_PER_MINUTE, MINUTE_MS, nowMs);
    if (!verdict.ok) {
      c.header("Retry-After", String(verdict.retryAfterSeconds));
      return apiError(c, 429, "rate_limited", "Too many reports. Try again in a moment.");
    }

    const { screenshot, ...report } = scrubProblemReport(await readValidated(c, ProblemReport, MAX_PROBLEM_REPORT_WITH_SCREENSHOT_BODY_BYTES));
    const now = new Date(nowMs).toISOString();
    const since = new Date(nowMs - DAY_MS).toISOString();
    const d = db(c.env);
    const insertReport = d.all<{ id: string }>(sql`
      INSERT INTO problem_reports (
        user_id, id, source, reason, note, reported_at, app_version, platform, content_version, route,
        lesson_id, exercise_id, exercise_kind, prompt, answer, verdict, created_at
      )
      SELECT ${me}, ${report.id}, ${report.source}, ${report.reason}, ${report.note ?? null}, ${report.at}, ${report.appVersion},
        ${report.platform}, ${report.contentVersion ?? null}, ${report.route ?? null}, ${report.lessonId ?? null},
        ${report.exerciseId ?? null}, ${report.exerciseKind ?? null}, ${report.prompt ?? null}, ${report.answer ?? null},
        ${report.verdict ?? null}, ${now}
      WHERE (SELECT count(*) FROM problem_reports p WHERE p.user_id = ${me} AND p.created_at > ${since}) < ${PROBLEM_REPORTS_PER_DAY}
      ON CONFLICT (user_id, id) DO NOTHING
      RETURNING id`);

    const inserted = await insertReport;
    if (inserted.length > 0) {
      if (screenshot === undefined) return c.json<ProblemReportResponse>({ ok: true });
      const stored = await storeScreenshot(d, { userId: me, reportId: report.id, screenshot, now, since });
      return c.json<ProblemReportResponse>(stored ? { ok: true } : { ok: true, screenshotDropped: true });
    }

    // Nothing was inserted: this id is already stored (a retry), or the user is at the daily limit.
    const existing = await d.all<{ one: number }>(sql`SELECT 1 AS one FROM problem_reports WHERE user_id = ${me} AND id = ${report.id}`);
    if (existing.length > 0) return c.json<ProblemReportResponse>({ ok: true, duplicate: true });
    return apiError(c, 429, "report_limit", "You sent as many reports today as the app allows.");
  });

  return r;
}
