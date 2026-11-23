import { MAX_USAGE_BODY_BYTES, type UsageBatch } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { USAGE_OLDEST_DAY, USAGE_PER_IP_PER_MINUTE, USAGE_PER_MINUTE } from "../src/routes/usage";
import { USAGE_KEEP_DAYS, sweepUsage } from "../src/usage/sweep";
import { client, clock, DAY_MS, makeApp, nextIp, T0 } from "./helpers";

// T0 is 2026-10-14T09:00Z.
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const newId = () => Array.from({ length: 32 }, () => Math.floor(Math.random() * 16).toString(16)).join("");

const usageDay = (day: string): UsageBatch["days"][number] => ({
  day,
  lessons: [
    { lessonId: "u03.l2", completed: true, activeSeconds: 300, firstTryShare: 0.8 },
    { lessonId: "u03.l3", completed: false, leftAt: 4, activeSeconds: 60 },
  ],
  kinds: [{ kind: "tile_build", count: 6, medianSeconds: 8.4, skipped: 0 }, { kind: "speak", count: 0, skipped: 3 }],
  lessonsDone: 1,
  reviews: 2,
  goalMet: true,
});
const batchOf = (analyticsId: string, days: string[]): UsageBatch => ({ analyticsId, appVersion: "1.10.65", platform: "android", contentSchemaVersion: 6, days: days.map(usageDay) });

const rowsOf = async (analyticsId: string) =>
  (await env.DB.prepare("SELECT * FROM usage_days WHERE analytics_id = ? ORDER BY day").bind(analyticsId).all<Record<string, unknown>>()).results;

beforeEach(() => {
  clock.ms = T0;
});

describe("POST /v1/usage", () => {
  it("stores one row per day and answers 204 with no body", async () => {
    const c = client(makeApp());
    const id = newId();
    const res = await c.send("POST", "/v1/usage", batchOf(id, ["2026-10-12", "2026-10-13"]));
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const rows = await rowsOf(id);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toEqual({
      analytics_id: id,
      day: "2026-10-12",
      received_on: "2026-10-14",
      app_version: "1.10.65",
      platform: "android",
      content_schema_version: 6,
      lessons_done: 1,
      reviews: 2,
      goal_met: 1,
      lessons: JSON.stringify(usageDay("x").lessons),
      kinds: JSON.stringify(usageDay("x").kinds),
    });
  });

  it("needs no sign-in and never reads an Authorization header", async () => {
    const c = client(makeApp());
    for (const authorization of [undefined, "Bearer not-a-token", "Basic dXNlcjpwYXNz"]) {
      const id = newId();
      const res = await c.call("/v1/usage", {
        method: "POST",
        headers: { "content-type": "application/json", ...(authorization ? { authorization } : {}) },
        body: JSON.stringify(batchOf(id, ["2026-10-13"])),
      });
      expect(res.status, String(authorization)).toBe(204);
      expect(res.headers.get("www-authenticate")).toBeNull();
      expect(await rowsOf(id)).toHaveLength(1);
    }
  });

  it("stores nothing of the request but the batch: no IP, user agent or time of day", async () => {
    const c = client(makeApp());
    const id = newId();
    await c.call("/v1/usage?who=dana", {
      method: "POST",
      ip: "203.0.113.77",
      headers: { "content-type": "application/json", "user-agent": "SecretAgent/9", cookie: "sid=cookie-secret" },
      body: JSON.stringify(batchOf(id, ["2026-10-13"])),
    });
    const text = JSON.stringify(await rowsOf(id));
    for (const leak of ["203.0.113.77", "SecretAgent", "cookie-secret", "dana", "09:00", "T09"]) expect(text, leak).not.toContain(leak);
  });

  it("keeps the first batch of a day: a second one for the same id and day changes nothing", async () => {
    const c = client(makeApp());
    const id = newId();
    await c.send("POST", "/v1/usage", batchOf(id, ["2026-10-13"]));
    const again = batchOf(id, ["2026-10-13"]);
    again.days[0]!.reviews = 99;
    expect((await c.send("POST", "/v1/usage", again)).status).toBe(204);
    const rows = await rowsOf(id);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.reviews).toBe(2);
    // The same day twice in one batch is one row too.
    const other = newId();
    expect((await c.send("POST", "/v1/usage", batchOf(other, ["2026-10-13", "2026-10-13"]))).status).toBe(204);
    expect(await rowsOf(other)).toHaveLength(1);
  });

  it("drops days in the future or too old, silently", async () => {
    const c = client(makeApp());
    const id = newId();
    const tooOld = dayOf(T0 - (USAGE_OLDEST_DAY + 1) * DAY_MS);
    const oldest = dayOf(T0 - USAGE_OLDEST_DAY * DAY_MS);
    const res = await c.send("POST", "/v1/usage", batchOf(id, [tooOld, oldest, "2026-10-15", "2026-10-16", "2030-01-01"]));
    expect(res.status).toBe(204);
    // 2026-10-15 is tomorrow in UTC, which is already today east of it.
    expect((await rowsOf(id)).map((r) => r.day)).toEqual([oldest, "2026-10-15"]);
  });

  it("refuses a body the strict schema does not know, and stores nothing of it", async () => {
    const c = client(makeApp());
    const id = newId();
    const good = batchOf(id, ["2026-10-13"]);
    expect((await c.send("POST", "/v1/usage", { ...good, userId: "u1" })).status).toBe(400);
    expect((await c.send("POST", "/v1/usage", { ...good, analyticsId: "dana@example.com" })).status).toBe(400);
    expect((await c.send("POST", "/v1/usage", { ...good, days: [{ ...good.days[0], note: "שלום" }] })).status).toBe(400);
    expect((await c.send("POST", "/v1/usage", { ...good, days: [] })).status).toBe(400);
    expect((await c.call("/v1/usage", { method: "POST", body: "x".repeat(MAX_USAGE_BODY_BYTES + 1) })).status).toBe(413);
    expect(await rowsOf(id)).toHaveLength(0);
  });

  it("limits one client and everybody together, per isolate", async () => {
    const c = client(makeApp());
    const ip = nextIp();
    const post = (from: string) => c.call("/v1/usage", { method: "POST", ip: from, headers: { "content-type": "application/json" }, body: JSON.stringify(batchOf(newId(), ["2026-10-13"])) });
    for (let i = 0; i < USAGE_PER_IP_PER_MINUTE; i++) expect((await post(ip)).status).toBe(204);
    const limited = await post(ip);
    expect(limited.status).toBe(429);
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThan(0);
    // Other clients still get through, up to the shared budget.
    for (let i = USAGE_PER_IP_PER_MINUTE; i < USAGE_PER_MINUTE; i++) expect((await post(nextIp())).status, String(i)).toBe(204);
    expect((await post(nextIp())).status).toBe(429);
    clock.ms = T0 + 61_000;
    expect((await post(ip)).status).toBe(204);
  });

  it("only POST is public: other methods fall through to the auth gate", async () => {
    const c = client(makeApp());
    expect((await c.call("/v1/usage")).status).toBe(401);
    expect((await c.call("/v1/usage", { method: "DELETE" })).status).toBe(401);
  });
});

