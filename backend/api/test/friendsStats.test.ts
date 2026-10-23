import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { client, clock, makeApp, meterD1, sessionEvent, T0, testEnv } from "./helpers";
import { follow, getFollowing, person } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0; // Wednesday 2026-10-14, 09:00 UTC; the Israeli week began on Sunday 2026-10-11
});

const stats = (userId: string) =>
  env.DB.prepare("SELECT week_start, week_days_mask, completed_lessons, last_active_day FROM user_stats WHERE user_id = ?").bind(userId).first<{
    week_start: string;
    week_days_mask: number;
    completed_lessons: number;
    last_active_day: string | null;
  }>();
const bits = (...days: number[]) => days.reduce((m, d) => m | (1 << d), 0); // 0 = Sunday

describe("week_days_mask", () => {
  it("marks the days of the current week that have a session", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-11" }), sessionEvent({ localDay: "2026-10-13" })] });
    expect(await stats(a.user.id)).toMatchObject({ week_start: "2026-10-11", week_days_mask: bits(0, 2) });

    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-14" })] });
    expect((await stats(a.user.id))?.week_days_mask).toBe(bits(0, 2, 3));
  });

  it("does not depend on the order the sessions arrive in, and several sessions a day set one bit", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-14" })] });
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-12" }), sessionEvent({ localDay: "2026-10-12" }), sessionEvent({ localDay: "2026-10-14" })] }); // a late Monday
    expect(await stats(a.user.id)).toMatchObject({ week_start: "2026-10-11", week_days_mask: bits(1, 3) });
  });

  it("is not changed by a push that carries no session", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-12" })] });
    await c.syncOk(a.bearer, { clientStats: { learnedItems: 3, strengthenedWeek: 1, currentStepId: "lesson:u01.l1" } });
    expect((await stats(a.user.id))?.week_days_mask).toBe(bits(1));
  });

  it("starts over when a session opens a new week, and ignores sessions from earlier weeks", async () => {
    const c = client();
    // Saturday evening in Jerusalem terms (still 2026-10-17 in UTC), so a session of Sunday the 18th is at most a day ahead.
    clock.ms = Date.parse("2026-10-17T20:00:00.000Z");
    const first = await c.signIn();
    await c.syncOk(first.bearer, { push: [sessionEvent({ localDay: "2026-10-15" }), sessionEvent({ localDay: "2026-10-17" })] });
    expect(await stats(first.user.id)).toMatchObject({ week_start: "2026-10-11", week_days_mask: bits(4, 6), last_active_day: "2026-10-17" });

    // Sunday opens the next week: only Sunday is set, last week's Thursday and Saturday are gone.
    await c.syncOk(first.bearer, { push: [sessionEvent({ localDay: "2026-10-18" })] });
    expect(await stats(first.user.id)).toMatchObject({ week_start: "2026-10-18", week_days_mask: bits(0), last_active_day: "2026-10-18" });

    // A device that was offline delivers a Friday of the old week now: it must not touch the new week.
    await c.syncOk(first.bearer, { push: [sessionEvent({ localDay: "2026-10-16" })] });
    expect(await stats(first.user.id)).toMatchObject({ week_start: "2026-10-18", week_days_mask: bits(0) });

    // Later in the new week (a new sign-in, because the first token is an hour old).
    clock.ms = Date.parse("2026-10-20T09:00:00.000Z");
    const later = await c.signInAgain(first);
    await c.syncOk(later.bearer, { push: [sessionEvent({ localDay: "2026-10-20" })] });
    expect(await stats(first.user.id)).toMatchObject({ week_start: "2026-10-18", week_days_mask: bits(0, 2) });
  });

  it("keeps the old week's mask with the old week's start while the learner is away, so a reader can tell it is stale", async () => {
    const c = client();
    const a = await person(c, { handle: null }); // open to followers: a new account is private, and the test is not about approval
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-12" })] });
    clock.ms = Date.parse("2026-10-21T09:00:00.000Z"); // the next Wednesday, no session since
    const b = await person(c);
    await follow(c, b, a.user.id);
    const row = (await getFollowing(c, b)).following[0]!;
    expect(row).toMatchObject({ weekStart: "2026-10-11", weekDaysMask: bits(1), lastActiveDay: "2026-10-12" });
  });

  it("reaches a follower's list", async () => {
    const c = client();
    const a = await person(c, { name: "Active" });
    const viewer = await person(c);
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-11" }), sessionEvent({ localDay: "2026-10-14", xp: 40 })] });
    await follow(c, viewer, a.id);
    const row = (await getFollowing(c, viewer)).following[0]!;
    expect(row).toMatchObject({ displayName: "Active", weekStart: "2026-10-11", weekDaysMask: bits(0, 3), lastActiveDay: "2026-10-14", streakCurrent: 1 });
    expect(JSON.stringify(row)).not.toMatch(/xp/i);
  });
});

