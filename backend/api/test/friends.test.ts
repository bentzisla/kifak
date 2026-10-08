import { ApiError, FollowingResponse, FollowersResponse, FollowResponse, BlocksResponse } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { MAX_FOLLOWING } from "../src/friends/follow";
import { MAX_BLOCKS } from "../src/friends/block";
import { client, clock, T0 } from "./helpers";
import { block, countWhere, follow, followRow, followingIds, getFollowing, person, seedFollows, seedUsers, setStats, unfollow } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0;
});

const errorOf = (r: { json: <T>() => T }) => ApiError.parse(r.json()).error;
const UNKNOWN = "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b";

describe("every friends endpoint needs a token", () => {
  const routes: [string, string][] = [
    ["POST", `/v1/follows/${UNKNOWN}`],
    ["DELETE", `/v1/follows/${UNKNOWN}`],
    ["GET", "/v1/following"],
    ["GET", "/v1/followers"],
    ["POST", `/v1/followers/${UNKNOWN}/approve`],
    ["DELETE", `/v1/followers/${UNKNOWN}`],
    ["POST", `/v1/blocks/${UNKNOWN}`],
    ["DELETE", `/v1/blocks/${UNKNOWN}`],
    ["GET", "/v1/blocks"],
    ["GET", "/v1/users/search?handle=abc"],
    ["GET", `/v1/users/${UNKNOWN}/summary`],
    ["POST", "/v1/invites"],
    ["GET", "/v1/invites/ABCDEFGHJK"],
    ["POST", "/v1/invites/ABCDEFGHJK/accept"],
    ["POST", "/v1/reports"],
  ];
  it.each(routes)("%s %s answers 401 without one, and 401 with a bad one", async (method, path) => {
    const c = client();
    for (const bearer of [undefined, "a.b.c"]) {
      const res = await c.call(path, { method, bearer });
      expect(res.status).toBe(401);
      expect(errorOf(res).code).toBe("unauthorized");
    }
  });
});

