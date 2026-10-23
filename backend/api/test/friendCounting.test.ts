import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { FRIEND_COUNT_GRACE_DAYS } from "../src/sync/limits";
import { countsForFriends } from "../src/sync/counting";
import { follow, getFollowing, person } from "./friendsHelpers";
import { client, clock, sessionEvent, T0 } from "./helpers";

// Audit B7 / decision D6: a back-dated session is stored and synced to the learner's own devices, but it does not feed
// the numbers friends see (streak, XP total, week dots, the activity and day charts).

beforeEach(() => {
  clock.ms = T0; // Wednesday 2026-10-14, 09:00 UTC
});

const dayBack = (n: number) => new Date(T0 - n * 86_400_000).toISOString().slice(0, 10);

const row = (userId: string) =>
  env.DB.prepare("SELECT total_xp, week_xp, streak_current, streak_longest, last_active_day, week_days_mask, activity_mask, recent_days, event_count FROM user_stats WHERE user_id = ?")
    .bind(userId)
    .first<Record<string, number | string | null>>();

const eventRow = (id: string) =>
  env.DB.prepare("SELECT counted, received_at, local_day, xp FROM events WHERE id = ?").bind(id).first<{ counted: number; received_at: string | null; local_day: string; xp: number }>();

const summary = async (c: ReturnType<typeof client>, viewer: { bearer: string }, id: string) =>
  (await c.send("GET", `/v1/users/${id}/summary`, undefined, viewer.bearer)).json<any>();

describe("countsForFriends", () => {
  it("counts a session received up to FRIEND_COUNT_GRACE_DAYS after its local day, and one from the future", () => {
    expect(FRIEND_COUNT_GRACE_DAYS).toBe(3);
    expect(countsForFriends("2026-10-14", "2026-10-14")).toBe(true);
    expect(countsForFriends("2026-10-11", "2026-10-14")).toBe(true); // 3 days
    expect(countsForFriends("2026-10-10", "2026-10-14")).toBe(false); // 4 days
    expect(countsForFriends("2026-10-15", "2026-10-14")).toBe(true); // a time zone ahead of UTC
    expect(countsForFriends(null, "2026-10-14")).toBe(true); // not a session
  });
});