describe("activity_mask and the summary's activity30 (the 7- and 30-day chart)", () => {
  const summary = async (c: ReturnType<typeof client>, viewer: { bearer: string }, id: string) =>
    (await c.send("GET", `/v1/users/${id}/summary`, undefined, viewer.bearer)).json<any>();
  const mask = async (userId: string) =>
    (await env.DB.prepare("SELECT activity_mask AS m FROM user_stats WHERE user_id = ?").bind(userId).first<{ m: number }>())?.m;

  it("is the days of the 30 that end on the last active day, anchored there, whatever order the sessions arrive in", async () => {
    const c = client();
    const a = await person(c, { name: "Active" });
    const viewer = await person(c);
    await follow(c, viewer, a.id);
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-14" }), sessionEvent({ localDay: "2026-10-14" }), sessionEvent({ localDay: "2026-10-12" })] });
    expect(await mask(a.id)).toBe(0b101);
    expect((await summary(c, viewer, a.id)).activity30).toEqual(["2026-10-12", "2026-10-14"]);

    // An older day arrives late (an offline device): it sets its own bit.
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-13" })] });
    expect((await summary(c, viewer, a.id)).activity30).toEqual(["2026-10-12", "2026-10-13", "2026-10-14"]);
    expect(await mask(a.id)).toBe(1 | (1 << 1) | (1 << 2));
  });

  it("covers 30 days: a day 29 days back is in, a day 30 days back is out", async () => {
    const c = client();
    const a = await person(c, { name: "Active" });
    const viewer = await person(c);
    await follow(c, viewer, a.id);
    // Both days are received inside the friend grace window (the clock is on 2026-09-16), then the learner plays on the 14th of October.
    clock.ms = Date.parse("2026-09-16T09:00:00.000Z");
    const early = await c.signInAgain(a);
    await c.syncOk(early.bearer, { push: [sessionEvent({ localDay: "2026-09-15" }), sessionEvent({ localDay: "2026-09-14" })] });
    clock.ms = T0;
    const now = await c.signInAgain(a);
    await c.syncOk(now.bearer, { push: [sessionEvent({ localDay: "2026-10-14" })] });
    expect((await summary(c, await c.signInAgain(viewer), a.id)).activity30).toEqual(["2026-09-15", "2026-10-14"]);
    expect(await mask(a.id)).toBe(1 | (1 << 29));
  });

  it("moves with the newest day: the window slides forward and drops what falls out of it", async () => {
    const c = client();
    const a = await person(c);
    const viewer = await person(c);
    await follow(c, viewer, a.id);
    clock.ms = Date.parse("2026-09-21T09:00:00.000Z");
    const early = await c.signInAgain(a);
    await c.syncOk(early.bearer, { push: [sessionEvent({ localDay: "2026-09-20" })] });
    clock.ms = T0;
    const mid = await c.signInAgain(a);
    await c.syncOk(mid.bearer, { push: [sessionEvent({ localDay: "2026-10-13" })] });
    expect((await summary(c, await c.signInAgain(viewer), a.id)).activity30).toEqual(["2026-09-20", "2026-10-13"]);
    clock.ms = Date.parse("2026-10-25T09:00:00.000Z");
    const later = await c.signInAgain(a);
    await c.syncOk(later.bearer, { push: [sessionEvent({ localDay: "2026-10-25" })] });
    // 2026-09-20 is 35 days before the 25th of October: out. The 13th is 12 days back: in.
    const body = await summary(c, await c.signInAgain(viewer), a.id); // the viewer's first token has expired by now
    expect(body.activity30).toEqual(["2026-10-13", "2026-10-25"]);
    expect(body.lastActiveDay).toBe("2026-10-25");
  });

  it("is not changed by a push without a session, and is empty for a learner without one", async () => {
    const c = client();
    const a = await person(c);
    const viewer = await person(c);
    await follow(c, viewer, a.id);
    expect((await summary(c, viewer, a.id)).activity30).toEqual([]); // no stats row at all
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-12" })] });
    await c.syncOk(a.bearer, { clientStats: { learnedItems: 3, strengthenedWeek: 1, currentStepId: "lesson:u01.l1" } });
    expect(await mask(a.id)).toBe(1);
    expect((await summary(c, viewer, a.id)).activity30).toEqual(["2026-10-12"]);
  });

  it("is shown to the person and to an active follower only, never in a list or a locked summary", async () => {
    const c = client();
    const owner = await person(c, { name: "Owner", visibility: "private" });
    const follower = await person(c);
    const stranger = await person(c);
    await c.syncOk(owner.bearer, { push: [sessionEvent({ localDay: "2026-10-13" })] });
    expect((await summary(c, owner, owner.id)).activity30).toEqual(["2026-10-13"]);

    await follow(c, follower, owner.id); // a request: still locked
    const pending = await c.send("GET", `/v1/users/${owner.id}/summary`, undefined, follower.bearer);
    expect(pending.json<any>()).toMatchObject({ locked: true });
    expect(pending.text).not.toContain("activity30");
    await c.send("POST", `/v1/followers/${follower.id}/approve`, undefined, owner.bearer);
    expect((await summary(c, follower, owner.id)).activity30).toEqual(["2026-10-13"]);

    const locked = await c.send("GET", `/v1/users/${owner.id}/summary`, undefined, stranger.bearer);
    expect(locked.json<any>().locked).toBe(true);
    expect(locked.text).not.toContain("activity30");
    expect(JSON.stringify(await getFollowing(c, follower))).not.toContain("activity30");
    // Days only: the chart carries no XP per day.
    expect((await summary(c, follower, owner.id)).activity30.every((d: unknown) => typeof d === "string")).toBe(true);
  });

  it("costs nothing extra: a push of one session is still 6 rows written", async () => {
    const meter = meterD1(env.DB);
    const c = client(makeApp(), testEnv({ DB: meter.binding }));
    const a = await c.signIn();
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-13" })] });
    meter.reset();
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-14" })] });
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(6);
    expect(meter.total.calls).toBeLessThanOrEqual(6);
  });
});