describe("POST /v1/follows/:userId and DELETE", () => {
  it("follows a public account at once and lists it", async () => {
    const c = client();
    const a = await person(c, { name: "Ann" });
    const b = await person(c, { name: "Ben" });
    const res = await follow(c, a, b.id);
    expect(res.status).toBe(200);
    expect(FollowResponse.parse(res.json())).toEqual({ relation: "following" });
    expect(await followRow(a.id, b.id)).toEqual({ status: "active" });

    const list = FollowingResponse.parse(await getFollowing(c, a));
    expect(list.following.map((f) => f.displayName)).toEqual(["Ben"]);
    expect(list.requests).toEqual([]);
    const followers = FollowersResponse.parse((await c.send("GET", "/v1/followers", undefined, b.bearer)).json());
    expect(followers.followers.map((f) => f.id)).toEqual([a.id]);
    expect((await getFollowing(c, b)).followersCount).toBe(1);
  });

  it("is idempotent", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    for (let i = 0; i < 3; i++) expect((await follow(c, a, b.id)).json<any>()).toEqual({ relation: "following" });
    expect(await countWhere("follows", "follower_id = ?", a.id)).toBe(1);
  });

  it("makes a follow of a private account a request that waits for approval", async () => {
    const c = client();
    const a = await person(c, { name: "Ann" });
    const b = await person(c, { visibility: "private" });
    expect((await follow(c, a, b.id)).json<any>()).toEqual({ relation: "requested" });
    expect((await follow(c, a, b.id)).json<any>()).toEqual({ relation: "requested" }); // a repeat changes nothing
    expect(await followRow(a.id, b.id)).toEqual({ status: "pending" });

    // Not a friend yet: Ann does not see Ben in her list, Ben sees the request but not a follower.
    expect(await followingIds(c, a)).toEqual([]);
    const ben = await getFollowing(c, b);
    expect(ben.requests).toEqual([{ id: a.id, displayName: "Ann", handle: a.user.handle }]);
    expect(ben.followersCount).toBe(0);
    expect((await c.send("GET", "/v1/followers", undefined, b.bearer)).json<any>().followers).toEqual([]);
  });

  it("turns a pending request into a follow when the account has since been opened, and never downgrades an active follow", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c, { visibility: "private" });
    const open = await person(c);
    await follow(c, a, b.id);
    await c.send("PATCH", "/v1/me", { visibility: "followers" }, b.bearer);
    expect((await follow(c, a, b.id)).json<any>()).toEqual({ relation: "following" });
    expect(await followRow(a.id, b.id)).toEqual({ status: "active" });

    await follow(c, a, open.id);
    await c.send("PATCH", "/v1/me", { visibility: "private" }, open.bearer);
    expect((await follow(c, a, open.id)).json<any>()).toEqual({ relation: "following" });
    expect(await followRow(a.id, open.id)).toEqual({ status: "active" });
  });

  it("needs a handle", async () => {
    const c = client();
    const nameless = await person(c, { handle: null });
    const b = await person(c);
    const res = await follow(c, nameless, b.id);
    expect(res.status).toBe(409);
    expect(errorOf(res).code).toBe("handle_required");
    expect(await countWhere("follows", "follower_id = ?", nameless.id)).toBe(0);
    // Having a handle is only needed to follow: others can still follow this person once they have one, and vice versa.
    expect((await follow(c, b, nameless.id)).status).toBe(200);
  });

  it("refuses to follow oneself, an unknown person and a malformed id", async () => {
    const c = client();
    const a = await person(c);
    const self = await follow(c, a, a.id);
    expect(self.status).toBe(400);
    expect(errorOf(self).code).toBe("self_follow");
    for (const id of [UNKNOWN, "not-a-uuid", "..%2Fme", "1"]) {
      const res = await follow(c, a, id);
      expect(res.status, id).toBe(404);
      expect(errorOf(res).code).toBe("not_found");
    }
    expect(await countWhere("follows", "follower_id = ?", a.id)).toBe(0);
  });

  it("unfollows and cancels a request, silently and idempotently", async () => {
    const c = client();
    const a = await person(c);
    const open = await person(c);
    const closed = await person(c, { visibility: "private" });
    await follow(c, a, open.id);
    await follow(c, a, closed.id);
    for (const target of [open.id, closed.id, open.id, UNKNOWN]) expect((await unfollow(c, a, target)).status).toBe(204);
    expect(await countWhere("follows", "follower_id = ?", a.id)).toBe(0);
    expect((await getFollowing(c, closed)).requests).toEqual([]);
    expect((await unfollow(c, a, "not-a-uuid")).status).toBe(404);
  });

  it("caps how many people one account follows", async () => {
    const c = client();
    const a = await person(c);
    const others = await seedUsers(MAX_FOLLOWING + 1);
    await seedFollows(others.slice(0, MAX_FOLLOWING - 1).map((o) => ({ follower: a.id, followee: o.id })));
    expect((await follow(c, a, others[MAX_FOLLOWING - 1]!.id)).status).toBe(200); // the 200th
    const over = await follow(c, a, others[MAX_FOLLOWING]!.id);
    expect(over.status).toBe(409);
    expect(errorOf(over).code).toBe("following_limit");
    // An existing follow is still a repeat, not a new one.
    expect((await follow(c, a, others[0]!.id)).status).toBe(200);
    expect(await countWhere("follows", "follower_id = ?", a.id)).toBe(MAX_FOLLOWING);
  });
});

