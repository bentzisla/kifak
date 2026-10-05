import { MAX_SESSIONS_PER_DAY } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { db } from "../src/db/client";
import { uuidv7 } from "../src/lib/uuid";
import { readActivity } from "../src/sync/activity";
import { MAX_EVENT_BYTES_PER_USER, MAX_EVENTS_PER_USER } from "../src/sync/limits";
import { planInserts } from "../src/sync/plan";
import { screenPush, type Candidate } from "../src/sync/screen";
import { currentWeekStart, deriveStats, weekStartOf } from "../src/sync/stats";
import { isoOf, meterD1, sessionEvent, T0, unique } from "./helpers";

describe("screenPush", () => {
  const now = T0;
  it("keeps the first copy of an id repeated in one push and ignores the rest", () => {
    const e = sessionEvent();
    const { candidates, rejected } = screenPush([e, e, { ...e, xp: 1 }], now);
    expect(candidates.map((c) => c.id)).toEqual([e.id]);
    expect(rejected).toEqual([]);
    expect(JSON.parse(candidates[0]!.payload).xp).toBe(e.xp);
  });

  it("reports the byte size of the stored payload (UTF-8, not UTF-16 units)", () => {
    const e = sessionEvent({ stepId: "lesson:u01.l1", reviews: [{ itemId: "w.שלום", grade: "good", at: isoOf("2026-10-14") }] });
    const [c] = screenPush([e], now).candidates;
    expect(c!.bytes).toBe(new TextEncoder().encode(c!.payload).length);
    expect(c!.bytes).toBeGreaterThan(c!.payload.length);
  });

  it("limits the reason to the name of the offending field", () => {
    const { rejected } = screenPush([{ ...sessionEvent(), reviews: [{ itemId: "x", grade: "bogus", at: "no" }] }], now);
    expect(rejected[0]!.reason).toBe("invalid_event: reviews.0.grade");
    expect(screenPush([{ id: "x".repeat(65), type: "nope" }], now).rejected[0]).toEqual({ id: "", reason: expect.stringMatching(/^invalid_event/) });
  });
});

describe("planInserts", () => {
  const cand = (over: Partial<Candidate> = {}): Candidate => ({
    id: Math.random().toString(36),
    type: "session",
    payload: "{}",
    bytes: 100,
    createdAt: "2026-10-14T10:00:00.000Z",
    localDay: "2026-10-14",
    xp: 1,
    ...over,
  });
  const base = { ownIds: new Set<string>(), foreignIds: new Set<string>(), sessionsPerDay: new Map<string, number>(), stored: { eventCount: 0, eventBytes: 0 } };

  it("does not let a duplicate count against the day cap", () => {
    const dups = Array.from({ length: MAX_SESSIONS_PER_DAY }, () => cand());
    const fresh = cand();
    const plan = planInserts({ ...base, candidates: [...dups, fresh], ownIds: new Set(dups.map((d) => d.id)), sessionsPerDay: new Map([["2026-10-14", MAX_SESSIONS_PER_DAY]]) });
    expect(plan.duplicates).toHaveLength(MAX_SESSIONS_PER_DAY);
    expect(plan.toInsert).toEqual([]);
    expect(plan.rejected).toEqual([{ id: fresh.id, reason: "too_many_sessions" }]); // only the NEW one is over the cap
  });

  it("counts earlier sessions of the same batch, per day", () => {
    const monday = Array.from({ length: MAX_SESSIONS_PER_DAY + 1 }, () => cand({ localDay: "2026-10-12" }));
    const tuesday = cand({ localDay: "2026-10-13" });
    const plan = planInserts({ ...base, candidates: [...monday, tuesday] });
    expect(plan.toInsert).toHaveLength(MAX_SESSIONS_PER_DAY + 1); // 40 Monday + 1 Tuesday
    expect(plan.rejected).toEqual([{ id: monday[MAX_SESSIONS_PER_DAY]!.id, reason: "too_many_sessions" }]);
  });

  it("never applies the session cap to other event types", () => {
    const prefs = Array.from({ length: 60 }, () => cand({ type: "prefs", localDay: null, xp: null }));
    expect(planInserts({ ...base, candidates: prefs }).toInsert).toHaveLength(60);
  });

  it("rejects ids that belong to another account, before anything else", () => {
    const stolen = cand();
    const plan = planInserts({ ...base, candidates: [stolen], foreignIds: new Set([stolen.id]) });
    expect(plan).toEqual({ toInsert: [], duplicates: [], rejected: [{ id: stolen.id, reason: "id_conflict" }] });
  });

  it("enforces the per-user event and byte quota, counting the batch itself", () => {
    const two = [cand(), cand()];
    const byCount = planInserts({ ...base, candidates: two, stored: { eventCount: MAX_EVENTS_PER_USER - 1, eventBytes: 0 } });
    expect(byCount.toInsert).toHaveLength(1);
    expect(byCount.rejected).toEqual([{ id: two[1]!.id, reason: "quota_exceeded" }]);
    const byBytes = planInserts({ ...base, candidates: two, stored: { eventCount: 0, eventBytes: MAX_EVENT_BYTES_PER_USER - 150 } });
    expect(byBytes.toInsert).toHaveLength(1);
    expect(byBytes.rejected[0]!.reason).toBe("quota_exceeded");
  });
});

