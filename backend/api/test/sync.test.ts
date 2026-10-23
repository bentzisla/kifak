import { mergePrefs } from "@app/core";
import { MAX_PULL_EVENTS, MAX_SESSIONS_PER_DAY, MAX_XP_PER_SESSION, SyncResponse, type PrefsEvent, type SessionEvent } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_EVENT_BYTES_PER_USER, MAX_EVENTS_PER_USER } from "../src/sync/limits";
import { client, clock, countRows, DAY_MS, isoOf, makeApp, meterD1, sessionEvent, T0, testEnv, uuidv7 } from "./helpers";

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

const storedStats = (userId: string) => env.DB.prepare("SELECT * FROM user_stats WHERE user_id = ?").bind(userId).first<Record<string, any>>();
const storedEvent = (id: string) => env.DB.prepare("SELECT * FROM events WHERE id = ?").bind(id).first<Record<string, any>>();
const dayPlus = (from: string, n: number) => new Date(Date.parse(`${from}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);

/**
 * A new UTC day for the daily quota counters (300 new events, 100 prefs). The tests that use it are about paging and
 * echo and need a backlog no single real day could upload; the limits themselves are tested in syncLimits.test.ts.
 */
const newUtcDay = (userId: string) =>
  env.DB.prepare("UPDATE user_stats SET ins_day = NULL, ins_count = 0, ins_prefs = 0 WHERE user_id = ?").bind(userId).run();

describe("authentication and request shape", () => {
  it("requires a signed-in user", async () => {
    const c = client();
    const res = await c.send("POST", "/v1/sync", { deviceId: "d", schemaVersion: 1, cursor: null, push: [] });
    expect(res.status).toBe(401);
  });

  it("answers JSON that follows the protocol, uncached", async () => {
    const c = client();
    const a = await c.signIn();
    const res = await c.sync(a.bearer, {});
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(SyncResponse.parse(res.json())).toMatchObject({ accepted: [], rejected: [], pull: [], cursor: "0", hasMore: false });
  });

  it("rejects a malformed body, a bad cursor and a missing device id", async () => {
    const c = client();
    const a = await c.signIn();
    const ok = { deviceId: "d", schemaVersion: 1, cursor: null, push: [] };
    // The limit is 10 sync requests a minute per user, and this test sends 17: a minute passes between the groups.
    for (const body of [{}, { ...ok, deviceId: "" }, { ...ok, deviceId: undefined }, { ...ok, push: "x" }, { ...ok, schemaVersion: 0 }, { ...ok, schemaVersion: "1" }, { ...ok, cursor: 5 }, { ...ok, push: Array.from({ length: 201 }, () => 1) }]) {
      expect((await c.send("POST", "/v1/sync", body, a.bearer)).status, JSON.stringify(body).slice(0, 80)).toBe(400);
    }
    clock.ms += 61_000;
    for (const cursor of ["abc", "-1", "1e3", "1.5", " 1", "9".repeat(16), ""]) {
      expect((await c.send("POST", "/v1/sync", { ...ok, cursor }, a.bearer)).status, `cursor ${cursor}`).toBe(400);
    }
    expect((await c.call("/v1/sync", { method: "POST", bearer: a.bearer, body: "{nope" })).status).toBe(400);
    expect((await c.call("/v1/sync", { method: "POST", bearer: a.bearer, body: "null" })).status).toBe(400);
  });

  it("answers 409 upgrade_required for a schema version newer than the server's, even if the body shape changed", async () => {
    const c = client();
    const a = await c.signIn();
    for (const body of [{ deviceId: "d", schemaVersion: 2, cursor: null, push: [] }, { schemaVersion: 99, somethingNew: true }]) {
      const res = await c.send("POST", "/v1/sync", body, a.bearer);
      expect(res.status).toBe(409);
      expect(res.json<any>().error.code).toBe("upgrade_required");
    }
  });

  it("refuses a body over 1 MB with 413, by header and by counting the stream", async () => {
    const c = client();
    const a = await c.signIn();
    const stream = await c.call("/v1/sync", { method: "POST", bearer: a.bearer, body: "x".repeat(1024 * 1024 + 1) });
    expect(stream.status).toBe(413);
    expect(stream.json<any>().error.code).toBe("payload_too_large");
    const declared = await c.call("/v1/sync", { method: "POST", bearer: a.bearer, body: "{}", headers: { "content-length": String(5 * 1024 * 1024) } });
    expect(declared.status).toBe(413);
    // Nothing of a refused body was stored.
    expect(await countRows("events", a.user.id)).toBe(0);
  });

  it("accepts a push just under the limit", async () => {
    const c = client();
    const a = await c.signIn();
    // 200 sessions of ~2.5 KB (30 reviews each), 5 a day over 40 days: a realistic worst-case batch, well within 1 MB.
    const reviews = Array.from({ length: 30 }, (_, k) => ({ itemId: `w.item${k}`, grade: "good" as const, at: "2026-10-01T10:00:00.000Z" }));
    const events = Array.from({ length: 200 }, (_, i) => sessionEvent({ localDay: dayPlus("2026-08-01", i % 40), reviews }));
    const size = JSON.stringify({ deviceId: "d", schemaVersion: 1, cursor: null, push: events }).length;
    expect(size).toBeGreaterThan(400_000);
    expect(size).toBeLessThan(1024 * 1024);
    const res = await c.syncOk(a.bearer, { push: events });
    expect(res.rejected).toEqual([]);
    expect(res.accepted).toHaveLength(200);
  });
});

describe("push and pull", () => {
  it("converges two devices of one account", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    const e1 = sessionEvent({ localDay: "2026-10-13", xp: 10 });
    const e2 = sessionEvent({ localDay: "2026-10-14", xp: 20 });
    const p1 = prefsEvent();

    const r1 = await c.syncOk(phone.bearer, { deviceId: "phone", push: [e1, e2, p1] });
    expect(r1.accepted).toEqual([e1.id, e2.id, p1.id]);
    expect(r1.rejected).toEqual([]);
    expect(r1.pull).toEqual([]); // a device is not sent back what it just pushed

    const r2 = await c.syncOk(web.bearer, { deviceId: "web" });
    expect(r2.pull).toEqual([e1, e2, p1]); // exactly as sent, in arrival order
    expect(r2.hasMore).toBe(false);
    expect(Number(r2.cursor)).toBeGreaterThan(0);

    const e3 = sessionEvent({ localDay: "2026-10-14", xp: 5 });
    const r3 = await c.syncOk(web.bearer, { deviceId: "web", cursor: r2.cursor, push: [e3] });
    expect(r3.pull).toEqual([]);
    expect(r3.accepted).toEqual([e3.id]);

    // The phone gets only what the web wrote: its own e1, e2 and p1 are left out, however old its cursor is.
    const r4 = await c.syncOk(phone.bearer, { deviceId: "phone", cursor: r1.cursor });
    expect(r4.pull.map((e) => e.id)).toEqual([e3.id]);
    // The web does not get its own e3 back either, and its cursor still moves to the end of the log.
    const w2 = await c.syncOk(web.bearer, { deviceId: "web", cursor: r3.cursor });
    expect(w2.pull).toEqual([]);
    expect(w2.cursor).toBe(r4.cursor);
    // Both devices now hold the same four events, and the next sync from either has nothing new.
    expect((await c.syncOk(phone.bearer, { deviceId: "phone", cursor: r4.cursor })).pull).toEqual([]);
    expect((await c.syncOk(web.bearer, { deviceId: "web", cursor: w2.cursor })).pull).toEqual([]);
    expect(r4.stats.totalXp).toBe(35);
    expect(r3.stats).toEqual(r4.stats);
  });

  it("is idempotent: re-pushing accepts again, stores nothing twice and changes no stats", async () => {
    const c = client();
    const a = await c.signIn();
    const events = [sessionEvent({ localDay: "2026-10-13", xp: 10 }), sessionEvent({ localDay: "2026-10-14", xp: 20 })];
    const first = await c.syncOk(a.bearer, { push: events });
    const again = await c.syncOk(a.bearer, { push: events });
    expect(again.accepted).toEqual(first.accepted);
    expect(again.rejected).toEqual([]);
    expect(await countRows("events", a.user.id)).toBe(2);
    expect(again.stats).toEqual(first.stats);
    expect(first.stats.totalXp).toBe(30);
    expect((await storedStats(a.user.id))?.["event_count"]).toBe(2);
  });

  it("keeps the first copy of an event: re-sending an id with different content changes nothing", async () => {
    const c = client();
    const a = await c.signIn();
    const e = sessionEvent({ xp: 10 });
    await c.syncOk(a.bearer, { push: [e] });
    const res = await c.syncOk(a.bearer, { push: [{ ...e, xp: 50, accuracy: 0 }] });
    expect(res.accepted).toEqual([e.id]);
    expect(JSON.parse((await storedEvent(e.id))!["payload"])).toEqual(e);
    expect(res.stats.totalXp).toBe(10);
  });

  it("rejects invalid events one by one and accepts the valid ones of the same batch", async () => {
    const c = client();
    const a = await c.signIn();
    const good1 = sessionEvent({ localDay: "2026-10-13" });
    const good2 = prefsEvent();
    const tooMuchXp = sessionEvent({ xp: MAX_XP_PER_SESSION + 1 });
    const badEnum = { ...sessionEvent(), sessionKind: "party" };
    const res = await c.syncOk(a.bearer, { push: [good1, tooMuchXp, 42, null, { type: "session" }, "text", badEnum, good2] });
    expect(res.accepted).toEqual([good1.id, good2.id]);
    expect(res.rejected).toHaveLength(6);
    expect(res.rejected[0]).toEqual({ id: tooMuchXp.id, reason: "invalid_event: xp" }); // the schema's XP cap (50)
    expect(res.rejected[1]).toEqual({ id: "", reason: "invalid_event" }); // not even an object: no id to echo
    expect(res.rejected.find((r) => r.id === badEnum.id)?.reason).toBe("invalid_event: sessionKind");
    expect(res.rejected.every((r) => r.reason.startsWith("invalid_event"))).toBe(true);
    expect(await countRows("events", a.user.id)).toBe(2);
    expect(await storedEvent(tooMuchXp.id)).toBeNull();
    expect(res.stats.totalXp).toBe(10); // only the valid session counted
  });

  it("does not echo values from a rejected event, only the id and the name of the bad field", async () => {
    const c = client();
    const a = await c.signIn();
    const e = { ...sessionEvent(), accuracy: 7, stepId: "lesson:secret-value-here!" };
    const res = await c.syncOk(a.bearer, { push: [e] });
    expect(res.rejected).toEqual([{ id: e.id, reason: "invalid_event: stepId" }]);
    expect(JSON.stringify(res.rejected)).not.toContain("secret-value-here");
  });

  it("stores the validated event, not the raw request: unknown keys are stripped", async () => {
    const c = client();
    const a = await c.signIn();
    const web = await c.signInAgain(a);
    const e = { ...sessionEvent(), evil: "<script>alert(1)</script>", userId: "someone-else", __proto__poison: 1 };
    await c.syncOk(a.bearer, { push: [e] });
    expect((await storedEvent(e.id))!["payload"]).not.toContain("evil");
    const pulled = (await c.syncOk(web.bearer)).pull[0]!;
    expect(pulled).not.toHaveProperty("evil");
    expect(pulled).not.toHaveProperty("userId");
  });

  it("excludes the ids pushed in this request from the pull, and gives another device the rest later", async () => {
    const c = client();
    const a = await c.signIn();
    const e1 = sessionEvent({ localDay: "2026-10-13" });
    const e2 = sessionEvent({ localDay: "2026-10-14" });
    await c.syncOk(a.bearer, { deviceId: "phone", push: [e1] });
    // e1 was stored by the phone; the tablet re-pushes it (it has it) with e2 (new): neither comes back in this answer.
    const second = await c.syncOk(a.bearer, { deviceId: "tablet", cursor: "0", push: [e1, e2] });
    expect(second.pull).toEqual([]);
    expect(second.cursor).toBe(String((await storedEvent(e1.id))!["seq"])); // the end of the log as it was read: e2 did not exist yet
    // The tablet's own e2 is not echoed, and its cursor reaches it.
    const third = await c.syncOk(a.bearer, { deviceId: "tablet", cursor: second.cursor });
    expect(third.pull).toEqual([]);
    expect(third.cursor).toBe(String((await storedEvent(e2.id))!["seq"]));
    // The phone never had e2.
    const phone = await c.syncOk(a.bearer, { deviceId: "phone", cursor: "0" });
    expect(phone.pull.map((e) => e.id)).toEqual([e2.id]);
  });

  it("pages a long history by seq: 600 events come as 500 + 100", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    // 20 days x 30 sessions, pushed in three requests of 200 (the push limit).
    const events = Array.from({ length: 20 }, (_, i) => dayPlus("2026-09-25", i)).flatMap((localDay) =>
      Array.from({ length: 30 }, () => sessionEvent({ localDay, xp: 1 })),
    );
    expect(events).toHaveLength(600);
    for (let i = 0; i < 600; i += 200) {
      await newUtcDay(phone.user.id);
      const res = await c.syncOk(phone.bearer, { deviceId: "phone", push: events.slice(i, i + 200) });
      expect(res.accepted).toHaveLength(200);
      expect(res.rejected).toEqual([]);
    }

    const page1 = await c.syncOk(web.bearer, { deviceId: "web", cursor: null });
    expect(page1.pull).toHaveLength(MAX_PULL_EVENTS);
    expect(page1.hasMore).toBe(true);
    const page2 = await c.syncOk(web.bearer, { deviceId: "web", cursor: page1.cursor });
    expect(page2.pull).toHaveLength(100);
    expect(page2.hasMore).toBe(false);
    const all = [...page1.pull, ...page2.pull].map((e) => e.id);
    expect(all).toEqual(events.map((e) => e.id)); // every event once, in arrival order
    expect(Number(page2.cursor)).toBeGreaterThan(Number(page1.cursor));
    const page3 = await c.syncOk(web.bearer, { deviceId: "web", cursor: page2.cursor });
    expect(page3.pull).toEqual([]);
    expect(page3.cursor).toBe(page2.cursor);
    expect(page3.hasMore).toBe(false);
    // The 20 consecutive days end today; only the last 4 were received inside the friend grace window, so only they feed the stats.
    expect(page3.stats).toMatchObject({ totalXp: 120, streakCurrent: 4, streakLongest: 4, lastActiveDay: "2026-10-14" });
  });

  it("stores and pulls prefs events, and the last writer wins per field when a device merges them with core", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    const older = prefsEvent({ updatedAt: "2026-10-10T08:00:00.000Z", values: { dailyGoalMinutes: 10, addressGender: "f" } });
    const newer = prefsEvent({ updatedAt: "2026-10-12T08:00:00.000Z", values: { dailyGoalMinutes: 20 } });
    // Arrival order is the reverse of the edit order: the merge must not care.
    await c.syncOk(phone.bearer, { push: [newer, older] });
    const pulled = (await c.syncOk(web.bearer)).pull;
    const merged = mergePrefs(pulled, { addressGender: "m", includeSection0: false, dailyGoalMinutes: 15, translit: null, speechCheck: false });
    expect(merged).toMatchObject({ dailyGoalMinutes: 20, addressGender: "f" });
    // Prefs are derived from the log on read; the server keeps no second copy to drift.
    expect(await countRows("account_prefs", phone.user.id)).toBe(0);
  });
});

/** `n` distinct prefs events: cheap to push in bulk (no per-day session cap, no stats work). */
const manyPrefs = (n: number) => Array.from({ length: n }, () => prefsEvent());
/**
 * Uploads a backlog the way a device would over several days: at most 100 events a request (the prefs cap), each request
 * on a fresh UTC day for the quota counters and a minute after the one before (sync is limited to 10 requests a minute).
 */
async function pushBacklog(c: ReturnType<typeof client>, bearer: string, userId: string, deviceId: string, backlog: PrefsEvent[]) {
  for (let i = 0; i < backlog.length; i += 100) {
    await newUtcDay(userId);
    clock.ms += 61_000;
    const chunk = backlog.slice(i, i + 100);
    const res = await c.syncOk(bearer, { deviceId, push: chunk });
    expect(res.accepted).toHaveLength(chunk.length);
  }
}
const headSeq = async (userId: string) =>
  (await env.DB.prepare("SELECT MAX(seq) AS m FROM events WHERE user_id = ?").bind(userId).first<{ m: number }>())!.m;

describe("a device's own events are not echoed back", () => {
  it("stores the pushing device's id on each event and keeps the first one for a re-push", async () => {
    const c = client();
    const a = await c.signIn();
    const e = sessionEvent();
    await c.syncOk(a.bearer, { deviceId: "phone", push: [e] });
    expect((await storedEvent(e.id))!["device_id"]).toBe("phone");
    await c.syncOk(a.bearer, { deviceId: "tablet", push: [e] });
    expect((await storedEvent(e.id))!["device_id"]).toBe("phone"); // the first copy wins, device included
  });

  it("does not send a device its earlier batches while it flushes a backlog (no N^2 echo)", async () => {
    const c = client();
    const a = await c.signIn();
    const web = await c.signInAgain(a);
    const backlog = manyPrefs(300);
    let cursor: string | null = null;
    let pulled = 0;
    for (let i = 0; i < backlog.length; i += 50) {
      await newUtcDay(a.user.id);
      const res: SyncResponse = await c.syncOk(a.bearer, { deviceId: "phone", cursor, push: backlog.slice(i, i + 50) });
      expect(res.accepted).toHaveLength(50);
      pulled += res.pull.length;
      expect(res.hasMore).toBe(false);
      cursor = res.cursor;
    }
    expect(pulled).toBe(0); // before: 0 + 50 + 100 + ... = 750 echoes for six batches
    // One more round with nothing to push: its own last batch is skipped and the cursor reaches the end of the log.
    const last = await c.syncOk(a.bearer, { deviceId: "phone", cursor });
    expect(last.pull).toEqual([]);
    expect(last.cursor).toBe(String(await headSeq(a.user.id)));
    // Another device still receives all of it.
    const other = await c.syncOk(web.bearer, { deviceId: "web", cursor: null });
    expect(other.pull.map((e) => e.id)).toEqual(backlog.map((e) => e.id));
  });

  it("still sends another device of the same user what this device wrote, and this device what the other wrote", async () => {
    const c = client();
    const a = await c.signIn();
    const mine = prefsEvent();
    const theirs = prefsEvent();
    const first = await c.syncOk(a.bearer, { deviceId: "phone", cursor: "0", push: [mine] });
    await c.syncOk(a.bearer, { deviceId: "web", cursor: "0", push: [theirs] });
    expect((await c.syncOk(a.bearer, { deviceId: "web", cursor: "0" })).pull.map((e) => e.id)).toEqual([mine.id]);
    expect((await c.syncOk(a.bearer, { deviceId: "phone", cursor: first.cursor })).pull.map((e) => e.id)).toEqual([theirs.id]);
  });

  it("always sends events stored without a device id (rows from before the migration), even to the device that wrote them", async () => {
    const c = client();
    const a = await c.signIn();
    const old = prefsEvent();
    const fresh = prefsEvent();
    await c.syncOk(a.bearer, { deviceId: "phone", push: [old] });
    await env.DB.prepare("UPDATE events SET device_id = NULL WHERE id = ?").bind(old.id).run(); // as 0004 leaves existing rows
    await c.syncOk(a.bearer, { deviceId: "phone", cursor: "0", push: [fresh] });
    const res = await c.syncOk(a.bearer, { deviceId: "phone", cursor: "0" });
    expect(res.pull.map((e) => e.id)).toEqual([old.id]); // the legacy row, not the stored-with-device one
    expect(res.cursor).toBe(String(await headSeq(a.user.id)));
  });

  it("moves the cursor over a page that is only the device's own events, and stops", async () => {
    const c = client();
    const a = await c.signIn();
    // 600 own events: more than a page, so a filter applied after the page limit would return nothing and never advance.
    await pushBacklog(c, a.bearer, a.user.id, "phone", manyPrefs(600));
    const res = await c.syncOk(a.bearer, { deviceId: "phone", cursor: "0" });
    expect(res.pull).toEqual([]);
    expect(res.hasMore).toBe(false);
    expect(res.cursor).toBe(String(await headSeq(a.user.id)));
    expect(Number(res.cursor)).toBeGreaterThan(0);
    // Asking again from the new cursor has nothing to scan and keeps the cursor.
    const again = await c.syncOk(a.bearer, { deviceId: "phone", cursor: res.cursor });
    expect(again).toMatchObject({ pull: [], hasMore: false, cursor: res.cursor });
  });

  it("pages past a long run of own events to the other device's events, each exactly once", async () => {
    const c = client();
    const a = await c.signIn();
    await pushBacklog(c, a.bearer, a.user.id, "phone", manyPrefs(600)); // 600 own
    const theirs = manyPrefs(520);
    await pushBacklog(c, a.bearer, a.user.id, "web", theirs);
    const own = manyPrefs(30);
    await pushBacklog(c, a.bearer, a.user.id, "phone", own); // 30 more own events at the very end

    const page1 = await c.syncOk(a.bearer, { deviceId: "phone", cursor: "0" });
    expect(page1.pull).toHaveLength(MAX_PULL_EVENTS);
    expect(page1.hasMore).toBe(true);
    expect(page1.cursor).toBe(String((await storedEvent(page1.pull[MAX_PULL_EVENTS - 1]!.id))!["seq"]));
    const page2 = await c.syncOk(a.bearer, { deviceId: "phone", cursor: page1.cursor });
    expect(page2.pull).toHaveLength(20);
    expect(page2.hasMore).toBe(false);
    expect(page2.cursor).toBe(String(await headSeq(a.user.id))); // past the trailing own events too
    expect([...page1.pull, ...page2.pull].map((e) => e.id)).toEqual(theirs.map((e) => e.id));
    expect((await c.syncOk(a.bearer, { deviceId: "phone", cursor: page2.cursor })).pull).toEqual([]);
  });

  it("gives a device with no cursor (a fresh install, or a reset that kept the device id) everything, its own events included", async () => {
    const c = client();
    const a = await c.signIn();
    const mine = [prefsEvent(), prefsEvent()];
    await c.syncOk(a.bearer, { deviceId: "phone", push: mine });
    // The app clears its log and its cursor together, and keeps only the device id: it must be able to restore its history.
    const restored = await c.syncOk(a.bearer, { deviceId: "phone", cursor: null });
    expect(restored.pull.map((e) => e.id)).toEqual(mine.map((e) => e.id));
    expect(restored.cursor).toBe(String(await headSeq(a.user.id)));
    expect((await c.syncOk(a.bearer, { deviceId: "phone", cursor: restored.cursor })).pull).toEqual([]);
  });

  it("never moves the cursor back, whatever the log holds", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { deviceId: "phone", push: [prefsEvent()] });
    // At the head, the cursor stays; one ahead of the head is reset to 0 (see auditFixes.test.ts, B6).
    const head = String(await headSeq(a.user.id));
    const res = await c.syncOk(a.bearer, { deviceId: "phone", cursor: head });
    expect(res.pull).toEqual([]);
    expect(res.cursor).toBe(head);
  });
});

describe("isolation between accounts", () => {
  it("never returns another user's events, and ignores any user id in the body", async () => {
    const c = client();
    const alice = await c.signIn();
    const bob = await c.signIn();
    const secret = sessionEvent({ localDay: "2026-10-13" });
    await c.syncOk(alice.bearer, { push: [secret, sessionEvent({ localDay: "2026-10-14" })] });

    for (const cursor of [null, "0"]) {
      const res = await c.syncOk(bob.bearer, { cursor });
      expect(res.pull).toEqual([]);
      expect(res.stats.totalXp).toBe(0);
    }
    // A body that names Alice changes nothing about whose events these are.
    const bobEvent = sessionEvent({ localDay: "2026-10-14" });
    const raw = await c.send(
      "POST",
      "/v1/sync",
      { deviceId: "d", schemaVersion: 1, cursor: null, push: [bobEvent], userId: alice.user.id, user_id: alice.user.id },
      bob.bearer,
    );
    expect(raw.status).toBe(200);
    expect(SyncResponse.parse(raw.json()).accepted).toEqual([bobEvent.id]);
    expect((await storedEvent(bobEvent.id))!["user_id"]).toBe(bob.user.id);
    expect(await countRows("events", alice.user.id)).toBe(2);
    expect((await c.syncOk(alice.bearer, { cursor: null })).pull.map((e) => e.id)).not.toContain(bobEvent.id);
  });

  it("cannot claim an event id that belongs to another account", async () => {
    const c = client();
    const alice = await c.signIn();
    const mallory = await c.signIn();
    const e = sessionEvent({ xp: 10 });
    await c.syncOk(alice.bearer, { push: [e] });

    const res = await c.syncOk(mallory.bearer, { push: [{ ...e, xp: 1 }] });
    expect(res.accepted).toEqual([]);
    expect(res.rejected).toEqual([{ id: e.id, reason: "id_conflict" }]);
    expect(res.stats.totalXp).toBe(0);
    const row = (await storedEvent(e.id))!;
    expect(row["user_id"]).toBe(alice.user.id);
    expect(JSON.parse(row["payload"]).xp).toBe(10);
    expect(await countRows("events", mallory.user.id)).toBe(0);
  });

  it("keeps two users' stats apart", async () => {
    const c = client();
    const alice = await c.signIn();
    const bob = await c.signIn();
    await c.syncOk(alice.bearer, { push: [sessionEvent({ xp: 40 })] });
    const b = await c.syncOk(bob.bearer, { push: [sessionEvent({ xp: 7 })] });
    expect(b.stats.totalXp).toBe(7);
    expect((await storedStats(alice.user.id))?.["total_xp"]).toBe(40);
  });
});

describe("server checks", () => {
  it("caps sessions per local day, counting stored ones and earlier ones of the same batch", async () => {
    const c = client();
    const a = await c.signIn();
    const day = "2026-10-12";
    const first = Array.from({ length: MAX_SESSIONS_PER_DAY - 2 }, () => sessionEvent({ localDay: day, xp: 1 }));
    expect((await c.syncOk(a.bearer, { push: first })).accepted).toHaveLength(MAX_SESSIONS_PER_DAY - 2);

    // 2 slots left: of 5 new sessions the first 2 fit.
    const five = Array.from({ length: 5 }, () => sessionEvent({ localDay: day, xp: 1 }));
    const res = await c.syncOk(a.bearer, { push: five });
    expect(res.accepted).toEqual(five.slice(0, 2).map((e) => e.id));
    expect(res.rejected).toEqual(five.slice(2).map((e) => ({ id: e.id, reason: "too_many_sessions" })));
    expect(await countRows("events", a.user.id)).toBe(MAX_SESSIONS_PER_DAY);
    expect(res.stats.totalXp).toBe(MAX_SESSIONS_PER_DAY);

    // Re-sending stored sessions of a full day is not "too many": they are duplicates.
    const again = await c.syncOk(a.bearer, { push: [...first.slice(0, 10), ...five.slice(0, 2)] });
    expect(again.accepted).toHaveLength(12);
    expect(again.rejected).toEqual([]);
    // Another day is unaffected, and so are other accounts.
    const other = await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-13" })] });
    expect(other.rejected).toEqual([]);
    const bob = await c.signIn();
    expect((await c.syncOk(bob.bearer, { push: [sessionEvent({ localDay: day })] })).rejected).toEqual([]);
  });

  it("caps a single batch on a fresh day at the daily limit", async () => {
    const c = client();
    const a = await c.signIn();
    const batch = Array.from({ length: MAX_SESSIONS_PER_DAY + 5 }, () => sessionEvent({ localDay: "2026-10-11", xp: 1 }));
    const res = await c.syncOk(a.bearer, { push: batch });
    expect(res.accepted).toHaveLength(MAX_SESSIONS_PER_DAY);
    expect(res.rejected).toHaveLength(5);
    expect(res.rejected.every((r) => r.reason === "too_many_sessions")).toBe(true);
  });

  it("rejects events from the future, from before the product existed, and with an implausible local day", async () => {
    const c = client();
    const a = await c.signIn();
    const day = "2026-10-14";
    const future = sessionEvent({ createdAt: new Date(T0 + 2 * DAY_MS).toISOString(), localDay: "2026-10-16" });
    const nearFuture = sessionEvent({ createdAt: new Date(T0 + 23 * 3600_000).toISOString(), localDay: "2026-10-15" }); // clock skew is tolerated
    const ancient = sessionEvent({ createdAt: "1970-01-01T00:00:00.000Z", localDay: "1970-01-01" });
    const before2025 = sessionEvent({ createdAt: "2024-12-31T10:00:00.000Z", localDay: "2024-12-31" });
    const farLocalDay = sessionEvent({ createdAt: isoOf(day), localDay: "2026-10-20" }); // faking a streak
    const pastLocalDay = sessionEvent({ createdAt: isoOf(day), localDay: "2026-10-01" });
    const okDrift = sessionEvent({ createdAt: isoOf(day), localDay: "2026-10-13" }); // a time zone behind UTC
    const futurePrefs = prefsEvent({ updatedAt: new Date(T0 + 3 * DAY_MS).toISOString() });
    const res = await c.syncOk(a.bearer, { push: [future, nearFuture, ancient, before2025, farLocalDay, pastLocalDay, okDrift, futurePrefs] });
    expect(res.accepted).toEqual([nearFuture.id, okDrift.id]);
    expect(Object.fromEntries(res.rejected.map((r) => [r.id, r.reason]))).toEqual({
      [future.id]: "created_in_future",
      [ancient.id]: "created_too_old",
      [before2025.id]: "created_too_old",
      [farLocalDay.id]: "bad_local_day",
      [pastLocalDay.id]: "bad_local_day",
      [futurePrefs.id]: "updated_in_future",
    });
  });

  it("stops a user from storing more than the per-user quota", async () => {
    const c = client();
    const a = await c.signIn();
    await env.DB.prepare("INSERT INTO user_stats (user_id, event_count, updated_at) VALUES (?, ?, '2026-10-14T09:00:00.000Z')").bind(a.user.id, MAX_EVENTS_PER_USER).run();
    const e = sessionEvent();
    const res = await c.syncOk(a.bearer, { push: [e] });
    expect(res.accepted).toEqual([]);
    expect(res.rejected).toEqual([{ id: e.id, reason: "quota_exceeded" }]);
    expect(await countRows("events", a.user.id)).toBe(0);

    const b = await c.signIn();
    await env.DB.prepare("INSERT INTO user_stats (user_id, event_bytes, updated_at) VALUES (?, ?, '2026-10-14T09:00:00.000Z')").bind(b.user.id, MAX_EVENT_BYTES_PER_USER - 10).run();
    expect((await c.syncOk(b.bearer, { push: [sessionEvent()] })).rejected[0]?.reason).toBe("quota_exceeded");
  });

  it("still lets a user at the quota pull and re-push what they already have", async () => {
    const c = client();
    const a = await c.signIn();
    const e = sessionEvent();
    await c.syncOk(a.bearer, { push: [e] });
    await env.DB.prepare("UPDATE user_stats SET event_count = ? WHERE user_id = ?").bind(MAX_EVENTS_PER_USER, a.user.id).run();
    const res = await c.syncOk(a.bearer, { push: [e] });
    expect(res.accepted).toEqual([e.id]);
    expect(res.rejected).toEqual([]);
  });
});

describe("D1 cost (free tier: 100k rows written and 5M rows read a day)", () => {
  it("keeps a push, a no-op sync and a pull small, however long the history is", async () => {
    const meter = meterD1(env.DB);
    const c = client(makeApp(), testEnv({ DB: meter.binding }));
    const a = await c.signIn();
    // History: 3 sessions a day for 60 days.
    const history = Array.from({ length: 180 }, (_, i) => sessionEvent({ localDay: dayPlus("2026-08-01", Math.floor(i / 3)), xp: 1 }));
    await c.syncOk(a.bearer, { push: history });
    meter.reset();
    const caught = await c.syncOk(a.bearer, { cursor: null });
    expect(caught.pull).toHaveLength(180);
    // Measured 907 = 5 + 5n: 2 per event for the index and table reads, and 3 more for the running byte total that cuts
    // the page by bytes inside SQL (B13), which D1 bills as reads of its temporary b-tree. That buys never reading more
    // than the 2 MB budget plus one event into the Worker; a page is 500 events at most, so about 2,500 reads.
    expect(meter.total.rowsRead).toBeLessThanOrEqual(5 + 5 * 180 + 2);
    expect(meter.total.calls).toBeLessThanOrEqual(2);

    // One more finished session: its event row and the stats row. 5 rows for the event (table, id, (user, seq) and
    // (user, day, xp) indexes, plus SQLite's AUTOINCREMENT counter) + 1 for user_stats.
    meter.reset();
    const pushed = await c.syncOk(a.bearer, { cursor: caught.cursor, push: [sessionEvent({ localDay: "2026-10-14" })] });
    expect(pushed.accepted).toHaveLength(1);
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(6);
    expect(meter.total.rowsRead).toBeLessThan(250); // ~2 per active day for the streak, plus the newest week
    expect(meter.total.calls).toBeLessThanOrEqual(6);

    // Nothing to send, nothing new (its own last event is skipped, not sent back): reads only.
    meter.reset();
    const quiet = await c.syncOk(a.bearer, { cursor: pushed.cursor });
    expect(quiet.pull).toHaveLength(0);
    expect(quiet.cursor).toBe(String((await env.DB.prepare("SELECT MAX(seq) AS m FROM events WHERE user_id = ?").bind(a.user.id).first<{ m: number }>())!.m));
    expect(meter.total.rowsWritten).toBe(0);
    expect(meter.total.rowsRead).toBeLessThan(15); // measured 6: the gate, the stats row, one index row each for the page and the newest seq
    expect(meter.total.calls).toBeLessThanOrEqual(2);
    meter.reset();
    await c.syncOk(a.bearer, { cursor: quiet.cursor });
    expect(meter.total.rowsRead).toBeLessThan(10); // measured 6
    expect(meter.total.rowsWritten).toBe(0);
  });

  it("reads about one row per event the device skips, once, and nothing for events it has moved past", async () => {
    const meter = meterD1(env.DB);
    const c = client(makeApp(), testEnv({ DB: meter.binding }));
    const a = await c.signIn();
    meter.reset();
    const first = await c.syncOk(a.bearer, { deviceId: "phone", cursor: "0", push: manyPrefs(50) });
    const baseline = { ...meter.total };
    // The next round skips the 50 events it pushed before: each is scanned once on the (user, seq) index (the filter
    // is a residual test on that scan, no new index) and never sent. Measured: 53 rows more than the first round.
    meter.reset();
    const second = await c.syncOk(a.bearer, { deviceId: "phone", cursor: first.cursor, push: manyPrefs(50) });
    expect(second.pull).toEqual([]);
    expect(meter.total.rowsRead - baseline.rowsRead).toBeLessThanOrEqual(50 * 2);
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(baseline.rowsWritten); // device_id adds no rows to write
    expect(meter.total.calls).toBe(baseline.calls);
    // The cursor then sits past them: the next rounds scan only what is new.
    const third = await c.syncOk(a.bearer, { deviceId: "phone", cursor: second.cursor });
    expect(third.pull).toEqual([]);
    meter.reset();
    const fourth = await c.syncOk(a.bearer, { deviceId: "phone", cursor: third.cursor });
    expect(fourth.cursor).toBe(third.cursor);
    expect(meter.total.rowsRead).toBeLessThan(10);
  });

  it("stays inside D1's limits for a full 200-event push: at most 100 bound values per statement, few round trips", async () => {
    const meter = meterD1(env.DB);
    const c = client(makeApp(), testEnv({ DB: meter.binding }));
    const a = await c.signIn();
    const events = Array.from({ length: 200 }, (_, i) => sessionEvent({ localDay: dayPlus("2026-08-01", i % 20), xp: 1 }));
    meter.reset();
    const res = await c.syncOk(a.bearer, { push: events });
    expect(res.accepted).toHaveLength(200);
    expect(meter.total.maxParams).toBeLessThanOrEqual(100);
    expect(meter.total.calls).toBeLessThanOrEqual(6); // the gate, read batch, insert batch (17 statements), 2 stats reads, upsert
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(200 * 5 + 1);
  });

  it("writes only what changed: a prefs event is one event row, no stats work", async () => {
    const meter = meterD1(env.DB);
    const c = client(makeApp(), testEnv({ DB: meter.binding }));
    const a = await c.signIn();
    await c.syncOk(a.bearer, { push: [sessionEvent()] });
    meter.reset();
    await c.syncOk(a.bearer, { push: [prefsEvent()] });
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(6); // event (5) + the counters in user_stats (1)
    expect(meter.total.calls).toBeLessThanOrEqual(4); // gate, read batch, insert batch, stats upsert (no activity query)
  });
});

describe("stats", () => {
  it("gives a new learner zeroes and the Sunday of the current Israeli week", async () => {
    const c = client();
    const a = await c.signIn();
    const res = await c.syncOk(a.bearer);
    expect(res.stats).toEqual({
      totalXp: 0,
      weekXp: 0,
      weekStart: "2026-10-11", // T0 is Wednesday 2026-10-14
      streakCurrent: 0,
      streakLongest: 0,
      lastActiveDay: null,
      currentStepId: null,
      learnedItems: 0,
      strengthenedWeek: 0,
      updatedAt: new Date(T0).toISOString(),
    });
    expect(await storedStats(a.user.id)).toBeNull(); // a read-only sync writes nothing
  });

  it("tracks total, week and streak across a week boundary, and when days arrive out of order", async () => {
    const c = client();
    clock.ms = Date.parse("2026-10-12T09:00:00.000Z"); // Monday
    const a = await c.signIn();
    const d = (localDay: string, xp: number) => sessionEvent({ localDay, xp });

    // Fri 9, Sat 10 | Sun 11, Mon 12: one streak over the Saturday/Sunday boundary.
    const r1 = await c.syncOk(a.bearer, { push: [d("2026-10-09", 10), d("2026-10-10", 20), d("2026-10-11", 30), d("2026-10-12", 40)] });
    expect(r1.stats).toMatchObject({ totalXp: 100, weekXp: 70, weekStart: "2026-10-11", streakCurrent: 4, streakLongest: 4, lastActiveDay: "2026-10-12" });

    // Wed 14: Tuesday was skipped, so the run restarts, but the record stays.
    clock.ms = T0;
    const second = await c.signInAgain(a);
    const r2 = await c.syncOk(second.bearer, { push: [d("2026-10-14", 5)] });
    expect(r2.stats).toMatchObject({ totalXp: 105, weekXp: 75, weekStart: "2026-10-11", streakCurrent: 1, streakLongest: 4, lastActiveDay: "2026-10-14" });

    // A second device back-fills Tuesday 13: the days join into one run of six.
    const r3 = await c.syncOk(second.bearer, { push: [d("2026-10-13", 7)] });
    expect(r3.stats).toMatchObject({ totalXp: 112, weekXp: 82, streakCurrent: 6, streakLongest: 6, lastActiveDay: "2026-10-14" });

    // A day older than the friend grace window (FRIEND_COUNT_GRACE_DAYS) arriving late is stored, but is not counted: it
    // adds nothing to the total and moves neither the week nor the last active day (see friendCounting.test.ts).
    const r4 = await c.syncOk(second.bearer, { push: [d("2026-09-30", 3)] });
    expect(r4.stats).toMatchObject({ totalXp: 112, weekXp: 82, weekStart: "2026-10-11", lastActiveDay: "2026-10-14", streakCurrent: 6 });

    const row = (await storedStats(a.user.id))!;
    expect(row).toMatchObject({ total_xp: 112, week_xp: 82, week_start: "2026-10-11", streak_current: 6, streak_longest: 6, last_active_day: "2026-10-14", event_count: 7 });
  });

  it("starts the week on Sunday: a Saturday is the end of the previous week", async () => {
    const c = client();
    clock.ms = Date.parse("2026-10-11T09:00:00.000Z"); // Sunday: Saturday's session is a day late
    const a = await c.signIn();
    const sat = await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-10", xp: 12 })] });
    expect(sat.stats).toMatchObject({ weekStart: "2026-10-04", weekXp: 12, lastActiveDay: "2026-10-10" });
    const sun = await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-11", xp: 8 })] });
    expect(sun.stats).toMatchObject({ weekStart: "2026-10-11", weekXp: 8, streakCurrent: 2, totalXp: 20 });
  });

  it("counts only sessions: prefs and rejected events add no XP", async () => {
    const c = client();
    const a = await c.signIn();
    const res = await c.syncOk(a.bearer, { push: [prefsEvent(), sessionEvent({ xp: 51 }), sessionEvent({ xp: 12 })] });
    expect(res.stats.totalXp).toBe(12);
    const prefsOnly = await c.signIn();
    const p = await c.syncOk(prefsOnly.bearer, { push: [prefsEvent()] });
    expect(p.stats).toMatchObject({ totalXp: 0, lastActiveDay: null, streakCurrent: 0 });
    expect((await storedStats(prefsOnly.user.id))?.["event_count"]).toBe(1);
  });

  it("adds up the XP of two devices syncing at the same moment", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    await Promise.all([
      c.syncOk(phone.bearer, { push: [sessionEvent({ xp: 10 }), sessionEvent({ xp: 11 })] }),
      c.syncOk(web.bearer, { push: [sessionEvent({ xp: 20 }), sessionEvent({ xp: 21 })] }),
    ]);
    expect((await storedStats(phone.user.id))?.["total_xp"]).toBe(62);
    expect((await storedStats(phone.user.id))?.["event_count"]).toBe(4);
  });

  it("stores the client's display-only numbers as given and keeps them when a later request omits them", async () => {
    const c = client();
    const a = await c.signIn();
    const first = await c.syncOk(a.bearer, { clientStats: { learnedItems: 14, strengthenedWeek: 6, currentStepId: "lesson:u01.l3" } });
    expect(first.stats).toMatchObject({ learnedItems: 14, strengthenedWeek: 6, currentStepId: "lesson:u01.l3" });
    expect(await storedStats(a.user.id)).toMatchObject({ learned_items: 14, strengthened_week: 6, current_step_id: "lesson:u01.l3" });

    const omitted = await c.syncOk(a.bearer, { push: [sessionEvent({ xp: 5 })] });
    expect(omitted.stats).toMatchObject({ learnedItems: 14, strengthenedWeek: 6, currentStepId: "lesson:u01.l3", totalXp: 5 });

    const changed = await c.syncOk(a.bearer, { clientStats: { learnedItems: 20, strengthenedWeek: 0, currentStepId: null } });
    expect(changed.stats).toMatchObject({ learnedItems: 20, strengthenedWeek: 0, currentStepId: null, totalXp: 5 });
  });

  it("does not write when nothing changed (a repeated clientStats and no new events)", async () => {
    const c = client();
    const a = await c.signIn();
    const cs = { learnedItems: 3, strengthenedWeek: 1, currentStepId: null };
    await c.syncOk(a.bearer, { clientStats: cs });
    clock.ms = T0 + 5 * 60_000;
    const again = await c.syncOk(a.bearer, { clientStats: cs });
    expect(again.stats.updatedAt).toBe(new Date(T0).toISOString()); // the row was not touched
  });

  it("refuses client stats that are out of range (the whole request is malformed)", async () => {
    const c = client();
    const a = await c.signIn();
    const res = await c.send("POST", "/v1/sync", { deviceId: "d", schemaVersion: 1, cursor: null, push: [], clientStats: { learnedItems: -1, strengthenedWeek: 0, currentStepId: null } }, a.bearer);
    expect(res.status).toBe(400);
  });

  it("returns the same stats a second device reads", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    const pushed = await c.syncOk(phone.bearer, { push: [sessionEvent({ xp: 25 })], clientStats: { learnedItems: 9, strengthenedWeek: 2, currentStepId: "checkpoint:u01" } });
    const read = await c.syncOk(web.bearer);
    expect(read.stats).toEqual(pushed.stats);
  });
});