describe("GET /v1/following", () => {
  it("orders friends by recent activity then name, never by XP, with people without activity last", async () => {
    const c = client();
    const me = await person(c);
    const names = ["Zed", "Amir", "Bella", "dana", "Noa"];
    const friends = await Promise.all(names.map((name) => person(c, { name })));
    await setStats(friends[0]!.id, { lastDay: "2026-10-14", xp: 1 }); // Zed, today, little XP
    await setStats(friends[1]!.id, { lastDay: "2026-10-12", xp: 90_000 }); // Amir, two days ago, a lot of XP
    await setStats(friends[2]!.id, { lastDay: "2026-10-14", xp: 5 }); // Bella, today
    await setStats(friends[3]!.id, { lastDay: "2026-10-14", xp: 700 }); // dana, today, lower-case name
    // Noa never synced: no stats row at all.
    for (const f of friends) await follow(c, me, f.id);

    const list = await getFollowing(c, me);
    expect(list.following.map((f) => f.displayName)).toEqual(["Bella", "dana", "Zed", "Amir", "Noa"]);
  });

  it("returns exactly the friend row fields, and no XP anywhere", async () => {
    const c = client();
    const me = await person(c);
    const f = await person(c, { name: "Dana", handle: "dana_k" });
    await setStats(f.id, { streak: 12, longest: 30, lastDay: "2026-10-14", weekStart: "2026-10-11", mask: 0b0001011, strengthened: 7, step: "lesson:u07.l3", lessons: 41, xp: 4321 });
    await follow(c, me, f.id);

    const res = await c.send("GET", "/v1/following", undefined, me.bearer);
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    const body = FollowingResponse.parse(res.json());
    expect(body.following).toEqual([
      {
        id: f.id,
        displayName: "Dana",
        handle: "dana_k",
        avatarUrl: f.user.avatarUrl,
        streakCurrent: 12,
        lastActiveDay: "2026-10-14",
        weekDaysMask: 11,
        weekStart: "2026-10-11",
        strengthenedWeek: 7,
        currentStepId: "lesson:u07.l3",
        completedLessons: 41,
        mutual: false,
      },
    ]);
    expect(Object.keys(res.json<any>().following[0]).sort()).toEqual(
      ["avatarUrl", "completedLessons", "currentStepId", "displayName", "handle", "id", "lastActiveDay", "mutual", "streakCurrent", "strengthenedWeek", "weekDaysMask", "weekStart"],
    );
    // Neither the number 4321, nor "xp" in any key, nor the longest streak, nor the email.
    expect(res.text).not.toMatch(/xp/i);
    expect(res.text).not.toContain("4321");
    expect(res.text).not.toContain(f.email);
    expect(res.text).not.toContain("streakLongest");
  });

  it("marks a friend who follows back (both active) as mutual, on both lists; a pending or missing back-follow is not", async () => {
    const c = client();
    const a = await person(c, { name: "A" });
    const b = await person(c, { name: "B", visibility: "private" });
    const solo = await person(c, { name: "Solo" });
    await follow(c, a, solo.id); // one way
    await follow(c, a, b.id); // pending: b is private
    await follow(c, b, a.id); // b follows a (active), a's request to b still waits
    expect((await getFollowing(c, b)).following).toEqual([expect.objectContaining({ id: a.id, mutual: false })]);
    expect((await getFollowing(c, a)).following).toEqual([expect.objectContaining({ id: solo.id, mutual: false })]); // the pending one is not listed

    await c.send("POST", `/v1/followers/${a.id}/approve`, undefined, b.bearer);
    expect((await getFollowing(c, b)).following).toEqual([expect.objectContaining({ id: a.id, mutual: true })]);
    const aList = (await getFollowing(c, a)).following;
    expect(aList.find((f) => f.id === b.id)).toMatchObject({ mutual: true });
    expect(aList.find((f) => f.id === solo.id)).toMatchObject({ mutual: false });

    // Unfollowing back ends it.
    await unfollow(c, b, a.id);
    expect((await getFollowing(c, a)).following.find((f) => f.id === b.id)).toMatchObject({ mutual: false });
  });

  it("gives a friend who has not synced yet zeroes and this week's Sunday", async () => {
    const c = client();
    const me = await person(c);
    const f = await person(c, { name: "New" });
    await follow(c, me, f.id);
    expect((await getFollowing(c, me)).following[0]).toMatchObject({
      streakCurrent: 0, lastActiveDay: null, weekDaysMask: 0, weekStart: "2026-10-11", strengthenedWeek: 0, currentStepId: null, completedLessons: 0,
    });
  });

  it("lists incoming requests (newest first, id, name and handle only) and counts only active followers", async () => {
    const c = client();
    const me = await person(c, { visibility: "private" });
    const x = await person(c, { name: "X" });
    const y = await person(c, { name: "Y" });
    const z = await person(c, { name: "Z" });
    for (const p of [x, y, z]) await follow(c, p, me.id);
    await env.DB.prepare("UPDATE follows SET created_at = ? WHERE follower_id = ?").bind("2026-10-14T10:00:00.000Z", y.id).run(); // Y asked last
    await c.send("POST", `/v1/followers/${z.id}/approve`, undefined, me.bearer);

    const list = await getFollowing(c, me);
    expect(list.requests).toEqual([
      { id: y.id, displayName: "Y", handle: y.user.handle },
      { id: x.id, displayName: "X", handle: x.user.handle },
    ]);
    expect(list.followersCount).toBe(1);
    expect(list.following).toEqual([]);
  });

  it("never lists a person in a block with the caller, even if a stale follow row exists", async () => {
    const c = client();
    const me = await person(c);
    const blocked = await person(c);
    const blockedMe = await person(c);
    const fine = await person(c);
    await seedFollows([
      { follower: me.id, followee: blocked.id },
      { follower: me.id, followee: blockedMe.id },
      { follower: me.id, followee: fine.id },
    ]);
    await env.DB.batch([
      env.DB.prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, 'x')").bind(me.id, blocked.id),
      env.DB.prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, 'x')").bind(blockedMe.id, me.id),
    ]);
    expect(await followingIds(c, me)).toEqual([fine.id]);
  });

  it("is the caller's own list only: other people's lists are not reachable", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const friend = await person(c);
    await follow(c, b, friend.id);
    expect(await followingIds(c, a)).toEqual([]);
    expect(await followingIds(c, b)).toEqual([friend.id]);
    // Nothing in the path or the query chooses whose list it is.
    const res = await c.send("GET", `/v1/following?userId=${b.id}`, undefined, a.bearer);
    expect(res.json<any>().following).toEqual([]);
  });
});

