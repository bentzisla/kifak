import { MAX_SESSIONS_PER_DAY, type BaselineEvent, type PrefsEvent } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_DB_BYTES_FOR_EVENTS } from "../src/sync/limits";
import { client, clock, countRows, DAY_MS, isoOf, makeApp, meterD1, sessionEvent, T0, testEnv, uuidv7 } from "./helpers";

// Free-tier abuse limits (F1, F2): what one account can add per request, per UTC day and in all, and what the
// database as a whole accepts. The numbers are written out here on purpose: a test that imported the constants
// would still pass if someone raised them again.

beforeEach(() => {
  clock.ms = T0;
});

const prefsEvent = (over: Partial<PrefsEvent> = {}): PrefsEvent => ({
  id: uuidv7(T0),
  type: "prefs",
  createdAt: isoOf("2026-10-14"),
  updatedAt: isoOf("2026-10-14"),
  values: { dailyGoalMinutes: 10 },
  ...over,
});
const baselineEvent = (over: Partial<BaselineEvent> = {}): BaselineEvent => ({
  id: uuidv7(T0),
  type: "baseline",
  createdAt: isoOf("2026-10-14"),
  cards: {},
  completedSteps: ["lesson:u01.l1"],
  xpByDay: { "2026-10-01": 10 },
  ...over,
});