describe("friend numbers count only sessions received within the grace window of their day", () => {
  it("does not count a back-dated session: stored and accepted, but no streak, XP or chart day for friends", async () => {
    const c = client();
    const a = await person(c);
    const viewer = await person(c);
    await follow(c, viewer, a.id);

    const old = sessionEvent({ localDay: dayBack(9), xp: 30 });
    const res = await c.syncOk(a.bearer, { push: [old] });
    expect(res.accepted).toEqual([old.id]); // the learner's own device is told it is stored
    expect(res.rejected).toEqual([]);
    expect(await eventRow(old.id)).toMatchObject({ counted: 0, local_day: dayBack(9), xp: 30 });
    expect((await eventRow(old.id))!.received_at).toBe(new Date(T0).toISOString());

    expect(res.stats).toMatchObject({ totalXp: 0, weekXp: 0, streakCurrent: 0, streakLongest: 0, lastActiveDay: null });
    expect(await row(a.id)).toMatchObject({ total_xp: 0, streak_current: 0, last_active_day: null, week_days_mask: 0, activity_mask: 0, event_count: 1 });
    const friendRow = (await getFollowing(c, viewer)).following[0]!;
    expect(friendRow).toMatchObject({ streakCurrent: 0, lastActiveDay: null, weekDaysMask: 0 });
    const body = await summary(c, viewer, a.id);
    expect(body).toMatchObject({ streakCurrent: 0, streakLongest: 0, totalXp: 0, activity30: [] });
    expect(body.recentDays ?? []).toEqual([]);
  });

  it("counts a session synced one day late, and one exactly at the grace limit, but not one day past it", async () => {
    const c = client();
    const a = await person(c);
    const viewer = await person(c);
    await follow(c, viewer, a.id);

    const late = sessionEvent({ localDay: dayBack(1), xp: 20 });
    const edge = sessionEvent({ localDay: dayBack(FRIEND_COUNT_GRACE_DAYS), xp: 10 });
    const past = sessionEvent({ localDay: dayBack(FRIEND_COUNT_GRACE_DAYS + 1), xp: 5 });
    const res = await c.syncOk(a.bearer, { push: [late, edge, past] });
    expect(res.accepted).toHaveLength(3);
    expect((await eventRow(late.id))!.counted).toBe(1);
    expect((await eventRow(edge.id))!.counted).toBe(1);
    expect((await eventRow(past.id))!.counted).toBe(0);

    // The 13th and the 11th count; the 10th does not. The 12th is missing, so there are two runs of one.
    expect(res.stats).toMatchObject({ totalXp: 30, lastActiveDay: dayBack(1), streakCurrent: 1 });
    const body = await summary(c, viewer, a.id);
    expect(body).toMatchObject({ totalXp: 30, lastActiveDay: dayBack(1) });
    expect(body.activity30).toEqual([dayBack(FRIEND_COUNT_GRACE_DAYS), dayBack(1)]);
    expect(body.recentDays.map((d: { d: string }) => d.d)).toEqual([dayBack(FRIEND_COUNT_GRACE_DAYS), dayBack(1)]);
  });

  it("an offline phone that syncs three days of sessions at once keeps its streak", async () => {
    const c = client();
    const a = await person(c);
    const sessions = [dayBack(2), dayBack(1), dayBack(0)].map((localDay) => sessionEvent({ localDay, xp: 10 }));
    const res = await c.syncOk(a.bearer, { push: sessions });
    expect(res.stats).toMatchObject({ totalXp: 30, streakCurrent: 3, streakLongest: 3, lastActiveDay: dayBack(0) });
  });

  it("does not let a month of back-dated sessions build a streak or an XP total, whatever else is pushed", async () => {
    const c = client();
    const a = await person(c);
    const viewer = await person(c);
    await follow(c, viewer, a.id);
    // 30 consecutive days back from yesterday, 40 XP each (what a faker would push), plus one honest session today.
    const fake = Array.from({ length: 30 }, (_, i) => sessionEvent({ localDay: dayBack(10 + i), xp: 40 }));
    const res = await c.syncOk(a.bearer, { push: [...fake, sessionEvent({ localDay: dayBack(0), xp: 12 })] });
    expect(res.accepted).toHaveLength(31);
    expect(res.stats).toMatchObject({ totalXp: 12, weekXp: 12, streakCurrent: 1, streakLongest: 1, lastActiveDay: dayBack(0) });
    expect(await summary(c, viewer, a.id)).toMatchObject({ streakCurrent: 1, streakLongest: 1, totalXp: 12 });
    expect((await row(a.id))!["event_count"]).toBe(31); // everything is stored
  });

  it("decides once, at first receipt: re-pushing a stored session later changes nothing, and the log reconcile skips uncounted XP", async () => {
    const c = client();
    const a = await person(c);
    const fresh = sessionEvent({ localDay: dayBack(0), xp: 10 });
    const old = sessionEvent({ localDay: dayBack(8), xp: 25 });
    await c.syncOk(a.bearer, { push: [fresh, old] });
    expect(await row(a.id)).toMatchObject({ total_xp: 10 });

    // A day later the same two events are sent again (a retry): duplicates trigger the reconcile from the log.
    clock.ms = T0 + 86_400_000;
    const again = await c.signInAgain(a);
    const res = await c.syncOk(again.bearer, { push: [fresh, old] });
    expect(res.accepted).toHaveLength(2);
    expect((await eventRow(fresh.id))!.counted).toBe(1); // stays counted although it is now a day old
    expect((await eventRow(old.id))!.counted).toBe(0);
    expect(res.stats).toMatchObject({ totalXp: 10 });
    expect(await row(a.id)).toMatchObject({ total_xp: 10, event_count: 2 });
  });

  it("rows stored before the migration (counted defaults to 1, received_at NULL) still count", async () => {
    const c = client();
    const a = await person(c);
    const legacy = sessionEvent({ localDay: dayBack(1), xp: 20 });
    // Written without the two new columns, like a row stored before migration 0009.
    await env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, local_day, xp, payload) VALUES (?, ?, 'session', ?, ?, 20, ?)")
      .bind(legacy.id, a.id, legacy.createdAt, legacy.localDay, JSON.stringify(legacy))
      .run();
    expect(await eventRow(legacy.id)).toMatchObject({ counted: 1, received_at: null });
    const res = await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: dayBack(0), xp: 5 })] });
    expect(res.stats).toMatchObject({ streakCurrent: 2, lastActiveDay: dayBack(0), weekXp: 25 });
  });
});

describe("the learner's own sync is unchanged", () => {
  it("another device pulls every event, back-dated ones included, byte for byte", async () => {
    const c = client();
    const phone = await c.signIn();
    const tablet = await c.signInAgain(phone);
    const events = [sessionEvent({ localDay: dayBack(20), xp: 14 }), sessionEvent({ localDay: dayBack(5), xp: 9 }), sessionEvent({ localDay: dayBack(0), xp: 7 })];
    const pushed = await c.syncOk(phone.bearer, { deviceId: "phone", push: events });
    expect(pushed.accepted).toEqual(events.map((e) => e.id));
    expect(pushed.rejected).toEqual([]);

    const pulled = await c.syncOk(tablet.bearer, { deviceId: "tablet", cursor: null });
    expect(pulled.pull).toEqual(events); // same ids, same localDay, same xp, same order
    expect(pulled.hasMore).toBe(false);
    // The phone, with a cursor, is not sent its own events back, and nothing is dropped from the log.
    expect((await c.syncOk(phone.bearer, { deviceId: "phone", cursor: pushed.cursor })).pull).toEqual([]);
    const all = await c.syncOk(phone.bearer, { deviceId: "phone-reinstalled", cursor: null });
    expect(all.pull).toEqual(events);
  });
});
