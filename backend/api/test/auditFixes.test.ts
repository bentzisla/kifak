import { ApiError, FollowersResponse, FollowingResponse, MAX_NUDGES_PER_SENDER_PER_DAY, type SessionEvent } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MAX_BLOCKS } from "../src/friends/block";
import { MAX_PENDING_REQUESTS } from "../src/friends/follow";
import { PENDING_REQUEST_KEEP_DAYS, sweepFollowRequests } from "../src/friends/sweepRequests";
import { client, clock, DAY_MS, sessionEvent, T0, uuidv7 } from "./helpers";
import { countWhere, follow, followRow, person, seedFollows, seedUsers, setStats } from "./friendsHelpers";

// Tests for the backend audit rows B1-B13 (docs/plans/2026-10-audit.md §1.3) that are not part of an older feature's own file.

// Many of these sign people in and seed hundreds of rows; on a loaded machine that passes the 5 s default.
vi.setConfig({ testTimeout: 120_000 });

beforeEach(() => {
  clock.ms = T0;
});

type C = ReturnType<typeof client>;
const errorOf = (r: { json: <T>() => T }) => ApiError.parse(r.json()).error;
const utf8 = (s: string) => new TextEncoder().encode(s).length;

/** The `user_stats` row of a user, straight from D1. */
const statsRow = (userId: string) =>
  env.DB.prepare("SELECT total_xp, event_count, event_bytes, baseline_count, streak_current, last_active_day FROM user_stats WHERE user_id = ?")
    .bind(userId)
    .first<{ total_xp: number; event_count: number; event_bytes: number; baseline_count: number; streak_current: number; last_active_day: string | null }>();

/** Stores an event the way a push would (so the log has it), WITHOUT touching user_stats: what a request that failed between the two writes leaves. */
async function storeWithoutStats(userId: string, e: SessionEvent) {
  const payload = JSON.stringify(e);
  await env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, local_day, xp, payload, device_id) VALUES (?, ?, 'session', ?, ?, ?, ?, 'dev-1')")
    .bind(e.id, userId, e.createdAt, e.localDay, e.xp, payload)
    .run();
  return payload;
}

describe("B1: a push that stored events but failed before the stats were written is repaired by the retry", () => {
  it("recomputes XP, stored events and bytes (and the streak) from the log when the retry holds only duplicates", async () => {
    const c = client();
    const a = await c.signIn();
    const e1 = sessionEvent({ xp: 10, localDay: "2026-10-14" });
    const e2 = sessionEvent({ xp: 25, localDay: "2026-10-13" });
    const p1 = await storeWithoutStats(a.user.id, e1);
    const p2 = await storeWithoutStats(a.user.id, e2);
    expect(await statsRow(a.user.id)).toBeNull(); // the failed request wrote no stats at all

    const res = await c.syncOk(a.bearer, { push: [e1, e2] });
    expect(res.accepted.sort()).toEqual([e1.id, e2.id].sort());
    expect(res.stats.totalXp).toBe(35);
    expect(res.stats.streakCurrent).toBe(2);
    expect(res.stats.lastActiveDay).toBe("2026-10-14");
    expect(await statsRow(a.user.id)).toMatchObject({ total_xp: 35, event_count: 2, event_bytes: utf8(p1) + utf8(p2), streak_current: 2 });

    // Pushing them again changes nothing: the recompute is idempotent, not an increment.
    const again = await c.syncOk(a.bearer, { push: [e1, e2] });
    expect(again.stats.totalXp).toBe(35);
    expect(await statsRow(a.user.id)).toMatchObject({ total_xp: 35, event_count: 2 });
  });

  it("repairs a stats row that is too low, and still counts a new event pushed in the same retry", async () => {
    const c = client();
    const a = await c.signIn();
    const stored = sessionEvent({ xp: 40, localDay: "2026-10-12" });
    await storeWithoutStats(a.user.id, stored);
    await env.DB.prepare("INSERT INTO user_stats (user_id, total_xp, event_count, event_bytes, updated_at) VALUES (?, 0, 0, 0, 'x')").bind(a.user.id).run();

    const fresh = sessionEvent({ xp: 5, localDay: "2026-10-14" });
    const res = await c.syncOk(a.bearer, { push: [stored, fresh] });
    expect(res.stats.totalXp).toBe(45);
    expect(await statsRow(a.user.id)).toMatchObject({ total_xp: 45, event_count: 2 });
  });

  it("leaves the counters alone on an ordinary push (increments, no recompute)", async () => {
    const c = client();
    const a = await c.signIn();
    const e = sessionEvent({ xp: 10 });
    await c.syncOk(a.bearer, { push: [e] });
    // A counter nudged by hand survives the next ordinary push: only a re-push of stored events recomputes.
    await env.DB.prepare("UPDATE user_stats SET total_xp = 1000 WHERE user_id = ?").bind(a.user.id).run();
    const res = await c.syncOk(a.bearer, { push: [sessionEvent({ xp: 10, localDay: "2026-10-13" })] });
    expect(res.stats.totalXp).toBe(1010);
  });
});

