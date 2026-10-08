import { ApiError, SearchResponse, UserSummary } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/lib/rateLimit";
import { client, clock, makeApp, T0, testEnv } from "./helpers";
import { block, countWhere, follow, followRow, getFollowing, person, seedFollows, seedUsers, setStats, unfollow, type Person } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0;
});

const UNKNOWN = "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b";
const summaryOf = (c: ReturnType<typeof client>, viewer: Person, target: string) => c.send("GET", `/v1/users/${target}/summary`, undefined, viewer.bearer);
const search = (c: ReturnType<typeof client>, viewer: Person, q: string) => c.send("GET", `/v1/users/search?handle=${encodeURIComponent(q)}`, undefined, viewer.bearer);

/** Numbers and strings that only appear in a person's stats, so a response that contains one has leaked them. */
const SECRETS = { xp: 9_876_543, lessons: 4_242_424, step: "lesson:u99.l9", streak: 7_654_321, longest: 8_765_432, strengthened: 6_161_616 };
const secretStats = { xp: SECRETS.xp, lessons: SECRETS.lessons, step: SECRETS.step, streak: SECRETS.streak, longest: SECRETS.longest, strengthened: SECRETS.strengthened, lastDay: "2026-10-14" };
const leaksNothing = (text: string) => {
  for (const secret of Object.values(SECRETS)) expect(text, String(secret)).not.toContain(String(secret));
};

