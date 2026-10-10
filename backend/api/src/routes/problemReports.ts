import {
  MAX_PROBLEM_REPORT_BODY_BYTES,
  PROBLEM_REPORTS_PER_DAY,
  PROBLEM_REPORTS_PER_MINUTE,
  ProblemReport,
  scrubProblemReport,
  type ProblemReportResponse,
} from "@app/sync-protocol";
import { sql } from "drizzle-orm";
import { Hono } from "hono";
import { db } from "../db/client";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { readValidated } from "../lib/body";
import type { RateLimiter } from "../lib/rateLimit";

const DAY_MS = 24 * 60 * 60 * 1000;
const MINUTE_MS = 60_000;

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

    const report = scrubProblemReport(await readValidated(c, ProblemReport, MAX_PROBLEM_REPORT_BODY_BYTES));
    const now = new Date(nowMs).toISOString();
    const since = new Date(nowMs - DAY_MS).toISOString();
    const d = db(c.env);
    const inserted = await d.all<{ id: string }>(sql`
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
    if (inserted.length > 0) return c.json<ProblemReportResponse>({ ok: true });

    // Nothing was inserted: this id is already stored (a retry), or the user is at the daily limit.
    const existing = await d.all<{ one: number }>(sql`SELECT 1 AS one FROM problem_reports WHERE user_id = ${me} AND id = ${report.id}`);
    if (existing.length > 0) return c.json<ProblemReportResponse>({ ok: true, duplicate: true });
    return apiError(c, 429, "report_limit", "You sent as many reports today as the app allows.");
  });

  return r;
}