describe("B6: a pull cursor ahead of the log head is sent back to 0", () => {
  it("resets the cursor and says there is more, then pulls normally", async () => {
    const c = client();
    const a = await c.signIn();
    const e = sessionEvent();
    await c.syncOk(a.bearer, { push: [e], deviceId: "dev-1" });

    const ahead = await c.syncOk(a.bearer, { deviceId: "dev-2", cursor: "999999999" });
    expect(ahead.cursor).toBe("0");
    expect(ahead.hasMore).toBe(true);
    expect(ahead.pull).toEqual([]);

    const repull = await c.syncOk(a.bearer, { deviceId: "dev-2", cursor: ahead.cursor });
    expect(repull.pull).toHaveLength(1);
    expect(repull.hasMore).toBe(false);
    expect(Number(repull.cursor)).toBeGreaterThan(0);
  });

  it("does not touch an empty log or a cursor at the head", async () => {
    const c = client();
    const a = await c.signIn();
    const empty = await c.syncOk(a.bearer, { cursor: "0" });
    expect(empty.cursor).toBe("0");
    expect(empty.hasMore).toBe(false);

    await c.syncOk(a.bearer, { push: [sessionEvent()], deviceId: "dev-1" });
    const first = await c.syncOk(a.bearer, { deviceId: "dev-2", cursor: null });
    const head = await c.syncOk(a.bearer, { deviceId: "dev-2", cursor: first.cursor });
    expect(head.cursor).toBe(first.cursor);
    expect(head.hasMore).toBe(false);
  });
});

describe("B13: the pull page is cut by bytes in SQL, not by UTF-16 length", () => {
  it("counts UTF-8 bytes against the 2 MB budget and reads no more than the budget plus one event", async () => {
    const c = client();
    const a = await c.signIn();
    // 8 events of 300,000 Hebrew letters: 600,000 bytes each (2 per letter) but only 300,000 UTF-16 units.
    const pad = "ש".repeat(300_000);
    for (let i = 0; i < 8; i++) {
      await env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, local_day, xp, payload, device_id) VALUES (?, ?, 'prefs', ?, NULL, NULL, ?, 'other')")
        .bind(uuidv7(T0 + i), a.user.id, new Date(T0 + i).toISOString(), JSON.stringify({ n: i, pad }))
        .run();
    }
    const res = await c.send("POST", "/v1/sync", { deviceId: "dev-2", schemaVersion: 1, cursor: null, push: [] }, a.bearer);
    expect(res.status).toBe(200);
    const body = res.json<{ pull: { n: number }[]; hasMore: boolean; cursor: string }>();
    // 600,000 bytes each: three fit in 2 MiB (1.8 MB), the fourth would reach 2.4 MB. By UTF-16 length all seven would have gone.
    expect(body.pull.map((p) => p.n)).toEqual([0, 1, 2]);
    expect(body.hasMore).toBe(true);
    const next = (await c.send("POST", "/v1/sync", { deviceId: "dev-2", schemaVersion: 1, cursor: body.cursor, push: [] }, a.bearer)).json<{ pull: { n: number }[] }>();
    expect(next.pull.map((p) => p.n)).toEqual([3, 4, 5]);
  });

  it("always sends at least one event, even one larger than the budget", async () => {
    const c = client();
    const a = await c.signIn();
    await env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, local_day, xp, payload, device_id) VALUES (?, ?, 'prefs', ?, NULL, NULL, ?, 'other')")
      .bind(uuidv7(T0), a.user.id, new Date(T0).toISOString(), JSON.stringify({ n: 0, pad: "ש".repeat(1_000_000) }))
      .run();
    const res = await c.send("POST", "/v1/sync", { deviceId: "dev-2", schemaVersion: 1, cursor: null, push: [] }, a.bearer);
    expect(res.json<{ pull: unknown[] }>().pull).toHaveLength(1);
  });
});