describe("GET /v1/users/:id/summary", () => {
  it("gives the person themselves the full numbers, relation self", async () => {
    const c = client();
    const me = await person(c, { name: "Me" });
    await setStats(me.id, { ...secretStats, weekStart: "2026-10-11", mask: 5 });
    const res = await summaryOf(c, me, me.id);
    expect(res.status).toBe(200);
    expect(UserSummary.parse(res.json())).toEqual({
      id: me.id,
      displayName: "Me",
      handle: me.user.handle,
      avatarUrl: me.user.avatarUrl,
      streakCurrent: SECRETS.streak,
      lastActiveDay: "2026-10-14",
      weekDaysMask: 5,
      weekStart: "2026-10-11",
      strengthenedWeek: SECRETS.strengthened,
      currentStepId: SECRETS.step,
      completedLessons: SECRETS.lessons,
      relation: "self",
      locked: false,
      private: false,
      streakLongest: SECRETS.longest,
      totalXp: SECRETS.xp,
      activity30: [],
      mutual: false,
    });
    expect(res.text).not.toContain(me.email);
  });

  it("gives an active follower the full summary, including the XP caption", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c, { name: "Ben", visibility: "private" });
    await setStats(b.id, { ...secretStats });
    await follow(c, a, b.id);
    expect(UserSummary.parse((await summaryOf(c, a, b.id)).json())).toMatchObject({ locked: true, relation: "requested" }); // still only a request
    await c.send("POST", `/v1/followers/${a.id}/approve`, undefined, b.bearer);

    const res = await summaryOf(c, a, b.id);
    const body = UserSummary.parse(res.json());
    expect(body).toMatchObject({
      locked: false, relation: "following", private: true, displayName: "Ben", avatarUrl: b.user.avatarUrl,
      totalXp: SECRETS.xp, streakLongest: SECRETS.longest, streakCurrent: SECRETS.streak, completedLessons: SECRETS.lessons, currentStepId: SECRETS.step,
    });
    expect(res.text).not.toContain(b.email);
  });

  it("carries recentDays from the stored column; a NULL, malformed or invalid column leaves the field out, a locked summary never has it", async () => {
    const c = client();
    const owner = await person(c, { name: "Owner", visibility: "private" });
    const stranger = await person(c);
    await setStats(owner.id, { lastDay: "2026-10-14" });
    const setRecent = (json: string | null) => env.DB.prepare("UPDATE user_stats SET recent_days = ? WHERE user_id = ?").bind(json, owner.id).run();
    const own = async () => (await summaryOf(c, owner, owner.id)).json<any>();

    expect(await own()).not.toHaveProperty("recentDays"); // NULL: not computed yet
    await setRecent('[{"d":"2026-10-13","xp":20,"n":1},{"d":"2026-10-14","xp":35,"n":3}]');
    const body = await own();
    expect(UserSummary.parse(body)).toMatchObject({ locked: false, recentDays: [{ d: "2026-10-13", xp: 20, n: 1 }, { d: "2026-10-14", xp: 35, n: 3 }] });
    for (const bad of ["not json", '{"d":"2026-10-14"}', '[{"d":"x","xp":1,"n":1}]', '[{"d":"2026-10-14","xp":-1,"n":1}]', JSON.stringify(Array.from({ length: 8 }, (_, i) => ({ d: `2026-10-0${i + 1}`, xp: 1, n: 1 })))]) {
      await setRecent(bad);
      expect(await own(), bad).not.toHaveProperty("recentDays");
    }

    await setRecent('[{"d":"2026-10-14","xp":35,"n":3}]');
    const locked = await summaryOf(c, stranger, owner.id);
    expect(locked.json<any>()).toMatchObject({ locked: true });
    expect(locked.text).not.toContain("recentDays");
  });

  it("reads zeroes and this week's Sunday for a person who has not synced yet", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c, { name: "Fresh" });
    await follow(c, a, b.id);
    expect(UserSummary.parse((await summaryOf(c, a, b.id)).json())).toMatchObject({
      locked: false, relation: "following", streakCurrent: 0, streakLongest: 0, totalXp: 0, lastActiveDay: null, weekDaysMask: 0,
      weekStart: "2026-10-11", strengthenedWeek: 0, currentStepId: null, completedLessons: 0,
    });
    expect(UserSummary.parse((await summaryOf(c, a, a.id)).json())).toMatchObject({ locked: false, relation: "self", totalXp: 0 });
  });

  it("locks everyone else: name, handle, relation and privacy only, no stats and no avatar", async () => {
    const c = client();
    const viewer = await person(c);
    const open = await person(c, { name: "Open" });
    const closed = await person(c, { name: "Closed", visibility: "private" });
    const fan = await person(c, { name: "Fan" });
    for (const p of [open, closed, fan]) await setStats(p.id, { ...secretStats });
    await follow(c, fan, viewer.id); // Fan follows the viewer

    const openRes = await summaryOf(c, viewer, open.id);
    expect(openRes.json()).toEqual({ id: open.id, displayName: "Open", handle: open.user.handle, relation: "none", locked: true, private: false });
    const closedRes = await summaryOf(c, viewer, closed.id);
    expect(closedRes.json()).toEqual({ id: closed.id, displayName: "Closed", handle: closed.user.handle, relation: "none", locked: true, private: true });
    expect((await summaryOf(c, viewer, fan.id)).json<any>()).toMatchObject({ locked: true, relation: "follows_you" });
    await follow(c, viewer, closed.id);
    expect((await summaryOf(c, viewer, closed.id)).json<any>()).toMatchObject({ locked: true, relation: "requested" });
    for (const res of [openRes, closedRes, await summaryOf(c, viewer, fan.id), await summaryOf(c, viewer, closed.id)]) {
      expect(UserSummary.parse(res.json()).locked).toBe(true);
      leaksNothing(res.text);
      expect(res.text).not.toContain("avatarUrl");
    }
  });

  it("locks again after unfollowing, and a follower of someone else's friend gets nothing extra", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const third = await person(c);
    await setStats(b.id, { ...secretStats });
    await follow(c, a, b.id);
    expect((await summaryOf(c, a, b.id)).json<any>().locked).toBe(false);
    await follow(c, third, a.id); // being followed by a follower does not matter
    expect((await summaryOf(c, third, b.id)).json<any>().locked).toBe(true);
    await unfollow(c, a, b.id);
    const after = await summaryOf(c, a, b.id);
    expect(after.json<any>().locked).toBe(true);
    leaksNothing(after.text);
  });

  it("does not tell a missing person from a blocked one, a malformed id from either", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    await block(c, b, a.id);
    const bodies = new Set<string>();
    for (const id of [UNKNOWN, b.id, "not-a-uuid", "..%2Fx"]) {
      const res = await summaryOf(c, a, id);
      expect(res.status, id).toBe(404);
      expect(ApiError.parse(res.json()).error.code).toBe("not_found");
      bodies.add(res.text);
    }
    expect(bodies.size).toBe(1);
  });

  it("answers 404 for a person whose account was deleted", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    await follow(c, a, b.id);
    await c.send("DELETE", "/v1/me", undefined, b.bearer);
    expect((await summaryOf(c, a, b.id)).status).toBe(404);
    expect((await getFollowing(c, a)).following).toEqual([]);
  });
});