const stats = (userId: string) => env.DB.prepare("SELECT * FROM user_stats WHERE user_id = ?").bind(userId).first<Record<string, any>>();
const dayPlus = (from: string, n: number) => new Date(Date.parse(`${from}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
const ids = (events: { id: string }[]) => events.map((e) => e.id);

/** `n` sessions on `n / 40` consecutive local days (the per-day cap is 40), oldest first. */
const sessions = (n: number, from = "2026-09-01") =>
  Array.from({ length: n }, (_, i) => sessionEvent({ localDay: dayPlus(from, Math.floor(i / MAX_SESSIONS_PER_DAY)), xp: 1 }));

/** The next UTC day, 01:00. Access tokens last an hour, so the caller signs in again. */
const tomorrow = () => {
  clock.ms = Date.parse("2026-10-15T01:00:00.000Z");
};

describe("per-event size", () => {
  it("rejects an oversized event with event_too_large, stores nothing of it and still takes the rest of the batch", async () => {
    const c = client();
    const a = await c.signIn();
    const long = "w." + "x".repeat(98);
    const big = sessionEvent({
      localDay: "2026-10-12",
      reviews: Array.from({ length: 300 }, () => ({ itemId: long, grade: "good" as const, at: isoOf("2026-10-12"), latencyMs: 900, kind: "k".repeat(40), skill: "recognition" as const })),
    });
    expect(JSON.stringify(big).length).toBeGreaterThan(64 * 1024);
    const ok = sessionEvent({ localDay: "2026-10-13" });
    const res = await c.syncOk(a.bearer, { push: [big, ok] });
    expect(res.accepted).toEqual([ok.id]);
    expect(res.rejected).toEqual([{ id: big.id, reason: "event_too_large" }]);
    expect(await countRows("events", a.user.id)).toBe(1);
    expect((await stats(a.user.id))?.["event_count"]).toBe(1);
  });
});

describe("per-user storage caps: 10,000 events and 4 MB", () => {
  const seed = (userId: string, set: string, value: number) =>
    env.DB.prepare(`INSERT INTO user_stats (user_id, ${set}, updated_at) VALUES (?, ?, '2026-10-14T09:00:00.000Z')`).bind(userId, value).run();

  it("stops at 10,000 stored events, counting the batch itself", async () => {
    const c = client();
    const a = await c.signIn();
    await seed(a.user.id, "event_count", 9_999);
    const [first, second] = [sessionEvent({ localDay: "2026-10-12" }), sessionEvent({ localDay: "2026-10-13" })];
    const res = await c.syncOk(a.bearer, { push: [first, second] });
    expect(res.accepted).toEqual([first.id]);
    expect(res.rejected).toEqual([{ id: second.id, reason: "quota_exceeded" }]);
  });

  it("stops at 4 MB of stored payload", async () => {
    const c = client();
    const a = await c.signIn();
    await seed(a.user.id, "event_bytes", 4 * 1024 * 1024 - 10);
    const e = sessionEvent();
    expect((await c.syncOk(a.bearer, { push: [e] })).rejected).toEqual([{ id: e.id, reason: "quota_exceeded" }]);
    // One byte of room is not enough either, but an exactly fitting event is stored.
    const b = await c.signIn();
    const probe = sessionEvent();
    await seed(b.user.id, "event_bytes", 4 * 1024 * 1024 - JSON.stringify(probe).length);
    expect((await c.syncOk(b.bearer, { push: [probe] })).accepted).toEqual([probe.id]);
  });
});

describe("baseline events: at most 3 per user, ever", () => {
  it("accepts three over time and rejects the fourth for good", async () => {
    const c = client();
    const a = await c.signIn();
    const four = Array.from({ length: 4 }, () => baselineEvent());
    for (const b of four.slice(0, 3)) expect((await c.syncOk(a.bearer, { push: [b] })).accepted).toEqual([b.id]);
    const res = await c.syncOk(a.bearer, { push: [four[3]!] });
    expect(res.accepted).toEqual([]);
    expect(res.rejected).toEqual([{ id: four[3]!.id, reason: "quota_exceeded" }]);
    expect((await stats(a.user.id))?.["baseline_count"]).toBe(3);
    // Tomorrow is no different: the cap is not daily.
    tomorrow();
    const later = await c.signInAgain(a);
    const fifth = baselineEvent();
    expect((await c.syncOk(later.bearer, { push: [fifth] })).rejected).toEqual([{ id: fifth.id, reason: "quota_exceeded" }]);
    // A stored baseline can still be pushed again (a lost answer, a second device that has it).
    expect((await c.syncOk(later.bearer, { push: [four[0]!] })).accepted).toEqual([four[0]!.id]);
  });

  it("counts the batch itself: four in one push store three", async () => {
    const c = client();
    const a = await c.signIn();
    const four = Array.from({ length: 4 }, () => baselineEvent());
    const res = await c.syncOk(a.bearer, { push: four });
    expect(res.accepted).toEqual(ids(four.slice(0, 3)));
    expect(res.rejected).toEqual([{ id: four[3]!.id, reason: "quota_exceeded" }]);
    expect(await countRows("events", a.user.id)).toBe(3);
  });

  it("does not hold up sessions or other users", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    await c.syncOk(a.bearer, { push: Array.from({ length: 3 }, () => baselineEvent()) });
    const s = sessionEvent();
    expect((await c.syncOk(a.bearer, { push: [s] })).accepted).toEqual([s.id]);
    expect((await c.syncOk(b.bearer, { push: [baselineEvent()] })).rejected).toEqual([]);
  });
});

describe("prefs events: at most 100 per user per UTC day", () => {
  it("rejects the 101st of a day, lets sessions through, and starts over the next UTC day", async () => {
    const c = client();
    const a = await c.signIn();
    for (let i = 0; i < 2; i++) {
      const res = await c.syncOk(a.bearer, { push: Array.from({ length: 50 }, () => prefsEvent()) });
      expect(res.accepted).toHaveLength(50);
    }
    expect((await stats(a.user.id))?.["ins_prefs"]).toBe(100);

    const extra = prefsEvent();
    const s = sessionEvent();
    const res = await c.syncOk(a.bearer, { push: [extra, s] });
    expect(res.accepted).toEqual([s.id]);
    expect(res.rejected).toEqual([{ id: extra.id, reason: "quota_exceeded" }]);

    tomorrow();
    const again = await c.signInAgain(a);
    const fresh = prefsEvent();
    expect((await c.syncOk(again.bearer, { push: [fresh] })).accepted).toEqual([fresh.id]);
    expect(await stats(a.user.id)).toMatchObject({ ins_day: "2026-10-15", ins_count: 1, ins_prefs: 1 });
  });

  it("does not count prefs events that are already stored", async () => {
    const c = client();
    const a = await c.signIn();
    const batch = Array.from({ length: 100 }, () => prefsEvent());
    expect((await c.syncOk(a.bearer, { push: batch.slice(0, 50) })).accepted).toHaveLength(50);
    expect((await c.syncOk(a.bearer, { push: batch.slice(50) })).accepted).toHaveLength(50);
    // All 100 again (a retry after a lost answer): duplicates, accepted, nothing over the cap.
    const again = await c.syncOk(a.bearer, { push: batch });
    expect(again.accepted).toHaveLength(100);
    expect(again.rejected).toEqual([]);
  });
});

describe("daily budget: 300 new events per user per UTC day", () => {
  it("defers the rest (neither accepted nor rejected, not stored) and takes it the next UTC day", async () => {
    const c = client();
    const a = await c.signIn();
    const all = sessions(320); // 8 local days of 40
    const r1 = await c.syncOk(a.bearer, { push: all.slice(0, 200) });
    expect(r1.accepted).toHaveLength(200);
    const r2 = await c.syncOk(a.bearer, { push: all.slice(200) });
    expect(r2.accepted).toEqual(ids(all.slice(200, 300)));
    expect(r2.rejected).toEqual([]); // not rejected: the device must keep these and send them again
    expect(r2.accepted).not.toContain(all[300]!.id);
    expect(await countRows("events", a.user.id)).toBe(300);
    expect(await stats(a.user.id)).toMatchObject({ ins_day: "2026-10-14", ins_count: 300, event_count: 300 });
    expect(r2.stats.totalXp).toBe(300); // the deferred 20 are not in the stats either

    // Re-sending: the 100 stored are accepted again (a duplicate costs nothing), the 20 stay deferred.
    const r3 = await c.syncOk(a.bearer, { push: all.slice(200) });
    expect(r3.accepted).toEqual(ids(all.slice(200, 300)));
    expect(r3.rejected).toEqual([]);
    expect(await countRows("events", a.user.id)).toBe(300);

    tomorrow();
    const next = await c.signInAgain(a);
    const r4 = await c.syncOk(next.bearer, { deviceId: "dev-2", push: all.slice(300) });
    expect(r4.accepted).toEqual(ids(all.slice(300)));
    expect(r4.rejected).toEqual([]);
    expect(await countRows("events", a.user.id)).toBe(320);
    expect(await stats(a.user.id)).toMatchObject({ ins_day: "2026-10-15", ins_count: 20, event_count: 320 });
  });

  it("counts every type, and every request of the day together", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { push: sessions(120) });
    await c.syncOk(a.bearer, { push: [...sessions(80, "2026-08-01"), ...Array.from({ length: 50 }, () => prefsEvent()), baselineEvent()] });
    expect((await stats(a.user.id))?.["ins_count"]).toBe(251);
    const last = [...sessions(40, "2026-07-01"), ...sessions(40, "2026-06-01")];
    const res = await c.syncOk(a.bearer, { push: last });
    expect(res.accepted).toEqual(ids(last.slice(0, 49)));
    expect(res.rejected).toEqual([]);
    expect((await stats(a.user.id))?.["ins_count"]).toBe(300);
  });

  it("is per user: another account has its own budget", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    await env.DB.prepare("INSERT INTO user_stats (user_id, ins_day, ins_count, updated_at) VALUES (?, '2026-10-14', 300, '2026-10-14T09:00:00.000Z')").bind(a.user.id).run();
    const mine = sessionEvent();
    const theirs = sessionEvent();
    expect((await c.syncOk(a.bearer, { push: [mine] })).accepted).toEqual([]);
    expect((await c.syncOk(b.bearer, { push: [theirs] })).accepted).toEqual([theirs.id]);
  });

  it("adds up the counters of two devices syncing at the same moment (they are incremented in SQL)", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    await c.syncOk(phone.bearer, { push: [sessionEvent({ localDay: "2026-10-01" })] }); // the stats row exists
    await Promise.all([
      c.syncOk(phone.bearer, { deviceId: "phone", push: [sessionEvent({ localDay: "2026-10-02" }), prefsEvent()] }),
      c.syncOk(web.bearer, { deviceId: "web", push: [sessionEvent({ localDay: "2026-10-03" }), sessionEvent({ localDay: "2026-10-04" }), prefsEvent()] }),
    ]);
    expect(await stats(phone.user.id)).toMatchObject({ ins_day: "2026-10-14", ins_count: 6, ins_prefs: 2, event_count: 6 });
  });

  it("restarts the count in SQL when the stored day is not today", async () => {
    const c = client();
    const a = await c.signIn();
    await env.DB.prepare("INSERT INTO user_stats (user_id, ins_day, ins_count, ins_prefs, updated_at) VALUES (?, '2026-10-13', 300, 100, '2026-10-13T09:00:00.000Z')").bind(a.user.id).run();
    const res = await c.syncOk(a.bearer, { push: [sessionEvent(), prefsEvent()] });
    expect(res.accepted).toHaveLength(2);
    expect(await stats(a.user.id)).toMatchObject({ ins_day: "2026-10-14", ins_count: 2, ins_prefs: 1 });
  });

  it("does not make a normal push dearer: one session is still 6 rows written, a prefs event 6, and no extra D1 call", async () => {
    const meter = meterD1(env.DB);
    const c = client(makeApp(), testEnv({ DB: meter.binding }));
    const a = await c.signIn();
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-13" })] });
    meter.reset();
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-14" })] });
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(6);
    expect(meter.total.calls).toBeLessThanOrEqual(6);
    meter.reset();
    await c.syncOk(a.bearer, { push: [prefsEvent()] });
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(6);
    expect(meter.total.calls).toBeLessThanOrEqual(4);
  });

  it("backfills baseline_count for learners who already had baselines (the migration's UPDATE)", async () => {
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0005"));
    const update = migration?.queries.find((q) => q.trim().startsWith("UPDATE"));
    expect(update).toBeDefined();
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    for (const [user, type, n] of [[a.user.id, "baseline", 2], [a.user.id, "session", 3], [b.user.id, "session", 1]] as const) {
      for (let i = 0; i < n; i++) {
        await env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, payload) VALUES (?, ?, ?, 'x', '{}')").bind(uuidv7(), user, type).run();
      }
    }
    await env.DB.batch([a.user.id, b.user.id].map((u) => env.DB.prepare("INSERT INTO user_stats (user_id, updated_at) VALUES (?, 'x')").bind(u)));
    await env.DB.prepare(update!).run();
    expect((await stats(a.user.id))?.["baseline_count"]).toBe(2);
    expect((await stats(b.user.id))?.["baseline_count"]).toBe(0);
  });
});

describe("sync request rate: 10 a minute per user", () => {
  it("answers 429 with Retry-After on the 11th request of a minute, per user, and recovers", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    for (let i = 0; i < 10; i++) await c.syncOk(a.bearer);
    const limited = await c.sync(a.bearer, {}, 429);
    expect(limited.json<any>().error.code).toBe("rate_limited");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    expect(Number(limited.headers.get("retry-after"))).toBeLessThanOrEqual(60);
    // Another account is not held back, and the refused request wrote nothing.
    await c.syncOk(b.bearer);
    const e = sessionEvent();
    await c.sync(a.bearer, { push: [e] }, 429);
    expect(await countRows("events", a.user.id)).toBe(0);

    clock.ms = T0 + 61_000;
    await c.syncOk(a.bearer, { push: [e] });
    expect(await countRows("events", a.user.id)).toBe(1);
  });

  it("is checked before the body is read: a refused request is cheap even with a bad body", async () => {
    const c = client();
    const a = await c.signIn();
    for (let i = 0; i < 10; i++) await c.syncOk(a.bearer);
    const res = await c.call("/v1/sync", { method: "POST", bearer: a.bearer, body: "{nope" });
    expect(res.status).toBe(429);
  });
});

describe("database size guard: no new events above 400 MB", () => {
  /** The real D1 with `meta.size_after` replaced, as if the database had that size. */
  const withSize = (bytes: number): D1Database =>
    new Proxy(env.DB, {
      get(target, prop) {
        if (prop === "batch") {
          return async (statements: D1PreparedStatement[]) => {
            const results = await target.batch(statements);
            for (const r of results) r.meta = { ...r.meta, size_after: bytes };
            return results;
          };
        }
        const value = Reflect.get(target, prop, target);
        return typeof value === "function" ? value.bind(target) : value;
      },
    });
  const clientAt = (bytes: number) => client(makeApp(), testEnv({ DB: withSize(bytes) }));

  it("defers every new event (accepted nowhere, rejected nowhere, stored nowhere) while the database is over 400 MB", async () => {
    const c = clientAt(MAX_DB_BYTES_FOR_EVENTS + 1);
    expect(MAX_DB_BYTES_FOR_EVENTS).toBe(400 * 1024 * 1024);
    const a = await c.signIn();
    const e = [sessionEvent({ localDay: "2026-10-12" }), prefsEvent(), baselineEvent()];
    const res = await c.syncOk(a.bearer, { push: e });
    expect(res.accepted).toEqual([]);
    expect(res.rejected).toEqual([]);
    expect(await countRows("events", a.user.id)).toBe(0);
    expect(await stats(a.user.id)).toBeNull();
  });

  it("still serves everything else: pulls, duplicates, stats and the other tables", async () => {
    const ok = clientAt(1024);
    const a = await ok.signIn();
    const stored = sessionEvent({ localDay: "2026-10-12", xp: 7 });
    await ok.syncOk(a.bearer, { deviceId: "phone", push: [stored] });

    const full = clientAt(MAX_DB_BYTES_FOR_EVENTS + 1);
    const fresh = sessionEvent({ localDay: "2026-10-13" });
    const res = await full.syncOk(a.bearer, { deviceId: "web", push: [stored, fresh] });
    expect(res.accepted).toEqual([stored.id]); // the copy the server holds is accepted again
    expect(res.pull.map((p) => p.id)).toEqual([]); // the pushed one is excluded from the page
    expect(res.stats.totalXp).toBe(7);
    // Friends and profile writes are not affected: that is what the guard is for.
    expect((await full.send("PATCH", "/v1/me", { handle: "still_works" }, a.bearer)).status).toBe(200);
    expect((await full.send("POST", "/v1/invites", undefined, a.bearer)).status).toBe(200);
    const b = await full.signIn();
    expect(b.user.id).toBeTruthy();

    // Once the size is back under the line, the same event goes through (the device sent it again).
    const small = clientAt(MAX_DB_BYTES_FOR_EVENTS);
    expect((await small.syncOk(a.bearer, { deviceId: "web", push: [fresh] })).accepted).toEqual([fresh.id]);
  });

  it("reads the size from the batch of this very request, so the guard follows the database in both directions", async () => {
    const a = await clientAt(1).signIn();
    const e = sessionEvent({ localDay: "2026-10-12" });
    expect((await clientAt(500 * 1024 * 1024).syncOk(a.bearer, { push: [e] })).accepted).toEqual([]);
    expect((await clientAt(100 * 1024 * 1024).syncOk(a.bearer, { push: [e] })).accepted).toEqual([e.id]);
  });
});
