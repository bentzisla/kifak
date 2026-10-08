import { MAX_SESSIONS_PER_DAY } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { db } from "../src/db/client";
import { uuidv7 } from "../src/lib/uuid";
import { readActivity } from "../src/sync/activity";
import {
  MAX_BASELINES_PER_USER,
  MAX_EVENT_BYTES_PER_USER,
  MAX_EVENT_PAYLOAD_BYTES,
  MAX_EVENTS_PER_USER,
  MAX_NEW_BYTES_PER_USER_PER_DAY,
  MAX_NEW_EVENTS_PER_USER_PER_DAY,
  MAX_PREFS_PER_USER_PER_DAY,
} from "../src/sync/limits";
import { planInserts } from "../src/sync/plan";
import { screenPush, type Candidate } from "../src/sync/screen";
import { activityDaysOf, activityMaskOf, currentWeekStart, deriveStats, weekStartOf } from "../src/sync/stats";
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

describe("screenPush: event size", () => {
  const long = "w." + "x".repeat(98); // an item id at the schema's limit (100 characters)
  const review = (itemId: string) => ({ itemId, grade: "good" as const, at: isoOf("2026-10-14"), latencyMs: 900, kind: "k".repeat(40), skill: "recognition" as const });
  const bigSession = (n: number) => sessionEvent({ reviews: Array.from({ length: n }, () => review(long)) });

  it("rejects a session whose stored form is over 64 KB with event_too_large, and keeps one under it", () => {
    const big = bigSession(300);
    expect(JSON.stringify(big).length).toBeGreaterThan(MAX_EVENT_PAYLOAD_BYTES.session);
    const small = bigSession(100);
    expect(JSON.stringify(small).length).toBeLessThan(MAX_EVENT_PAYLOAD_BYTES.session);
    const { candidates, rejected } = screenPush([big, small], T0);
    expect(rejected).toEqual([{ id: big.id, reason: "event_too_large" }]);
    expect(candidates.map((c) => c.id)).toEqual([small.id]);
  });

  it("measures UTF-8 bytes, not characters", () => {
    // Two-byte Hebrew letters: the string is under the cap by length and over it by bytes.
    const hebrew = "w." + "ש".repeat(98);
    const e = sessionEvent({ reviews: Array.from({ length: 250 }, () => review(hebrew)) });
    const json = JSON.stringify(e);
    expect(json.length).toBeLessThan(MAX_EVENT_PAYLOAD_BYTES.session);
    expect(new TextEncoder().encode(json).length).toBeGreaterThan(MAX_EVENT_PAYLOAD_BYTES.session);
    expect(screenPush([e], T0).rejected).toEqual([{ id: e.id, reason: "event_too_large" }]);
  });

  it("measures what would be stored: keys the schema strips do not count", () => {
    const e = { ...sessionEvent(), junk: "x".repeat(MAX_EVENT_PAYLOAD_BYTES.session * 2) };
    const { candidates, rejected } = screenPush([e], T0);
    expect(rejected).toEqual([]);
    expect(candidates).toHaveLength(1);
  });

  it("rejects a baseline over 512 KB and keeps one under it", () => {
    const card = { due: "2026-10-20T10:00:00.000Z", stability: 3.123456789, difficulty: 5.123456789, elapsed_days: 2, scheduled_days: 3, learning_steps: 0, reps: 4, lapses: 0, state: 2, last_review: "2026-10-17T10:00:00.000Z" };
    const baseline = (n: number) => ({
      id: uuidv7(T0),
      type: "baseline" as const,
      createdAt: isoOf("2026-10-14"),
      cards: Object.fromEntries(Array.from({ length: n }, (_, i) => [`w.item${i}`, card])),
      completedSteps: [],
      xpByDay: {},
    });
    const big = baseline(2500);
    const ok = baseline(1500);
    expect(JSON.stringify(big).length).toBeGreaterThan(MAX_EVENT_PAYLOAD_BYTES.baseline);
    expect(JSON.stringify(ok).length).toBeLessThan(MAX_EVENT_PAYLOAD_BYTES.baseline);
    const { candidates, rejected } = screenPush([big, ok], T0);
    expect(rejected).toEqual([{ id: big.id, reason: "event_too_large" }]);
    expect(candidates.map((c) => c.id)).toEqual([ok.id]);
  });

  it("allows a prefs event only 2 KB (no valid prefs event is near it, the cap is a backstop)", () => {
    expect(MAX_EVENT_PAYLOAD_BYTES.prefs).toBe(2 * 1024);
    const prefs = { id: uuidv7(T0), type: "prefs" as const, createdAt: isoOf("2026-10-14"), updatedAt: isoOf("2026-10-14"), values: { name: "ש".repeat(40), addressGender: "f" as const, dailyGoalMinutes: 10 as const } };
    const { candidates, rejected } = screenPush([prefs], T0);
    expect(rejected).toEqual([]);
    expect(candidates[0]!.bytes).toBeLessThan(MAX_EVENT_PAYLOAD_BYTES.prefs);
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
  const empty = { eventCount: 0, eventBytes: 0, baselineCount: 0, insDay: null, insCount: 0, insPrefs: 0, insBytes: 0 };
  const base = {
    ownIds: new Set<string>(),
    foreignIds: new Set<string>(),
    sessionsPerDay: new Map<string, number>(),
    stored: empty,
    today: "2026-10-14",
    databaseFull: false,
  };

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
    expect(plan).toEqual({ toInsert: [], duplicates: [], rejected: [{ id: stolen.id, reason: "id_conflict" }], deferred: [] });
  });

  it("enforces the per-user event and byte quota, counting the batch itself", () => {
    const two = [cand(), cand()];
    const byCount = planInserts({ ...base, candidates: two, stored: { ...empty, eventCount: MAX_EVENTS_PER_USER - 1 } });
    expect(byCount.toInsert).toHaveLength(1);
    expect(byCount.rejected).toEqual([{ id: two[1]!.id, reason: "quota_exceeded" }]);
    const byBytes = planInserts({ ...base, candidates: two, stored: { ...empty, eventBytes: MAX_EVENT_BYTES_PER_USER - 150 } });
    expect(byBytes.toInsert).toHaveLength(1);
    expect(byBytes.rejected[0]!.reason).toBe("quota_exceeded");
  });

  const kind = (type: Candidate["type"]) => cand({ type, localDay: null, xp: null });

  it("stores at most 3 baselines per user, ever, counting the batch itself", () => {
    const four = Array.from({ length: 4 }, () => kind("baseline"));
    const fresh = planInserts({ ...base, candidates: four });
    expect(fresh.toInsert).toHaveLength(MAX_BASELINES_PER_USER);
    expect(fresh.rejected).toEqual([{ id: four[3]!.id, reason: "quota_exceeded" }]);
    const later = planInserts({ ...base, candidates: [kind("baseline")], stored: { ...empty, baselineCount: MAX_BASELINES_PER_USER } });
    expect(later.toInsert).toEqual([]);
    expect(later.rejected[0]!.reason).toBe("quota_exceeded");
    // A baseline already stored is a duplicate, not a new one: re-sending it keeps working at the cap.
    const own = kind("baseline");
    const again = planInserts({ ...base, candidates: [own], ownIds: new Set([own.id]), stored: { ...empty, baselineCount: MAX_BASELINES_PER_USER } });
    expect(again.duplicates).toEqual([own.id]);
  });

  it("stores at most 100 prefs events per user per UTC day, and the count restarts on another day", () => {
    const some = Array.from({ length: 3 }, () => kind("prefs"));
    const today = planInserts({ ...base, candidates: some, stored: { ...empty, insDay: "2026-10-14", insCount: 98, insPrefs: MAX_PREFS_PER_USER_PER_DAY - 2 } });
    expect(today.toInsert).toHaveLength(2);
    expect(today.rejected).toEqual([{ id: some[2]!.id, reason: "quota_exceeded" }]);
    const yesterday = planInserts({ ...base, candidates: some, stored: { ...empty, insDay: "2026-10-13", insCount: 100, insPrefs: MAX_PREFS_PER_USER_PER_DAY } });
    expect(yesterday.toInsert).toHaveLength(3);
    // Sessions are not prefs: they are not held back by the prefs cap.
    const mixed = planInserts({ ...base, candidates: [cand()], stored: { ...empty, insDay: "2026-10-14", insCount: 100, insPrefs: MAX_PREFS_PER_USER_PER_DAY } });
    expect(mixed.toInsert).toHaveLength(1);
  });

  it("defers (neither stores nor rejects) what is over today's budget, counting the batch itself", () => {
    const five = Array.from({ length: 5 }, () => cand());
    const plan = planInserts({ ...base, candidates: five, stored: { ...empty, insDay: "2026-10-14", insCount: MAX_NEW_EVENTS_PER_USER_PER_DAY - 2 } });
    expect(plan.toInsert.map((c) => c.id)).toEqual(five.slice(0, 2).map((c) => c.id));
    expect(plan.deferred).toEqual(five.slice(2).map((c) => c.id));
    expect(plan.rejected).toEqual([]);
    // Yesterday's count is today's zero.
    const next = planInserts({ ...base, candidates: five, stored: { ...empty, insDay: "2026-10-13", insCount: MAX_NEW_EVENTS_PER_USER_PER_DAY } });
    expect(next.toInsert).toHaveLength(5);
    expect(next.deferred).toEqual([]);
  });

  it("defers what would take today's stored bytes over 1 MB, per event, counting the batch itself", () => {
    expect(MAX_NEW_BYTES_PER_USER_PER_DAY).toBe(1024 * 1024);
    const big = (bytes: number) => cand({ bytes });
    const [a, b, c, small] = [big(400 * 1024), big(400 * 1024), big(400 * 1024), big(10 * 1024)];
    const plan = planInserts({ ...base, candidates: [a, b, c, small] });
    // a and b fit (800 KB); c would make 1,200 KB; the small one after it still fits (810 KB).
    expect(plan.toInsert.map((e) => e.id)).toEqual([a.id, b.id, small.id]);
    expect(plan.deferred).toEqual([c.id]);
    expect(plan.rejected).toEqual([]);
    // Bytes already stored today count; yesterday's do not; exactly 1 MB is allowed.
    const left = planInserts({ ...base, candidates: [big(1024)], stored: { ...empty, insDay: "2026-10-14", insBytes: MAX_NEW_BYTES_PER_USER_PER_DAY - 1024 } });
    expect(left.toInsert).toHaveLength(1);
    const over = planInserts({ ...base, candidates: [big(1025)], stored: { ...empty, insDay: "2026-10-14", insBytes: MAX_NEW_BYTES_PER_USER_PER_DAY - 1024 } });
    expect(over.deferred).toHaveLength(1);
    const next = planInserts({ ...base, candidates: [big(512 * 1024)], stored: { ...empty, insDay: "2026-10-13", insBytes: MAX_NEW_BYTES_PER_USER_PER_DAY } });
    expect(next.toInsert).toHaveLength(1); // the biggest event of all (a 512 KB baseline) always fits a fresh day
    // A duplicate is accepted whatever the budget; a deferred event is not a quota failure.
    const dup = cand({ bytes: 5000 });
    const full = planInserts({ ...base, candidates: [dup], ownIds: new Set([dup.id]), stored: { ...empty, insDay: "2026-10-14", insBytes: MAX_NEW_BYTES_PER_USER_PER_DAY } });
    expect(full.duplicates).toEqual([dup.id]);
  });

  it("does not count a duplicate against the budget, and a deferred session does not use up its local day", () => {
    const stored = Array.from({ length: 3 }, () => cand());
    const fresh = cand();
    const full = { ...empty, insDay: "2026-10-14", insCount: MAX_NEW_EVENTS_PER_USER_PER_DAY };
    const plan = planInserts({ ...base, candidates: [...stored, fresh], ownIds: new Set(stored.map((c) => c.id)), stored: full });
    expect(plan.duplicates).toHaveLength(3);
    expect(plan.deferred).toEqual([fresh.id]);
    // 39 sessions stored that local day, 2 pushed with no budget left: both are deferred, not "too many".
    const two = [cand(), cand()];
    const over = planInserts({ ...base, candidates: two, sessionsPerDay: new Map([["2026-10-14", 39]]), stored: full });
    expect(over.deferred).toHaveLength(2);
    expect(over.rejected).toEqual([]);
  });

  it("defers every new event while the database is over its size guard, but still accepts duplicates", () => {
    const stored = cand();
    const fresh = [cand(), kind("prefs"), kind("baseline")];
    const plan = planInserts({ ...base, candidates: [stored, ...fresh], ownIds: new Set([stored.id]), databaseFull: true });
    expect(plan.duplicates).toEqual([stored.id]);
    expect(plan.toInsert).toEqual([]);
    expect(plan.deferred).toEqual(fresh.map((c) => c.id));
    expect(plan.rejected).toEqual([]);
  });

  it("rejects for good (not defers) what no later day can fix, even with the budget used up", () => {
    const full = { ...empty, insDay: "2026-10-14", insCount: MAX_NEW_EVENTS_PER_USER_PER_DAY, eventCount: MAX_EVENTS_PER_USER };
    const plan = planInserts({ ...base, candidates: [cand()], stored: full, databaseFull: true });
    expect(plan.rejected).toEqual([{ id: expect.any(String), reason: "quota_exceeded" }]);
    expect(plan.deferred).toEqual([]);
    const day = planInserts({ ...base, candidates: [cand()], sessionsPerDay: new Map([["2026-10-14", 40]]), stored: { ...empty, insDay: "2026-10-14", insCount: MAX_NEW_EVENTS_PER_USER_PER_DAY } });
    expect(day.rejected[0]!.reason).toBe("too_many_sessions");
    expect(day.deferred).toEqual([]);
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
      { day: "2026-10-14", xp: 5, n: 2 },
      { day: "2026-10-12", xp: 40, n: 1 },
      { day: "2026-10-11", xp: 30, n: 4 },
      { day: "2026-10-10", xp: 20, n: 1 }, // before the week: read by the query, ignored by the week's numbers (but in recentDays)
    ];
    expect(deriveStats(days, xp, 0, new Date(T0))).toEqual({
      lastActiveDay: "2026-10-14",
      weekStart: "2026-10-11",
      weekXp: 75,
      streakCurrent: 1,
      streakLongest: 3,
      weekDaysMask: 0b0001011, // Sun 11, Mon 12 and Wed 14 (bits 0, 1, 3); Sat 10 is the week before
      activityMask: 0b11101, // counted back from the 14th: the 14th (bit 0), the 12th (2), the 11th (3) and the 10th (4)
      recentDays: [
        { d: "2026-10-10", xp: 20, n: 1 },
        { d: "2026-10-11", xp: 30, n: 4 },
        { d: "2026-10-12", xp: 40, n: 1 },
        { d: "2026-10-14", xp: 5, n: 2 },
      ],
    });
  });

  it("never lowers the stored record, even when only the newest days were read", () => {
    expect(deriveStats(["2026-10-14"], [{ day: "2026-10-14", xp: 1, n: 1 }], 120, new Date(T0))).toMatchObject({ streakCurrent: 1, streakLongest: 120 });
  });

  it("has no last day and an empty week for a learner without sessions", () => {
    expect(deriveStats([], [], 0, new Date(T0))).toEqual({ lastActiveDay: null, weekStart: "2026-10-11", weekXp: 0, streakCurrent: 0, streakLongest: 0, weekDaysMask: 0, activityMask: 0, recentDays: [] });
  });

  it("keeps only the 7 days that end on the last active day in recentDays, oldest first, whatever the input order", () => {
    const rows = [
      { day: "2026-10-14", xp: 5, n: 1 },
      { day: "2026-10-08", xp: 9, n: 2 }, // 6 days back: in
      { day: "2026-10-07", xp: 1, n: 1 }, // 7 days back: out
      { day: "2026-10-10", xp: 3, n: 3 },
    ];
    expect(deriveStats(["2026-10-14", "2026-10-10", "2026-10-08", "2026-10-07"], rows, 0, new Date(T0)).recentDays).toEqual([
      { d: "2026-10-08", xp: 9, n: 2 },
      { d: "2026-10-10", xp: 3, n: 3 },
      { d: "2026-10-14", xp: 5, n: 1 },
    ]);
    expect(deriveStats([], [], 0, new Date(T0)).recentDays).toEqual([]);
  });

  it("keeps the 30 days that end on the last active day as a mask, and turns it back into days, oldest first", () => {
    const days = ["2026-10-14", "2026-10-12", "2026-09-15", "2026-09-14", "2026-08-01"]; // the 15th of September is 29 days back, the 14th is 30
    const mask = activityMaskOf(days, "2026-10-14");
    expect(mask).toBe(1 | (1 << 2) | (1 << 29));
    expect(activityDaysOf(mask, "2026-10-14")).toEqual(["2026-09-15", "2026-10-12", "2026-10-14"]);
    // Order of the input does not matter, a repeated day is one bit, a day after the anchor sets nothing.
    expect(activityMaskOf([...days].reverse().concat("2026-10-12"), "2026-10-14")).toBe(mask);
    expect(activityMaskOf(["2026-10-15", "2026-10-14"], "2026-10-14")).toBe(1);
    expect(activityMaskOf([], null)).toBe(0);
    expect(activityDaysOf(0, "2026-10-14")).toEqual([]);
    expect(activityDaysOf(1, null)).toEqual([]);
    // Across a month and a year boundary.
    expect(activityDaysOf(activityMaskOf(["2027-01-02", "2026-12-31", "2026-12-03"], "2027-01-02"), "2027-01-02")).toEqual(["2026-12-31", "2027-01-02"]);
    expect(activityDaysOf(activityMaskOf(["2027-01-02", "2026-12-04"], "2027-01-02"), "2027-01-02")).toEqual(["2026-12-04", "2027-01-02"]); // 29 days back is still in
  });

  it("handles a streak across a month and a year boundary", () => {
    const days = ["2027-01-02", "2027-01-01", "2026-12-31", "2026-12-30"];
    expect(deriveStats(days, days.map((day) => ({ day, xp: 1, n: 1 })), 0, new Date(T0))).toMatchObject({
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
    expect(Object.fromEntries(a.recentDays.map((r) => [r.day, r.xp]))).toEqual({ "2026-10-14": 11, "2026-10-12": 40, "2026-10-08": 9 });
    expect(Object.fromEntries(a.recentDays.map((r) => [r.day, r.n]))).toEqual({ "2026-10-14": 2, "2026-10-12": 1, "2026-10-08": 1 });
    expect(await readActivity(db(env), userId, 2)).toMatchObject({ activeDays: ["2026-10-14", "2026-10-12"] });
    expect(await readActivity(db(env), await mkUser(), 400)).toEqual({ activeDays: [], recentDays: [] });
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