describe("GET /v1/users/search", () => {
  it("needs at least 3 characters after trimming, and takes the handle only", async () => {
    const c = client();
    const a = await person(c);
    for (const q of ["", "ab", "  ab  ", "@a", "   "]) {
      const res = await search(c, a, q);
      expect(res.status, JSON.stringify(q)).toBe(400);
    }
    expect((await c.send("GET", "/v1/users/search", undefined, a.bearer)).status).toBe(400);
    expect((await search(c, a, "x".repeat(65))).status).toBe(400);
    // Too long to be a handle, or with characters no handle has: nothing to find, and no query is made for it.
    for (const q of ["x".repeat(21), "dana k", "a%c", "dan'a", "דנהabc"]) expect((await search(c, a, q)).json<any>()).toEqual({ users: [] });
  });

  it("finds the exact handle first, then handles that start with it, in order, at most 10", async () => {
    const c = client();
    const a = await person(c);
    await seedUsers(25, { handlePrefix: "zebra" }); // zebra0 .. zebra24
    const exact = await person(c, { handle: "zebra", name: "Exact" });
    const res = await search(c, a, "zebra");
    const body = SearchResponse.parse(res.json());
    expect(body.users).toHaveLength(10);
    expect(body.users[0]).toMatchObject({ id: exact.id, handle: "zebra", displayName: "Exact" });
    expect(body.users.slice(1).map((u) => u.handle)).toEqual(
      Array.from({ length: 25 }, (_, i) => `zebra${i}`).sort().slice(0, 9),
    );
    // A longer text narrows it.
    expect((await search(c, a, "zebra2")).json<any>().users.map((u: any) => u.handle)).toEqual(["zebra2", "zebra20", "zebra21", "zebra22", "zebra23", "zebra24"]);
  });

  it("looks up the exact handle from 3 characters but lists handles that start with the text only from 5 (F8)", async () => {
    const c = client();
    const a = await person(c);
    const full3 = await person(c, { handle: "abc" });
    const full4 = await person(c, { handle: "abcd" });
    await person(c, { handle: "abcde" });
    await person(c, { handle: "abcdef" });
    await person(c, { handle: "abcdeg" });
    const handles = async (q: string) => (await search(c, a, q)).json<any>().users.map((u: any) => u.handle);
    // 3 and 4 characters: the person whose handle this is, and nobody who merely starts with it.
    expect(await handles("abc")).toEqual(["abc"]);
    expect(await handles("abcd")).toEqual(["abcd"]);
    expect((await search(c, a, "abc")).json<any>().users[0].id).toBe(full3.id);
    expect((await search(c, a, "abcd")).json<any>().users[0].id).toBe(full4.id);
    expect(await handles("abx")).toEqual([]);
    // 5 and more: the exact one first, then the longer ones.
    expect(await handles("abcde")).toEqual(["abcde", "abcdef", "abcdeg"]);
    expect(await handles("abcdef")).toEqual(["abcdef"]);
    // A leading @ and spaces are not counted: "@abcd" is 4 characters.
    expect(await handles("@abcd")).toEqual(["abcd"]);
    expect(await handles("  @abcde ")).toEqual(["abcde", "abcdef", "abcdeg"]);
  });

  it("ignores case, surrounding spaces and a leading @", async () => {
    const c = client();
    const a = await person(c);
    const found = await person(c, { handle: "dana_levi" });
    for (const q of ["DANA_levi", "  dana_levi ", "@Dana_Levi", "dana_", "@DANA_"]) {
      expect((await search(c, a, q)).json<any>().users.map((u: any) => u.id), q).toContain(found.id);
    }
    // "dana" is a 4 character probe: it would only find a person called exactly "dana".
    expect((await search(c, a, "dana")).json<any>().users).toEqual([]);
  });

  it("finds Hebrew handles by prefix from 5 letters, and the exact one from 3", async () => {
    const c = client();
    const a = await person(c);
    const found = await person(c, { handle: "שירליקס" });
    await person(c, { handle: "שירלי" });
    await person(c, { handle: "שיר" });
    const ids = (await search(c, a, "שירלי")).json<any>().users.map((u: any) => u.handle);
    expect(ids).toEqual(["שירלי", "שירליקס"]);
    expect((await search(c, a, "שירלי")).json<any>().users[1].id).toBe(found.id);
    expect((await search(c, a, "שיר")).json<any>().users.map((u: any) => u.handle)).toEqual(["שיר"]);
    expect((await search(c, a, "שירל")).json<any>().users).toEqual([]);
  });

  it("treats the text literally: no wildcard, and an underscore is not 'any character'", async () => {
    const c = client();
    const a = await person(c);
    await person(c, { handle: "ab_cdxy" });
    await person(c, { handle: "abxcdxy" });
    expect((await search(c, a, "ab_cd")).json<any>().users.map((u: any) => u.handle)).toEqual(["ab_cdxy"]);
    expect((await search(c, a, "ab_cdxy")).json<any>().users.map((u: any) => u.handle)).toEqual(["ab_cdxy"]);
    expect((await search(c, a, "ab%")).json<any>().users).toEqual([]);
    expect((await search(c, a, "ab%cd")).json<any>().users).toEqual([]);
  });

  it("leaves out the caller, people who hide from search, people without a handle and blocks in either direction", async () => {
    const c = client();
    const a = await person(c, { handle: "mallory_a" });
    const visible = await person(c, { handle: "mallory_visible" });
    await person(c, { handle: "mallory_hidden", searchable: false });
    const blockedByMe = await person(c, { handle: "mallory_blocked" });
    const blocksMe = await person(c, { handle: "mallory_blocker" });
    await person(c, { handle: null, name: "mallory nameless" });
    await block(c, a, blockedByMe.id);
    await block(c, blocksMe, a.id);

    const users = (await search(c, a, "mallory")).json<any>().users;
    expect(users.map((u: any) => u.id)).toEqual([visible.id]);
    // Exact handles too.
    for (const h of ["mallory_a", "mallory_hidden", "mallory_blocked", "mallory_blocker"]) expect((await search(c, a, h)).json<any>().users, h).toEqual([]);
    // Hiding from search is a switch the person can flip back.
    await c.send("PATCH", "/v1/me", { searchable: true }, a.bearer);
    expect((await search(c, visible, "mallory_a")).json<any>().users).toHaveLength(1);
  });

  it("does not search by name or email", async () => {
    const c = client();
    const a = await person(c);
    const named = await person(c, { name: "Uniquename Zed" });
    expect((await search(c, a, "uniquename")).json<any>().users).toEqual([]);
    expect((await search(c, a, named.email.slice(0, 12))).json<any>().users).toEqual([]);
  });

  it("returns only id, name, handle, relation and privacy, no avatar, email or stats", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c, { handle: "relations_b", name: "Bee", visibility: "private" });
    await setStats(b.id, { ...secretStats });
    const res = await search(c, a, "relations_b");
    expect(res.json<any>().users).toEqual([{ id: b.id, displayName: "Bee", handle: "relations_b", relation: "none", private: true }]);
    leaksNothing(res.text);
    expect(res.text).not.toContain("avatar");
    expect(res.text).not.toContain(b.email);
  });

  it("says how the caller stands with each person", async () => {
    const c = client();
    const a = await person(c, { handle: "rlcmp_me" });
    const following = await person(c, { handle: "rlcmp_following" });
    const requested = await person(c, { handle: "rlcmp_requested", visibility: "private" });
    const fan = await person(c, { handle: "rlcmp_fan" });
    const mutual = await person(c, { handle: "rlcmp_mutual" });
    await person(c, { handle: "rlcmp_none" });
    await follow(c, a, following.id);
    await follow(c, a, requested.id);
    await follow(c, fan, a.id);
    await follow(c, a, mutual.id);
    await follow(c, mutual, a.id);

    const relations = Object.fromEntries((await search(c, a, "rlcmp")).json<any>().users.map((u: any) => [u.handle, u.relation]));
    expect(relations).toEqual({ rlcmp_following: "following", rlcmp_requested: "requested", rlcmp_fan: "follows_you", rlcmp_mutual: "following", rlcmp_none: "none" });
  });

  it("has its own budget of 20 searches a minute", async () => {
    const c = client();
    const a = await person(c);
    for (let i = 0; i < 20; i++) expect((await search(c, a, "abc")).status).toBe(200);
    const over = await search(c, a, "abc");
    expect(over.status).toBe(429);
    expect(over.headers.get("retry-after")).toMatch(/^\d+$/);
    // Other people have their own budget.
    expect((await search(c, await person(c), "abc")).status).toBe(200);
  });
});