describe("clientStats.completedLessons", () => {
  const cs = (over: Record<string, unknown> = {}) => ({ learnedItems: 5, strengthenedWeek: 2, currentStepId: "lesson:u01.l2", ...over });

  it("is stored when sent, and a friend sees it", async () => {
    const c = client();
    const a = await person(c);
    const viewer = await person(c);
    await c.syncOk(a.bearer, { clientStats: cs({ completedLessons: 12 }) });
    expect((await stats(a.id))?.completed_lessons).toBe(12);
    await follow(c, viewer, a.id);
    expect((await getFollowing(c, viewer)).following[0]).toMatchObject({ completedLessons: 12, currentStepId: "lesson:u01.l2", strengthenedWeek: 2 });
  });

  it("is updated by a sync that pushes nothing else", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { clientStats: cs({ completedLessons: 12 }) });
    await c.syncOk(a.bearer, { clientStats: cs({ completedLessons: 15 }) }); // only this changed
    expect((await stats(a.user.id))?.completed_lessons).toBe(15);
  });

  it("is kept when an older client leaves it out, and when no clientStats come at all", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { clientStats: cs({ completedLessons: 12 }) });
    await c.syncOk(a.bearer, { clientStats: cs({ learnedItems: 9 }), push: [sessionEvent({ localDay: "2026-10-14" })] });
    expect((await stats(a.user.id))?.completed_lessons).toBe(12);
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-13" })] });
    expect((await stats(a.user.id))?.completed_lessons).toBe(12);
  });

  it("starts at 0 for a learner whose client never sends it", async () => {
    const c = client();
    const a = await c.signIn();
    await c.syncOk(a.bearer, { clientStats: cs() });
    expect((await stats(a.user.id))?.completed_lessons).toBe(0);
  });

  it("is range-checked: the whole request is refused and nothing is stored", async () => {
    const c = client();
    const a = await c.signIn();
    for (const completedLessons of [-1, 1.5, 10_001, "12", null]) {
      const res = await c.sync(a.bearer, { clientStats: cs({ completedLessons }) } as never, 400);
      expect(res.status).toBe(400);
    }
    expect(await stats(a.user.id)).toBeNull();
  });
});