describe("week and streak derivation", () => {
  it("starts weeks on Sunday", () => {
    expect(weekStartOf("2026-10-11")).toBe("2026-10-11"); // a Sunday is its own week start
    expect(weekStartOf("2026-10-10")).toBe("2026-10-04"); // Saturday
    expect(weekStartOf("2026-10-14")).toBe("2026-10-11"); // Wednesday
    expect(weekStartOf("2026-01-01")).toBe("2025-12-28"); // across a year
    expect(weekStartOf("2026-03-01")).toBe("2026-03-01"); // Sunday after February
  });

  it("uses Israel's calendar day for a new learner: Sat 22:30 UTC is already Sunday in Jerusalem", () => {
    expect(currentWeekStart(new Date("2026-10-10T22:30:00Z"))).toBe("2026-10-11"); // 01:30 Sunday in Jerusalem (UTC+3)
    expect(currentWeekStart(new Date("2026-10-10T20:30:00Z"))).toBe("2026-10-04"); // 23:30 Saturday
    expect(currentWeekStart(new Date("2026-01-03T22:30:00Z"))).toBe("2026-01-04"); // winter time, UTC+2
  });

  it("derives streak, week and last day from the session days, newest first", () => {
    const days = ["2026-10-14", "2026-10-12", "2026-10-11", "2026-10-10"];
    const xp = [
      { day: "2026-10-14", xp: 5 },
      { day: "2026-10-12", xp: 40 },
      { day: "2026-10-11", xp: 30 },
      { day: "2026-10-10", xp: 20 }, // before the week: read by the query, ignored here
    ];
    expect(deriveStats(days, xp, 0, new Date(T0))).toEqual({
      lastActiveDay: "2026-10-14",
      weekStart: "2026-10-11",
      weekXp: 75,
      streakCurrent: 1,
      streakLongest: 3,
      weekDaysMask: 0b0001011, // Sun 11, Mon 12 and Wed 14 (bits 0, 1, 3); Sat 10 is the week before
    });
  });

  it("never lowers the stored record, even when only the newest days were read", () => {
    expect(deriveStats(["2026-10-14"], [{ day: "2026-10-14", xp: 1 }], 120, new Date(T0))).toMatchObject({ streakCurrent: 1, streakLongest: 120 });
  });

  it("has no last day and an empty week for a learner without sessions", () => {
    expect(deriveStats([], [], 0, new Date(T0))).toEqual({ lastActiveDay: null, weekStart: "2026-10-11", weekXp: 0, streakCurrent: 0, streakLongest: 0, weekDaysMask: 0 });
  });

  it("handles a streak across a month and a year boundary", () => {
    const days = ["2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30"];
    expect(deriveStats(days, days.map((day) => ({ day, xp: 1 })), 0, new Date(T0))).toMatchObject({
      streakCurrent: 4,
      weekStart: "2026-12-27",
      weekXp: 4,
      lastActiveDay: "2027-01-02",
    });
  });
});