describe("private data stays private (IDOR)", () => {
  it("never reaches someone who is not an active follower, through any endpoint", async () => {
    const c = client();
    const owner = await person(c, { name: "Owner", handle: "idor_owner", visibility: "private" });
    const outsider = await person(c, { name: "Outsider" });
    const requester = await person(c, { name: "Requester" });
    const blockedOne = await person(c, { name: "Blocked" });
    await setStats(owner.id, { ...secretStats });
    await follow(c, requester, owner.id); // a request, not approved
    await block(c, owner, blockedOne.id);
    const code = (await c.send("POST", "/v1/invites", undefined, owner.bearer)).json<any>().code as string;

    for (const viewer of [outsider, requester, blockedOne]) {
      const responses = [
        await summaryOf(c, viewer, owner.id),
        await search(c, viewer, "idor_owner"),
        await c.send("GET", "/v1/following", undefined, viewer.bearer),
        await c.send("GET", "/v1/followers", undefined, viewer.bearer),
        await c.send("GET", "/v1/blocks", undefined, viewer.bearer),
        await c.send("GET", `/v1/invites/${code}`, undefined, viewer.bearer),
        await c.send("GET", "/v1/me", undefined, viewer.bearer),
      ];
      for (const res of responses) {
        leaksNothing(res.text);
        expect(res.text).not.toContain(owner.email);
      }
    }
    // The owner's own view is the only one that carries the numbers.
    expect((await summaryOf(c, owner, owner.id)).text).toContain(String(SECRETS.xp));
  });

  it("does not let a follower of someone read that person's own relationships", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const c3 = await person(c);
    await follow(c, b, c3.id); // B follows C3, privately
    await follow(c, a, b.id);
    // A is B's follower and gets B's summary, but nothing in it or in A's lists shows whom B follows.
    const summary = await summaryOf(c, a, b.id);
    expect(summary.text).not.toContain(c3.id);
    expect(summary.text).not.toContain(c3.user.handle!);
    expect(await getFollowing(c, a)).toMatchObject({ following: [{ id: b.id }] });
    expect((await c.send("GET", "/v1/followers", undefined, a.bearer)).json<any>().followers).toEqual([]);
  });
});