describe("B2: the follower and block lists can be read to the end", () => {
  it("pages the followers by cursor, newest first, with no repeats", async () => {
    const c = client();
    const me = await person(c);
    const others = await seedUsers(205);
    await env.DB.batch(
      others.map((o, i) =>
        env.DB.prepare("INSERT INTO follows (follower_id, followee_id, status, created_at) VALUES (?, ?, 'active', ?)").bind(o.id, me.id, new Date(T0 - i * 1000).toISOString()),
      ),
    );
    const first = FollowersResponse.parse((await c.send("GET", "/v1/followers", undefined, me.bearer)).json());
    expect(first.followers).toHaveLength(200);
    expect(first.followers[0]!.id).toBe(others[0]!.id);
    expect(first.nextCursor).toBeTruthy();
    expect(JSON.stringify(first)).not.toContain("createdAt");

    const second = FollowersResponse.parse((await c.send("GET", `/v1/followers?cursor=${encodeURIComponent(first.nextCursor!)}`, undefined, me.bearer)).json());
    expect(second.followers.map((f) => f.id)).toEqual(others.slice(200).map((o) => o.id));
    expect(second.nextCursor).toBeUndefined();
  });

  it("answers a malformed cursor with 400 and a short list without a cursor", async () => {
    const c = client();
    const me = await person(c);
    expect((await c.send("GET", "/v1/followers?cursor=nope", undefined, me.bearer)).status).toBe(400);
    expect((await c.send("GET", "/v1/followers?cursor=2026-10-14T00:00:00.000Z|x'--", undefined, me.bearer)).status).toBe(400);
    const none = await c.send("GET", "/v1/followers", undefined, me.bearer);
    expect(none.json()).toEqual({ followers: [] });
  });

  it("caps blocking at the size of the block list, so every block can be undone", async () => {
    expect(MAX_BLOCKS).toBe(200);
    const c = client();
    const me = await person(c);
    const others = await seedUsers(MAX_BLOCKS);
    await env.DB.batch(others.map((o) => env.DB.prepare("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)").bind(me.id, o.id, new Date(T0).toISOString())));
    const list = (await c.send("GET", "/v1/blocks", undefined, me.bearer)).json<{ blocked: { id: string }[] }>();
    expect(list.blocked.map((b) => b.id).sort()).toEqual(others.map((o) => o.id).sort());
  });
});

describe("B3: pending follow requests", () => {
  it("refuses a request to a private account that holds the cap, as an unknown person, and still takes a repeat from someone already waiting", async () => {
    const c = client();
    const target = await person(c, { visibility: "private" });
    const queue = await seedUsers(MAX_PENDING_REQUESTS);
    await seedFollows(queue.map((q) => ({ follower: q.id, followee: target.id, status: "pending" })));
    const late = await person(c);

    const refused = await follow(c, late, target.id);
    expect(refused.status).toBe(404);
    expect(errorOf(refused).code).toBe("not_found");
    expect(await followRow(late.id, target.id)).toBeNull();
    expect(await countWhere("follows", "followee_id = ? AND status = 'pending'", target.id)).toBe(MAX_PENDING_REQUESTS);

    // One request leaves the queue: there is room again.
    await env.DB.prepare("DELETE FROM follows WHERE follower_id = ? AND followee_id = ?").bind(queue[0]!.id, target.id).run();
    const ok = await follow(c, late, target.id);
    expect(ok.status).toBe(200);
    expect(ok.json()).toEqual({ relation: "requested" });
    // Asking again while waiting is harmless even at the cap.
    expect((await follow(c, late, target.id)).json()).toEqual({ relation: "requested" });
  });

  it("does not limit follows of an open account, which need no approval", async () => {
    const c = client();
    const target = await person(c, { visibility: "followers" });
    const queue = await seedUsers(MAX_PENDING_REQUESTS);
    await seedFollows(queue.map((q) => ({ follower: q.id, followee: target.id, status: "pending" })));
    const other = await person(c);
    expect((await follow(c, other, target.id)).json()).toEqual({ relation: "following" });
  });

  it("shows every pending request to the account (up to the cap), not the newest 50", async () => {
    const c = client();
    const target = await person(c, { visibility: "private" });
    const queue = await seedUsers(120);
    await seedFollows(queue.map((q) => ({ follower: q.id, followee: target.id, status: "pending" })));
    const res = FollowingResponse.parse((await c.send("GET", "/v1/following", undefined, target.bearer)).json());
    expect(res.requests).toHaveLength(120);
  });

  it("expires requests older than the limit in the daily sweep and keeps newer ones and every active follow", async () => {
    const c = client();
    const target = await person(c, { visibility: "private" });
    const [old, fresh, edge, active] = await seedUsers(4);
    const day = (n: number) => new Date(T0 - n * DAY_MS).toISOString();
    const insert = (id: string, status: string, at: string) =>
      env.DB.prepare("INSERT INTO follows (follower_id, followee_id, status, created_at) VALUES (?, ?, ?, ?)").bind(id, target.id, status, at);
    await env.DB.batch([
      insert(old!.id, "pending", day(PENDING_REQUEST_KEEP_DAYS + 1)),
      insert(fresh!.id, "pending", day(PENDING_REQUEST_KEEP_DAYS - 1)),
      insert(edge!.id, "pending", day(PENDING_REQUEST_KEEP_DAYS)),
      insert(active!.id, "active", day(400)),
    ]);
    const deleted = await sweepFollowRequests(env, new Date(T0));
    expect(deleted).toBeGreaterThanOrEqual(1);
    expect(await followRow(old!.id, target.id)).toBeNull();
    expect(await followRow(fresh!.id, target.id)).not.toBeNull();
    expect(await followRow(edge!.id, target.id)).not.toBeNull(); // exactly at the limit: kept (strict <)
    expect(await followRow(active!.id, target.id)).not.toBeNull();
  });
});