describe("sweepUsage", () => {
  const insert = (id: string, day: string, over: Partial<UsageBatch["days"][number]> = {}) => {
    const d = { ...usageDay(day), ...over };
    return env.DB.prepare(
      "INSERT INTO usage_days (analytics_id, day, received_on, app_version, platform, content_schema_version, lessons_done, reviews, goal_met, lessons, kinds) VALUES (?, ?, ?, '1.10.65', 'android', 6, ?, ?, ?, ?, ?)",
    )
      .bind(id, day, day, d.lessonsDone, d.reviews, d.goalMet ? 1 : 0, JSON.stringify(d.lessons), JSON.stringify(d.kinds))
      .run();
  };

  it("folds days older than 180 days into the monthly totals, deletes them, and keeps the rest", async () => {
    // Its own far-away months, and a table without the rows of the tests above (they are older than this cut-off too).
    await env.DB.prepare("DELETE FROM usage_days").run();
    const now = Date.parse("2031-09-13T03:17:00.000Z");
    expect(USAGE_KEEP_DAYS).toBe(180);
    const cutoff = dayOf(now - USAGE_KEEP_DAYS * DAY_MS); // 2031-03-17
    expect(cutoff).toBe("2031-03-17");
    const a = newId();
    const b = newId();
    await insert(a, "2031-02-10");
    await insert(b, "2031-02-10", { goalMet: false, lessons: [{ lessonId: "u03.l2", completed: true, firstTryShare: 1 }], lessonsDone: 1, reviews: 0 });
    await insert(a, "2031-03-16");
    await insert(a, cutoff); // exactly at the limit: kept
    await insert(a, "2031-09-12");

    expect(await sweepUsage(env, new Date(now))).toBe(3);
    expect((await rowsOf(a)).map((r) => r.day)).toEqual([cutoff, "2031-09-12"]);
    expect(await rowsOf(b)).toHaveLength(0);

    const lessons = (await env.DB.prepare("SELECT * FROM usage_lesson_months WHERE month LIKE '2031-%' ORDER BY month, lesson_id").all()).results;
    expect(lessons).toEqual([
      // u03.l2: played to the end twice, once with a time (300 s). u03.l3: left once.
      { month: "2031-02", lesson_id: "u03.l2", plays: 2, completions: 2, timed_completions: 1, active_seconds: 300 },
      { month: "2031-02", lesson_id: "u03.l3", plays: 1, completions: 0, timed_completions: 0, active_seconds: 0 },
      { month: "2031-03", lesson_id: "u03.l2", plays: 1, completions: 1, timed_completions: 1, active_seconds: 300 },
      { month: "2031-03", lesson_id: "u03.l3", plays: 1, completions: 0, timed_completions: 0, active_seconds: 0 },
    ]);
    const months = (await env.DB.prepare("SELECT * FROM usage_months WHERE month LIKE '2031-%' ORDER BY month").all()).results;
    expect(months).toEqual([
      { month: "2031-02", active_days: 2, lessons_done: 2, reviews: 2, goal_days: 1 },
      { month: "2031-03", active_days: 1, lessons_done: 1, reviews: 2, goal_days: 1 },
    ]);

    // A later run adds to the same months instead of replacing them, and a run with nothing old changes nothing.
    await insert(b, "2031-03-01");
    expect(await sweepUsage(env, new Date(now))).toBe(1);
    expect(await sweepUsage(env, new Date(now))).toBe(0);
    const march = await env.DB.prepare("SELECT * FROM usage_months WHERE month = '2031-03'").first();
    expect(march).toEqual({ month: "2031-03", active_days: 2, lessons_done: 2, reviews: 4, goal_days: 2 });
    const marchLesson = await env.DB.prepare("SELECT plays, active_seconds FROM usage_lesson_months WHERE month = '2031-03' AND lesson_id = 'u03.l2'").first();
    expect(marchLesson).toEqual({ plays: 2, active_seconds: 600 });
  });
});