describe("POST /v1/reports", () => {
  it("records a report for the token's user, with a cleaned note", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const res = await c.send("POST", "/v1/reports", { userId: b.id, reason: "handle", note: "  rude \u202E handle\u0007  " }, a.bearer);
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    const row = await env.DB.prepare("SELECT * FROM reports WHERE target_id = ?").bind(b.id).first<Record<string, any>>();
    expect(row).toMatchObject({ reporter_id: a.id, target_id: b.id, reason: "handle", note: "rude handle", created_at: new Date(T0).toISOString() });
    // No note is fine, and so is a person who blocked the reporter (they can still report).
    await block(c, b, a.id);
    expect((await c.send("POST", "/v1/reports", { userId: b.id, reason: "other" }, a.bearer)).status).toBe(204);
    expect((await c.send("POST", "/v1/reports", { userId: b.id, reason: "name", note: "   " }, a.bearer)).status).toBe(204);
    expect((await env.DB.prepare("SELECT note FROM reports WHERE reason = 'name'").first<any>()).note).toBeNull();
  });

  it("takes the reporter from the token only, whatever the body says", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const victim = await person(c);
    await c.send("POST", "/v1/reports", { userId: b.id, reason: "other", reporterId: victim.id, reporter_id: victim.id }, a.bearer);
    expect(await countWhere("reports", "reporter_id = ?", victim.id)).toBe(0);
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(1);
  });

  it("refuses a bad body, a report of oneself and of an unknown person", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    for (const body of [
      {}, { userId: b.id }, { reason: "other" }, { userId: b.id, reason: "spam" }, { userId: "u1", reason: "other" },
      { userId: b.id, reason: "other", note: "x".repeat(301) }, { userId: b.id, reason: "other", note: 5 },
    ]) {
      expect((await c.send("POST", "/v1/reports", body, a.bearer)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await c.send("POST", "/v1/reports", { userId: a.id, reason: "other" }, a.bearer)).status).toBe(400);
    // An id that is not an account is answered like a stored report (F7: no oracle for which ids exist), and stores nothing.
    const unknown = await c.send("POST", "/v1/reports", { userId: UNKNOWN, reason: "other" }, a.bearer);
    expect(unknown.status).toBe(204);
    expect(unknown.text).toBe("");
    expect((await c.call("/v1/reports", { method: "POST", bearer: a.bearer, body: "x".repeat(20_000) })).status).toBe(413);
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(0);
  });

  it("allows 5 reports a day per reporter, then answers 429", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    for (let i = 0; i < 5; i++) expect((await c.send("POST", "/v1/reports", { userId: b.id, reason: "other" }, a.bearer)).status).toBe(204);
    const over = await c.send("POST", "/v1/reports", { userId: b.id, reason: "other" }, a.bearer);
    expect(over.status).toBe(429);
    expect(Number(over.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(5);
    // Someone else still can.
    expect((await c.send("POST", "/v1/reports", { userId: a.id, reason: "other" }, b.bearer)).status).toBe(204);
  });

  // F6: the in-memory limiter is per isolate, so a second isolate (here a second app instance, with its own empty limiter
  // over the same database) must meet the same limit: it is part of the INSERT.
  it("holds the limit in the database, across isolates: 5 per reporter per 24 hours", async () => {
    const first = client();
    const a = await person(first);
    const targets = await Promise.all([person(first), person(first), person(first)]);
    for (let i = 0; i < 5; i++) {
      const res = await first.send("POST", "/v1/reports", { userId: targets[i % 3]!.id, reason: "other" }, a.bearer);
      expect(res.status).toBe(204);
    }
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(5);

    const other = client(makeApp(), testEnv()); // a fresh limiter: what a second isolate would have
    const over = await other.send("POST", "/v1/reports", { userId: targets[0]!.id, reason: "handle" }, a.bearer);
    expect(over.status).toBe(429);
    expect(over.json<any>().error.code).toBe("rate_limited");
    expect(Number(over.headers.get("retry-after"))).toBeGreaterThan(0);
    expect(Number(over.headers.get("retry-after"))).toBeLessThanOrEqual(24 * 3600);
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(5); // nothing more was stored

    // Another reporter is not held back, and neither is the same reporter 24 hours later (the oldest reports age out).
    expect((await other.send("POST", "/v1/reports", { userId: a.id, reason: "other" }, targets[0]!.bearer)).status).toBe(204);
    clock.ms = T0 + 24 * 3600_000 + 1000;
    const later = client(makeApp(), testEnv());
    const again = await later.signInAgain(a);
    expect((await later.send("POST", "/v1/reports", { userId: targets[0]!.id, reason: "other" }, again.bearer)).status).toBe(204);
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(6);
  });

  it("answers the limit without regard to who is reported, and never tells an account from an id that is not one (F7)", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    // Under the limit: a stored report and an unknown id look the same, byte for byte.
    const stored = await c.send("POST", "/v1/reports", { userId: b.id, reason: "other" }, a.bearer);
    const unknown = await c.send("POST", "/v1/reports", { userId: UNKNOWN, reason: "other" }, a.bearer);
    expect([stored.status, stored.text]).toEqual([unknown.status, unknown.text]);
    expect(stored.status).toBe(204);
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(1);
    const filler = client(makeApp(), testEnv()); // its own limiter: these four are what bring the database to 5
    for (let i = 0; i < 4; i++) expect((await filler.send("POST", "/v1/reports", { userId: b.id, reason: "other" }, a.bearer)).status).toBe(204);
    expect(await countWhere("reports", "reporter_id = ?", a.id)).toBe(5);
    // At the limit: 429 for a known person and for an unknown id alike (on a fresh limiter, so it is the database that answers).
    const other = client(makeApp(), testEnv());
    const known = await other.send("POST", "/v1/reports", { userId: b.id, reason: "name" }, a.bearer);
    const nobody = await other.send("POST", "/v1/reports", { userId: UNKNOWN, reason: "name" }, a.bearer);
    expect([known.status, nobody.status]).toEqual([429, 429]);
    expect(known.json<any>()).toEqual(nobody.json<any>());
  });

  it("uses a sliding 24 hour window", () => {
    const limiter = createRateLimiter();
    const day = 24 * 60 * 60 * 1000;
    for (let i = 0; i < 5; i++) expect(limiter.hit("r", 5, day, T0 + i * 1000).ok).toBe(true);
    expect(limiter.hit("r", 5, day, T0 + day - 1).ok).toBe(false);
    expect(limiter.hit("r", 5, day, T0 + day + 1).ok).toBe(true); // the first report has left the window
  });
});