describe("followers: approve and remove", () => {
  it("approves a request, idempotently", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c, { visibility: "private" });
    await follow(c, a, b.id);
    expect((await c.send("POST", `/v1/followers/${a.id}/approve`, undefined, b.bearer)).status).toBe(204);
    expect((await c.send("POST", `/v1/followers/${a.id}/approve`, undefined, b.bearer)).status).toBe(204);
    expect(await followRow(a.id, b.id)).toEqual({ status: "active" });
    expect(await followingIds(c, a)).toEqual([b.id]);
    expect((await getFollowing(c, b)).followersCount).toBe(1);
  });

  it("answers 404 for an approval of a request that does not exist, and for a malformed id", async () => {
    const c = client();
    const b = await person(c, { visibility: "private" });
    for (const id of [UNKNOWN, "nope"]) {
      const res = await c.send("POST", `/v1/followers/${id}/approve`, undefined, b.bearer);
      expect(res.status).toBe(404);
    }
  });

  it("lets only the person asked approve: a third party and the requester cannot", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c, { visibility: "private" });
    const intruder = await person(c);
    await follow(c, a, b.id);
    // The intruder names the requester: they look for a request from A to the INTRUDER, which does not exist.
    expect((await c.send("POST", `/v1/followers/${a.id}/approve`, undefined, intruder.bearer)).status).toBe(404);
    // The requester cannot approve themself either: naming B looks for a request from B to A.
    expect((await c.send("POST", `/v1/followers/${b.id}/approve`, undefined, a.bearer)).status).toBe(404);
    // And a body or query naming the owner changes nothing.
    await c.send("POST", `/v1/followers/${a.id}/approve?followee=${b.id}`, { followeeId: b.id }, intruder.bearer);
    expect(await followRow(a.id, b.id)).toEqual({ status: "pending" });
  });

  it("removes a follower or declines a request, silently, and only for the caller's own followers", async () => {
    const c = client();
    const b = await person(c, { visibility: "private" });
    const accepted = await person(c);
    const asking = await person(c);
    const bystander = await person(c);
    await follow(c, accepted, b.id);
    await follow(c, asking, b.id);
    await c.send("POST", `/v1/followers/${accepted.id}/approve`, undefined, b.bearer);

    // A bystander "removing" those two people only looks at THEIR OWN followers: nothing happens.
    for (const p of [accepted, asking]) expect((await c.send("DELETE", `/v1/followers/${p.id}`, undefined, bystander.bearer)).status).toBe(204);
    expect(await countWhere("follows", "followee_id = ?", b.id)).toBe(2);

    for (const p of [accepted, asking, asking]) expect((await c.send("DELETE", `/v1/followers/${p.id}`, undefined, b.bearer)).status).toBe(204);
    expect(await countWhere("follows", "followee_id = ?", b.id)).toBe(0);
    expect((await c.send("DELETE", "/v1/followers/nope", undefined, b.bearer)).status).toBe(404);
  });

  it("cannot be used to unfollow on someone else's behalf", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    const intruder = await person(c);
    await follow(c, a, b.id);
    expect((await unfollow(c, intruder, b.id)).status).toBe(204); // removes the intruder's own (non-existent) follow of B
    expect((await c.send("DELETE", `/v1/follows/${a.id}`, undefined, intruder.bearer)).status).toBe(204);
    expect(await followRow(a.id, b.id)).toEqual({ status: "active" });
  });

  it("lists active followers with their avatar, newest first, and never the pending ones", async () => {
    const c = client();
    const me = await person(c, { visibility: "private" });
    const first = await person(c, { name: "First" });
    const second = await person(c, { name: "Second" });
    const pending = await person(c, { name: "Pending" });
    for (const p of [first, second, pending]) await follow(c, p, me.id);
    await c.send("POST", `/v1/followers/${first.id}/approve`, undefined, me.bearer);
    await c.send("POST", `/v1/followers/${second.id}/approve`, undefined, me.bearer);
    await env.DB.prepare("UPDATE follows SET created_at = '2026-10-14T10:00:00.000Z' WHERE follower_id = ?").bind(second.id).run();

    const res = await c.send("GET", "/v1/followers", undefined, me.bearer);
    const body = FollowersResponse.parse(res.json());
    expect(body.followers.map((f) => f.displayName)).toEqual(["Second", "First"]);
    expect(body.followers[0]).toEqual({ id: second.id, displayName: "Second", handle: second.user.handle, avatarUrl: second.user.avatarUrl });
    expect(res.text).not.toContain(first.email);
  });
});