describe("readActivity (the stats query)", () => {
  const insert = (userId: string, day: string, xp: number) =>
    env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, local_day, xp, payload) VALUES (?, ?, 'session', ?, ?, ?, '{}')").bind(
      uuidv7(),
      userId,
      `${day}T10:00:00.000Z`,
      day,
      xp,
    );
  const mkUser = async () => {
    const id = unique("u");
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, 'x@example.com', 'X', 'x')").bind(id).run();
    return id;
  };

  it("returns the distinct days newest first and the XP of the newest week only", async () => {
    const userId = await mkUser();
    const other = await mkUser();
    await env.DB.batch([
      insert(userId, "2026-10-14", 5),
      insert(userId, "2026-10-14", 6),
      insert(userId, "2026-10-12", 40),
      insert(userId, "2026-10-08", 9),
      insert(userId, "2026-10-07", 1), // 7 days before the newest day: outside the XP window
      insert(userId, "2026-09-01", 2),
      insert(other, "2026-10-20", 99), // another user's later day must not leak in
    ]);
    const a = await readActivity(db(env), userId, 400);
    expect(a.activeDays).toEqual(["2026-10-14", "2026-10-12", "2026-10-08", "2026-10-07", "2026-09-01"]);
    expect(Object.fromEntries(a.recentXp.map((r) => [r.day, r.xp]))).toEqual({ "2026-10-14": 11, "2026-10-12": 40, "2026-10-08": 9 });
    expect(await readActivity(db(env), userId, 2)).toMatchObject({ activeDays: ["2026-10-14", "2026-10-12"] });
    expect(await readActivity(db(env), await mkUser(), 400)).toEqual({ activeDays: [], recentXp: [] });
  });

  it("agrees with a plain DISTINCT query on random data", async () => {
    const userId = await mkUser();
    let seed = 12345;
    const rand = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    const rows = Array.from({ length: 150 }, () => ({
      day: new Date(Date.parse("2026-01-01T00:00:00Z") + Math.floor(rand() * 200) * 86400000).toISOString().slice(0, 10),
      xp: 1 + Math.floor(rand() * 9),
    }));
    await env.DB.batch(rows.map((r) => insert(userId, r.day, r.xp)));
    const { results } = await env.DB.prepare("SELECT DISTINCT local_day AS day FROM events WHERE user_id = ? AND local_day IS NOT NULL ORDER BY local_day DESC LIMIT 400")
      .bind(userId)
      .all<{ day: string }>();
    const a = await readActivity(db(env), userId, 400);
    expect(a.activeDays).toEqual(results.map((r) => r.day));
    expect(a.activeDays.length).toBeGreaterThan(60);
  });

  it("reads about one index entry per active day, not one per session", async () => {
    const userId = await mkUser();
    // 80 active days x 8 sessions: a plain DISTINCT scan reads 640 entries, the seeking query about 80.
    const stmts = [];
    for (let d = 0; d < 80; d++) {
      const day = new Date(Date.parse("2026-06-01T00:00:00Z") + d * 86400000).toISOString().slice(0, 10);
      for (let s = 0; s < 8; s++) stmts.push(insert(userId, day, 1));
    }
    await env.DB.batch(stmts);
    const naive = await env.DB.prepare("SELECT DISTINCT local_day FROM events WHERE user_id = ? AND local_day IS NOT NULL ORDER BY local_day DESC LIMIT 400").bind(userId).all();
    expect(naive.meta.rows_read).toBeGreaterThanOrEqual(640);

    const meter = meterD1(env.DB);
    const a = await readActivity(db({ DB: meter.binding }), userId, 400);
    expect(a.activeDays).toHaveLength(80);
    // About 2 entries per day for the seeks + the newest week (7 days x 8 sessions) for the XP: a third of the 640 of the scan,
    // and the gap widens with every extra session per day (the scan grows with sessions, this with days).
    expect(meter.total.rowsRead).toBeLessThan(300);
    expect(meter.total.rowsRead).toBeLessThan(naive.meta.rows_read / 2);
    expect(meter.total.rowsWritten).toBe(0);
  });
});