describe("account deletion removes every friends row of the user", () => {
  it("cascades follows, blocks, the invite code and reports on either side, and nothing else", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const other = await person(c);
    const stranger = await person(c);
    await follow(c, a, b.id);
    await follow(c, b, a.id);
    await follow(c, other, a.id);
    await follow(c, b, other.id); // unrelated to A
    await block(c, a, stranger.id);
    await block(c, stranger, a.id);
    await c.send("POST", "/v1/invites", undefined, a.bearer);
    await c.send("POST", "/v1/invites", undefined, other.bearer);
    await c.send("POST", "/v1/reports", { userId: b.id, reason: "other" }, a.bearer); // by A
    await c.send("POST", "/v1/reports", { userId: a.id, reason: "other" }, b.bearer); // about A
    await c.send("POST", "/v1/reports", { userId: other.id, reason: "other" }, b.bearer); // unrelated

    expect((await c.send("DELETE", "/v1/me", undefined, a.bearer)).status).toBe(204);

    expect(await countWhere("follows", "follower_id = ? OR followee_id = ?", a.id, a.id)).toBe(0);
    expect(await countWhere("blocks", "blocker_id = ? OR blocked_id = ?", a.id, a.id)).toBe(0);
    expect(await countWhere("invite_codes", "user_id = ?", a.id)).toBe(0);
    expect(await countWhere("reports", "reporter_id = ? OR target_id = ?", a.id, a.id)).toBe(0);
    // What belongs to other people stays.
    expect(await followRow(b.id, other.id)).toEqual({ status: "active" });
    expect(await countWhere("invite_codes", "user_id = ?", other.id)).toBe(1);
    expect(await countWhere("reports", "target_id = ?", other.id)).toBe(1);
    expect(await countWhere("users", "id IN (?, ?, ?)", b.id, other.id, stranger.id)).toBe(3);
    // And the others no longer see A anywhere.
    expect(await getFollowing(c, b)).toMatchObject({ following: [{ id: other.id }], followersCount: 0 });
  });
});

describe("seeded follows are reachable by the list (sanity)", () => {
  it("shows a follow inserted behind the API's back", async () => {
    const c = client();
    const a = await person(c);
    const [friend] = await seedUsers(1, { stats: true });
    await seedFollows([{ follower: a.id, followee: friend!.id }]);
    expect((await getFollowing(c, a)).following).toMatchObject([{ id: friend!.id, streakCurrent: 3, weekDaysMask: 11, completedLessons: 9 }]);
  });
});