describe("B4: nudge limits follow the server's clock, not the sender's claimed day", () => {
  const TODAY = "2026-10-14";
  const nudge = (c: C, from: { bearer: string }, body: Record<string, unknown>) =>
    c.send("POST", "/v1/nudges", { template: "wake_up", today: TODAY, ...body }, from.bearer);

  async function mutual(c: C) {
    const a = await person(c);
    const b = await person(c);
    await follow(c, a, b.id);
    await follow(c, b, a.id);
    return { a, b };
  }

  it("does not let a claimed later day nudge a friend who already studied today", async () => {
    const c = client();
    const { a, b } = await mutual(c);
    await setStats(b.id, { lastDay: TODAY });
    expect((await nudge(c, a, { userId: b.id, today: TODAY })).status).toBe(409);
    const later = await nudge(c, a, { userId: b.id, today: "2026-10-16" }); // within the 2-day drift, but the server's date is the 14th
    expect(later.status).toBe(409);
    expect(errorOf(later).code).toBe("already_active");
  });

  it("counts the one-per-friend-per-day limit by the server's UTC day, whatever day the sender claims", async () => {
    const c = client();
    const { a, b } = await mutual(c);
    expect((await nudge(c, a, { userId: b.id, today: TODAY })).status).toBe(201);
    for (const today of ["2026-10-13", "2026-10-15", "2026-10-16"]) {
      const again = await nudge(c, a, { userId: b.id, today });
      expect(again.status, today).toBe(409);
      expect(errorOf(again).code).toBe("already_nudged");
    }
  });

  it("counts the daily total by the server's UTC day, so a different claimed day per nudge gains nothing", async () => {
    const c = client();
    const a = await person(c);
    const friends = await seedUsers(MAX_NUDGES_PER_SENDER_PER_DAY + 1);
    await seedFollows(friends.flatMap((f) => [{ follower: a.id, followee: f.id }, { follower: f.id, followee: a.id }]));
    const days = ["2026-10-12", "2026-10-13", "2026-10-14", "2026-10-15", "2026-10-16"];
    for (let i = 0; i < MAX_NUDGES_PER_SENDER_PER_DAY; i++) {
      expect((await nudge(c, a, { userId: friends[i]!.id, today: days[i % days.length] })).status, `nudge ${i + 1}`).toBe(201);
    }
    const over = await nudge(c, a, { userId: friends[MAX_NUDGES_PER_SENDER_PER_DAY]!.id, today: "2026-10-12" });
    expect(over.status).toBe(429);
    expect(errorOf(over).code).toBe("nudge_limit");
  });
});

describe("B8: /v1/users/:id/summary respects searchable:false", () => {
  const summary = (c: C, who: { bearer: string }, id: string) => c.send("GET", `/v1/users/${id}/summary`, undefined, who.bearer);

  it("is a 404 for a stranger, like an unknown id, and still works for themselves", async () => {
    const c = client();
    const hidden = await person(c, { searchable: false });
    const stranger = await person(c);
    const res = await summary(c, stranger, hidden.id);
    expect(res.status).toBe(404);
    expect(errorOf(res).code).toBe("not_found");
    expect((await summary(c, hidden, hidden.id)).status).toBe(200);
    // A searchable person is still visible (locked) to a stranger.
    const open = await person(c);
    expect((await summary(c, stranger, open.id)).status).toBe(200);
  });

  it("is available once the two are related in either direction, pending or active", async () => {
    const c = client();
    const hidden = await person(c, { searchable: false });
    const iFollow = await person(c);
    const followsMe = await person(c);
    const requested = await person(c);
    const askedMe = await person(c);
    await follow(c, iFollow, hidden.id); // active (their account is open)
    await follow(c, hidden, followsMe.id);
    await env.DB.prepare("INSERT INTO follows (follower_id, followee_id, status, created_at) VALUES (?, ?, 'pending', 'x')").bind(requested.id, hidden.id).run();
    await env.DB.prepare("INSERT INTO follows (follower_id, followee_id, status, created_at) VALUES (?, ?, 'pending', 'x')").bind(hidden.id, askedMe.id).run();
    for (const who of [iFollow, followsMe, requested, askedMe]) expect((await summary(c, who, hidden.id)).status).toBe(200);
  });
});
