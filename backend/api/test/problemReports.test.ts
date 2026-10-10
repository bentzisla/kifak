import {
  ApiError,
  EXERCISE_REPORT_REASONS,
  MAX_PROBLEM_REPORT_BODY_BYTES,
  PROBLEM_REPORTS_PER_DAY,
  PROBLEM_REPORTS_PER_MINUTE,
  ProblemReportResponse,
  SCREEN_REPORT_REASONS,
  type ProblemReport,
} from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { HANDLED_REPORT_KEEP_DAYS, REPORT_KEEP_DAYS, sweepProblemReports } from "../src/problemReports/sweep";
import { client, clock, DAY_MS, T0, unique, uuidv7 } from "./helpers";

beforeEach(() => {
  clock.ms = T0;
});

const iso = (ms: number) => new Date(ms).toISOString();
const AT = "2026-10-14T08:59:00.000Z";

/** A valid report; every call gets its own id. */
const report = (over: Partial<ProblemReport> = {}): ProblemReport => ({
  id: uuidv7(clock.ms + Math.floor(Math.random() * 1000)),
  source: "screen",
  reason: "display",
  at: AT,
  appVersion: "1.6.0",
  platform: "android",
  ...over,
});
const exerciseReport = (over: Partial<ProblemReport> = {}): ProblemReport =>
  report({ source: "exercise", reason: "marked_wrong", lessonId: "u01.l1", exerciseId: "u01.l1.e03", exerciseKind: "typeAnswer", verdict: "wrong", ...over });

type Row = Record<string, unknown>;
const rows = async (userId: string) =>
  (await env.DB.prepare("SELECT * FROM problem_reports WHERE user_id = ? ORDER BY created_at, id").bind(userId).all<Row>()).results;
const count = async (userId: string) => (await rows(userId)).length;

/** Rows straight into D1 (one batch), `n` of them created at `createdAt`. */
async function seed(userId: string, n: number, createdAt: string, handledAt: string | null = null) {
  const ids = Array.from({ length: n }, () => unique("seed"));
  await env.DB.batch(
    ids.map((id) =>
      env.DB.prepare(
        "INSERT INTO problem_reports (user_id, id, source, reason, reported_at, app_version, platform, created_at, handled_at) VALUES (?, ?, 'screen', 'display', ?, '1.6.0', 'android', ?, ?)",
      ).bind(userId, id, createdAt, createdAt, handledAt),
    ),
  );
  return ids;
}