describe("recent_days and the summary's recentDays (the friend day chart, ADR 0010)", () => {
  const stored = async (userId: string) =>
    (await env.DB.prepare("SELECT recent_days AS r FROM user_stats WHERE user_id = ?").bind(userId).first<{ r: string | null }>())?.r ?? null;
  const summary = async (c: ReturnType<typeof client>, viewer: { bearer: string }, id: string) =>
    (await c.send("GET", `/v1/users/${id}/summary`, undefined, viewer.bearer)).json<any>();

  it("holds the days, XP and session counts of the 7 days that end on the last active day, oldest first", async () => {
    const c = client();
    const a = await person(c);
    expect(await stored(a.id)).toBeNull(); // not computed yet
    // The two oldest days are received inside the friend grace window (clock on 2026-10-10), the rest on the 14th.
    clock.ms = Date.parse("2026-10-10T09:00:00.000Z");
    const early = await c.signInAgain(a);
    await c.syncOk(early.bearer, { push: [sessionEvent({ localDay: "2026-10-08", xp: 9 }), sessionEvent({ localDay: "2026-10-07", xp: 1 })] });
    clock.ms = T0;
    const now = await c.signInAgain(a);
    await c.syncOk(now.bearer, {
      push: [
        sessionEvent({ localDay: "2026-10-14", xp: 20 }),
        sessionEvent({ localDay: "2026-10-14", xp: 15 }),
        sessionEvent({ localDay: "2026-10-14", xp: 5, sessionKind: "review" }),
        sessionEvent({ localDay: "2026-10-12", xp: 40 }),
      ],
    });
    // 2026-10-08 is 6 days back: in. 2026-10-07 is 7 days back: out.
    expect(JSON.parse((await stored(a.id))!)).toEqual([
      { d: "2026-10-08", xp: 9, n: 1 },
      { d: "2026-10-12", xp: 40, n: 1 },
      { d: "2026-10-14", xp: 40, n: 3 },
    ]);
  });

  it("is stored as compact JSON of d, xp and n", async () => {
    const c = client();
    const a = await person(c);
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-14", xp: 35 })] });
    expect(await stored(a.id)).toBe('[{"d":"2026-10-14","xp":35,"n":1}]');
  });

  it("updates the entry of an older day that arrives late, and leaves absent days absent", async () => {
    const c = client();
    const a = await person(c);
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-14", xp: 10 }), sessionEvent({ localDay: "2026-10-12", xp: 7 })] });
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-12", xp: 3 }), sessionEvent({ localDay: "2026-10-11", xp: 4 })] });
    expect(JSON.parse((await stored(a.id))!)).toEqual([
      { d: "2026-10-11", xp: 4, n: 1 },
      { d: "2026-10-12", xp: 10, n: 2 },
      { d: "2026-10-14", xp: 10, n: 1 },
    ]);
  });

  it("moves with the newest day, and is not changed by a push without a session", async () => {
    const c = client();
    const a = await person(c);
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-12", xp: 7 })] });
    await c.syncOk(a.bearer, { clientStats: { learnedItems: 3, strengthenedWeek: 1, currentStepId: "lesson:u01.l1" } });
    expect(JSON.parse((await stored(a.id))!)).toEqual([{ d: "2026-10-12", xp: 7, n: 1 }]);
    clock.ms = Date.parse("2026-10-20T09:00:00.000Z");
    const later = await c.signInAgain(a);
    await c.syncOk(later.bearer, { push: [sessionEvent({ localDay: "2026-10-20", xp: 2 })] });
    expect(JSON.parse((await stored(a.id))!)).toEqual([{ d: "2026-10-20", xp: 2, n: 1 }]); // the 12th is 8 days back: out
  });

  it("reaches the summary of a follower as recentDays, and never a list", async () => {
    const c = client();
    const a = await person(c, { name: "Active" });
    const viewer = await person(c);
    await follow(c, viewer, a.id);
    await c.syncOk(a.bearer, { push: [sessionEvent({ localDay: "2026-10-13", xp: 12 }), sessionEvent({ localDay: "2026-10-14", xp: 35 }), sessionEvent({ localDay: "2026-10-14", xp: 1 })] });
    expect((await summary(c, viewer, a.id)).recentDays).toEqual([
      { d: "2026-10-13", xp: 12, n: 1 },
      { d: "2026-10-14", xp: 36, n: 2 },
    ]);
    expect(JSON.stringify(await getFollowing(c, viewer))).not.toContain("recentDays");
  });
});