describe("blocks", () => {
  it("removes follows in both directions and hides each person from the other everywhere", async () => {
    const c = client();
    const a = await person(c, { name: "Ann" });
    const b = await person(c, { name: "Ben" });
    const other = await person(c);
    await follow(c, a, b.id);
    await follow(c, b, a.id);
    await follow(c, a, other.id);

    const res = await block(c, a, b.id);
    expect(res.status).toBe(204);
    expect(await followRow(a.id, b.id)).toBeNull();
    expect(await followRow(b.id, a.id)).toBeNull();
    expect(await followRow(a.id, other.id)).toEqual({ status: "active" }); // someone else's relationship is untouched

    // Neither can follow, view, search or look up the other, and the answers are the same as for a person who does not exist.
    expect((await follow(c, a, b.id)).status).toBe(404);
    expect((await follow(c, b, a.id)).status).toBe(404);
    const missing = await c.send("GET", `/v1/users/${UNKNOWN}/summary`, undefined, a.bearer);
    for (const [viewer, target] of [[a, b], [b, a]] as const) {
      const summary = await c.send("GET", `/v1/users/${target.id}/summary`, undefined, viewer.bearer);
      expect(summary.status).toBe(404);
      expect(summary.json()).toEqual(missing.json());
      const search = await c.send("GET", `/v1/users/search?handle=${target.user.handle}`, undefined, viewer.bearer);
      expect(search.json<any>().users).toEqual([]);
    }
    expect(await followingIds(c, a)).toEqual([other.id]);
    expect(await followingIds(c, b)).toEqual([]);
  });

  it("also removes pending requests, both ways", async () => {
    const c = client();
    const a = await person(c, { visibility: "private" });
    const b = await person(c, { visibility: "private" });
    await follow(c, a, b.id);
    await follow(c, b, a.id);
    await block(c, b, a.id);
    expect(await countWhere("follows", "follower_id IN (?, ?)", a.id, b.id)).toBe(0);
    expect((await getFollowing(c, a)).requests).toEqual([]);
    expect((await getFollowing(c, b)).requests).toEqual([]);
  });

  it("is idempotent, and looks the same whether or not the other person had blocked first", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c);
    expect((await block(c, a, b.id)).status).toBe(204);
    expect((await block(c, a, b.id)).status).toBe(204);
    expect((await block(c, b, a.id)).status).toBe(204); // b blocking a who blocked b: the same 204
    expect(await countWhere("blocks", "1 = 1 AND blocker_id IN (?, ?)", a.id, b.id)).toBe(2);
  });

  it("refuses to block oneself, an unknown person and a malformed id", async () => {
    const c = client();
    const a = await person(c);
    const self = await block(c, a, a.id);
    expect(self.status).toBe(400);
    expect(errorOf(self).code).toBe("self_block");
    // F7: an id that is not an account is answered like a block that was made (nothing is stored), so the answer does not
    // tell which ids are accounts. A malformed id is not an id at all: that stays a 404.
    const unknown = await block(c, a, UNKNOWN);
    expect([unknown.status, unknown.text]).toEqual([204, ""]);
    expect((await block(c, a, "nope")).status).toBe(404);
    expect(await countWhere("blocks", "blocker_id = ?", a.id)).toBe(0);
    const b = await person(c);
    const known = await block(c, a, b.id);
    expect([known.status, known.text]).toEqual([unknown.status, unknown.text]);
    expect(await countWhere("blocks", "blocker_id = ?", a.id)).toBe(1);
  });

  it("lists the caller's blocks without avatars, and unblocks idempotently without restoring follows", async () => {
    const c = client();
    const a = await person(c);
    const b = await person(c, { name: "Ben" });
    const stranger = await person(c);
    await follow(c, a, b.id);
    await block(c, a, b.id);

    const res = await c.send("GET", "/v1/blocks", undefined, a.bearer);
    expect(BlocksResponse.parse(res.json()).blocked).toEqual([{ id: b.id, displayName: "Ben", handle: b.user.handle, avatarUrl: null }]);
    expect(res.text).not.toContain(b.email);
    // The person who was blocked does not see the block, and is not told who blocked them.
    expect((await c.send("GET", "/v1/blocks", undefined, b.bearer)).json<any>().blocked).toEqual([]);

    expect((await c.send("DELETE", `/v1/blocks/${b.id}`, undefined, a.bearer)).status).toBe(204);
    expect((await c.send("DELETE", `/v1/blocks/${b.id}`, undefined, a.bearer)).status).toBe(204);
    expect((await c.send("DELETE", `/v1/blocks/${stranger.id}`, undefined, a.bearer)).status).toBe(204);
    expect((await c.send("GET", "/v1/blocks", undefined, a.bearer)).json<any>().blocked).toEqual([]);
    expect(await followRow(a.id, b.id)).toBeNull(); // the follow is gone for good
    expect((await follow(c, a, b.id)).status).toBe(200); // but they can find and follow each other again
    // Only the blocker can lift a block.
    await block(c, a, stranger.id);
    await c.send("DELETE", `/v1/blocks/${a.id}`, undefined, stranger.bearer);
    expect(await countWhere("blocks", "blocker_id = ?", a.id)).toBe(1);
  });

  it("leaves no follow behind when a follow and a block race", async () => {
    const c = client();
    const a = await person(c);
    const people = await Promise.all(Array.from({ length: 8 }, () => person(c)));
    // Each pair: B follows A while A blocks B (and the reverse, for half of them), all at once.
    await Promise.all(
      people.flatMap((b, i) => (i % 2 === 0 ? [follow(c, b, a.id), block(c, a, b.id)] : [follow(c, a, b.id), block(c, b, a.id)])),
    );
    for (const b of people) {
      expect(await countWhere("blocks", "(blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)", a.id, b.id, b.id, a.id), b.id).toBe(1);
      expect(await countWhere("follows", "(follower_id = ? AND followee_id = ?) OR (follower_id = ? AND followee_id = ?)", a.id, b.id, b.id, a.id), b.id).toBe(0);
    }
  });

  it("caps how many people one account blocks, but a repeat of an existing block still works", async () => {
    const c = client();
    const a = await person(c);
    const others = await seedUsers(MAX_BLOCKS + 1);
    for (const part of [others.slice(0, MAX_BLOCKS)]) {
      for (let i = 0; i < part.length; i += 80) {
        await env.DB.batch(part.slice(i, i + 80).map((o) => env.DB.prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, 'x')").bind(a.id, o.id)));
      }
    }
    const over = await block(c, a, others[MAX_BLOCKS]!.id);
    expect(over.status).toBe(409);
    expect(errorOf(over).code).toBe("block_limit");
    // At the cap every new id gets the same answer, an account or not (F7): `block_limit` cannot be used to find accounts.
    const nobody = await block(c, a, "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b");
    expect([nobody.status, errorOf(nobody).code]).toEqual([409, "block_limit"]);
    expect((await block(c, a, others[0]!.id)).status).toBe(204);
    expect(await countWhere("blocks", "blocker_id = ?", a.id)).toBe(MAX_BLOCKS);
  });
});