describe("POST /v1/problem-reports", () => {
  it("stores an exercise report with the token's user, the server's time and no handled time", async () => {
    const c = client();
    const a = await c.signIn();
    const body = exerciseReport({
      note: "התשובה שלי נכונה",
      contentVersion: "2026-10-10.1",
      route: "/lesson/u01.l1",
      prompt: "איך אומרים שלום?",
      answer: "مرحبا",
      verdict: "almost",
    });
    const res = await c.send("POST", "/v1/problem-reports", body, a.bearer);
    expect(res.status).toBe(200);
    expect(ProblemReportResponse.parse(res.json())).toEqual({ ok: true });
    expect(res.headers.get("cache-control")).toBe("no-store");

    expect(await rows(a.user.id)).toEqual([
      {
        user_id: a.user.id,
        id: body.id,
        source: "exercise",
        reason: "marked_wrong",
        note: "התשובה שלי נכונה",
        reported_at: AT,
        app_version: "1.6.0",
        platform: "android",
        content_version: "2026-10-10.1",
        route: "/lesson/u01.l1",
        lesson_id: "u01.l1",
        exercise_id: "u01.l1.e03",
        exercise_kind: "typeAnswer",
        prompt: "איך אומרים שלום?",
        answer: "مرحبا",
        verdict: "almost",
        created_at: iso(T0),
        handled_at: null,
      },
    ]);
  });

  it("stores a screen report and leaves the optional columns empty", async () => {
    const c = client();
    const a = await c.signIn();
    const body = report({ reason: "stuck" });
    expect((await c.send("POST", "/v1/problem-reports", body, a.bearer)).status).toBe(200);
    expect(await rows(a.user.id)).toMatchObject([
      { id: body.id, source: "screen", reason: "stuck", note: null, content_version: null, route: null, lesson_id: null, prompt: null, answer: null, verdict: null },
    ]);
  });

  it("accepts every reason of each source", async () => {
    const c = client();
    const a = await c.signIn();
    // 5 a minute: spread the sends over time.
    const all = [...EXERCISE_REPORT_REASONS.map((reason) => exerciseReport({ reason })), ...SCREEN_REPORT_REASONS.map((reason) => report({ reason }))];
    for (const [i, body] of all.entries()) {
      clock.ms = T0 + i * 20_000;
      expect((await c.send("POST", "/v1/problem-reports", body, a.bearer)).status, `${body.source} ${body.reason}`).toBe(200);
    }
    expect(await count(a.user.id)).toBe(all.length);
  });

  it("answers 401 without a valid access token and stores nothing", async () => {
    const c = client();
    const a = await c.signIn();
    const none = await c.send("POST", "/v1/problem-reports", report());
    expect(none.status).toBe(401);
    expect(ApiError.parse(none.json()).error.code).toBe("unauthorized");
    expect((await c.send("POST", "/v1/problem-reports", report(), "not-a-token")).status).toBe(401);
    expect(await count(a.user.id)).toBe(0);
  });

  it("scrubs the free text again on the server", async () => {
    const c = client();
    const a = await c.signIn();
    const body = exerciseReport({
      note: "ענו לי ב dana@example.com   בבקשה",
      prompt: "מה זה? @dana_cohen",
      answer: "0501234567890",
      route: "/add/ABCDEFGHJK?x=1",
    });
    expect((await c.send("POST", "/v1/problem-reports", body, a.bearer)).status).toBe(200);
    expect(await rows(a.user.id)).toMatchObject([
      { note: "ענו לי ב [email] בבקשה", prompt: "מה זה? @:handle", answer: "[num]", route: "/add/:param" },
    ]);
  });

  it("answers 400 with the house error shape for a body the schema refuses, and stores nothing", async () => {
    const c = client();
    const a = await c.signIn();
    const bad: unknown[] = [
      {},
      [],
      null,
      report({ reason: "marked_wrong" }), // an exercise reason on a screen report
      exerciseReport({ reason: "display" }), // a screen reason on an exercise report
      exerciseReport({ verdict: undefined }),
      exerciseReport({ lessonId: undefined }),
      exerciseReport({ exerciseKind: undefined }),
      { ...report(), userId: a.user.id },
      { ...report(), email: "a@b.co" },
      report({ id: "not-a-uuid" }),
      report({ at: "yesterday" }),
      report({ platform: "windows" as never }),
      report({ note: "n".repeat(301) }),
      report({ lessonId: "has space" }),
    ];
    for (const [i, body] of bad.entries()) {
      clock.ms = T0 + i * 20_000; // invalid bodies count towards the 5 a minute too
      const res = await c.send("POST", "/v1/problem-reports", body, a.bearer);
      expect(res.status, JSON.stringify(body).slice(0, 80)).toBe(400);
      expect(ApiError.parse(res.json()).error.code).toBe("bad_request");
    }
    expect((await c.call("/v1/problem-reports", { method: "POST", bearer: a.bearer, body: "{nope" })).status).toBe(400);
    expect(await count(a.user.id)).toBe(0);
  });

  it("refuses a body over 4 KB with 413, by header and by counting the stream", async () => {
    const c = client();
    const a = await c.signIn();
    const stream = await c.call("/v1/problem-reports", { method: "POST", bearer: a.bearer, body: "x".repeat(MAX_PROBLEM_REPORT_BODY_BYTES + 1) });
    expect(stream.status).toBe(413);
    expect(ApiError.parse(stream.json()).error.code).toBe("payload_too_large");
    const declared = await c.call("/v1/problem-reports", {
      method: "POST",
      bearer: a.bearer,
      body: "{}",
      headers: { "content-length": String(MAX_PROBLEM_REPORT_BODY_BYTES + 1) },
    });
    expect(declared.status).toBe(413);
    expect(await count(a.user.id)).toBe(0);
  });

  it("accepts the largest valid report", async () => {
    const c = client();
    const a = await c.signIn();
    const body = exerciseReport({
      note: "ש".repeat(300),
      prompt: "ש".repeat(300),
      answer: "ش".repeat(300),
      appVersion: "a".repeat(32),
      contentVersion: "c".repeat(64),
      route: "/" + "r".repeat(119),
      lessonId: "l".repeat(40),
      exerciseId: "e".repeat(80),
      exerciseKind: "k".repeat(40),
    });
    expect((await c.send("POST", "/v1/problem-reports", body, a.bearer)).status).toBe(200);
    expect(await count(a.user.id)).toBe(1);
  });

  it("stores a report once per id: a retry answers 200 with duplicate and writes nothing", async () => {
    const c = client();
    const a = await c.signIn();
    const body = exerciseReport({ note: "first" });
    expect((await c.send("POST", "/v1/problem-reports", body, a.bearer)).status).toBe(200);
    const again = await c.send("POST", "/v1/problem-reports", { ...body, note: "changed" }, a.bearer);
    expect(again.status).toBe(200);
    expect(ProblemReportResponse.parse(again.json())).toEqual({ ok: true, duplicate: true });
    expect(await rows(a.user.id)).toMatchObject([{ id: body.id, note: "first" }]);
  });

  it("does not let one user's id collide with another's", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    const body = report();
    expect((await c.send("POST", "/v1/problem-reports", body, a.bearer)).status).toBe(200);
    const other = await c.send("POST", "/v1/problem-reports", body, b.bearer);
    expect(other.status).toBe(200);
    expect(ProblemReportResponse.parse(other.json())).toEqual({ ok: true });
    expect([await count(a.user.id), await count(b.user.id)]).toEqual([1, 1]);
  });

  it("answers 429 beyond 5 a minute per user with Retry-After, and recovers", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    for (let i = 0; i < PROBLEM_REPORTS_PER_MINUTE; i++) {
      expect((await c.send("POST", "/v1/problem-reports", report(), a.bearer)).status, `report ${i + 1}`).toBe(200);
    }
    const limited = await c.send("POST", "/v1/problem-reports", report(), a.bearer);
    expect(limited.status).toBe(429);
    expect(ApiError.parse(limited.json()).error.code).toBe("rate_limited");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await count(a.user.id)).toBe(PROBLEM_REPORTS_PER_MINUTE);
    // Per user: somebody else is not affected.
    expect((await c.send("POST", "/v1/problem-reports", report(), b.bearer)).status).toBe(200);

    clock.ms += 61_000;
    expect((await c.send("POST", "/v1/problem-reports", report(), a.bearer)).status).toBe(200);
  });

  it("answers 429 report_limit at 30 stored reports in 24 hours, counts only that window, and still tells a retry it arrived", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    // 29 from the last day and 10 from before it (which do not count).
    await seed(a.user.id, PROBLEM_REPORTS_PER_DAY - 1, iso(T0 - DAY_MS + 60_000));
    await seed(a.user.id, 10, iso(T0 - DAY_MS - 60_000));
    const last = report();
    expect((await c.send("POST", "/v1/problem-reports", last, a.bearer)).status).toBe(200);

    const over = await c.send("POST", "/v1/problem-reports", report(), a.bearer);
    expect(over.status).toBe(429);
    expect(ApiError.parse(over.json()).error.code).toBe("report_limit");
    expect(await count(a.user.id)).toBe(PROBLEM_REPORTS_PER_DAY + 10);

    // A retry of a stored report is still a 200 duplicate, and somebody else is not limited.
    const retry = await c.send("POST", "/v1/problem-reports", last, a.bearer);
    expect(ProblemReportResponse.parse(retry.json())).toEqual({ ok: true, duplicate: true });
    expect((await c.send("POST", "/v1/problem-reports", report(), b.bearer)).status).toBe(200);

    // The oldest of the 30 falls out of the window a couple of minutes later.
    clock.ms += 2 * 60_000;
    expect((await c.send("POST", "/v1/problem-reports", report(), a.bearer)).status).toBe(200);
  });

  it("is POST only", async () => {
    const c = client();
    const a = await c.signIn();
    for (const method of ["GET", "PUT", "DELETE"]) {
      const res = await c.send(method, "/v1/problem-reports", undefined, a.bearer);
      expect(res.status, method).toBe(404);
    }
  });

  it("leaves the friends feature's /v1/reports alone", async () => {
    const c = client();
    const a = await c.signIn();
    const res = await c.send("POST", "/v1/reports", report(), a.bearer);
    expect(res.status).toBe(400);
    expect(await count(a.user.id)).toBe(0);
  });
});

describe("account deletion", () => {
  it("removes the account's reports and nobody else's", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    for (const who of [a, b]) {
      expect((await c.send("POST", "/v1/problem-reports", exerciseReport(), who.bearer)).status).toBe(200);
      expect((await c.send("POST", "/v1/problem-reports", report(), who.bearer)).status).toBe(200);
    }
    expect(await count(a.user.id)).toBe(2);

    expect((await c.send("DELETE", "/v1/me", undefined, a.bearer)).status).toBe(204);
    expect(await count(a.user.id)).toBe(0);
    expect(await count(b.user.id)).toBe(2);
  });
});

describe("sweepProblemReports", () => {
  // A month after the other tests' reports (T0): theirs are neither handled nor a year old, so the sweep leaves them.
  const NOW = T0 + 30 * DAY_MS;

  async function user() {
    const id = unique("report-user");
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, 'x@example.com', 'X', 'x')").bind(id).run();
    return id;
  }
  const exists = async (userId: string, id: string) =>
    (await env.DB.prepare("SELECT 1 AS one FROM problem_reports WHERE user_id = ? AND id = ?").bind(userId, id).first()) !== null;

  it("deletes reports handled over 180 days ago or created over 365 days ago, and nothing else", async () => {
    expect([HANDLED_REPORT_KEEP_DAYS, REPORT_KEEP_DAYS]).toEqual([180, 365]);
    const u = await user();
    const handledCutoff = NOW - HANDLED_REPORT_KEEP_DAYS * DAY_MS;
    const createdCutoff = NOW - REPORT_KEEP_DAYS * DAY_MS;
    const [fresh] = await seed(u, 1, iso(NOW - DAY_MS));
    const [handledRecently] = await seed(u, 1, iso(NOW - 200 * DAY_MS), iso(NOW - DAY_MS));
    const [handledLongAgo] = await seed(u, 1, iso(NOW - 300 * DAY_MS), iso(handledCutoff - 1000));
    const [handledExactly180] = await seed(u, 1, iso(NOW - 300 * DAY_MS), iso(handledCutoff));
    const [unhandledOld] = await seed(u, 1, iso(createdCutoff - 1000));
    const [unhandledExactly365] = await seed(u, 1, iso(createdCutoff));
    const [unhandled300] = await seed(u, 1, iso(NOW - 300 * DAY_MS));

    expect(await sweepProblemReports(env, new Date(NOW))).toBe(2);
    const kept = Object.fromEntries(
      await Promise.all(
        Object.entries({ fresh, handledRecently, handledLongAgo, handledExactly180, unhandledOld, unhandledExactly365, unhandled300 }).map(
          async ([name, id]) => [name, await exists(u, id!)] as const,
        ),
      ),
    );
    expect(kept).toEqual({
      fresh: true,
      handledRecently: true,
      handledLongAgo: false,
      handledExactly180: true, // `<`, not `<=`
      unhandledOld: false,
      unhandledExactly365: true,
      unhandled300: true,
    });
    expect(await sweepProblemReports(env, new Date(NOW))).toBe(0);
    // The user stays.
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE id = ?").bind(u).first()).toEqual({ n: 1 });
  });
});
