import { ApiError, CreateNudgeResponse, MAX_NUDGES_PER_SENDER_PER_DAY, NudgesResponse, NUDGE_RETENTION_DAYS } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { sweepNudges } from "../src/friends/sweepNudges";
import { client, clock, DAY_MS, sessionEvent, T0 } from "./helpers";
import { block, countWhere, follow, person, seedFollows, seedUsers, setStats, unfollow, type Person } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0; // Wednesday 2026-10-14, 09:00 UTC
});

const TODAY = "2026-10-14";
const NEAR_MIDNIGHT = Date.parse("2026-10-14T23:30:00.000Z");
const UNKNOWN = "0199a1b2-c3d4-7e5f-8a6b-1c2d3e4f5a6b";
type C = ReturnType<typeof client>;

const nudge = (c: C, from: Person, body: Record<string, unknown>) => c.send("POST", "/v1/nudges", { template: "wake_up", today: TODAY, ...body }, from.bearer);
const unseen = async (c: C, who: Person) => NudgesResponse.parse((await c.send("GET", "/v1/nudges", undefined, who.bearer)).json()).nudges;
const errorOf = (r: { json: <T>() => T }) => ApiError.parse(r.json()).error;

/** Two people who follow each other (both active). */
async function pair(c: C, names: [string, string] = ["Sender", "Receiver"]) {
  const a = await person(c, { name: names[0] });
  const b = await person(c, { name: names[1] });
  await follow(c, a, b.id);
  await follow(c, b, a.id);
  return { a, b };
}

describe("POST /v1/nudges and GET /v1/nudges", () => {
  it("sends a nudge between mutual friends whose recipient has not studied today, and the recipient gets it with the sender's name", async () => {
    const c = client();
    const { a, b } = await pair(c);
    await setStats(b.id, { lastDay: "2026-10-13" });
    const res = await nudge(c, a, { userId: b.id, template: "coffee" });
    expect(res.status).toBe(201);
    const { id } = CreateNudgeResponse.parse(res.json());

    const got = await unseen(c, b);
    expect(got).toEqual([
      { id, from: { id: a.id, displayName: "Sender", handle: a.user.handle, avatarUrl: a.user.avatarUrl }, template: "coffee", text: null, createdAt: new Date(T0).toISOString() },
    ]);
    // The sender sees nothing in their own list, and nothing carries XP or the email.
    expect(await unseen(c, a)).toEqual([]);
    const raw = await c.send("GET", "/v1/nudges", undefined, b.bearer);
    expect(raw.text).not.toMatch(/xp/i);
    expect(raw.text).not.toContain(a.email);
    expect(raw.headers.get("cache-control")).toBe("no-store");
  });

  it("allows a recipient without a stats row (never synced)", async () => {
    const c = client();
    const { a, b } = await pair(c);
    expect(await countWhere("user_stats", "user_id = ?", b.id)).toBe(0);
    expect((await nudge(c, a, { userId: b.id })).status).toBe(201);
  });

  it("stores a custom text trimmed, and only for the custom template", async () => {
    const c = client();
    const { a, b } = await pair(c);
    expect((await nudge(c, a, { userId: b.id, template: "custom", text: "  יאללה, בוא ללמוד  " })).status).toBe(201);
    expect(await unseen(c, b)).toMatchObject([{ template: "custom", text: "יאללה, בוא ללמוד" }]);
    // A fixed template never stores text.
    const { a: a2, b: b2 } = await pair(c);
    await nudge(c, a2, { userId: b2.id, template: "streak" });
    expect(await unseen(c, b2)).toMatchObject([{ template: "streak", text: null }]);
  });

  it("answers 404 for oneself, an unknown id, a one-way follow, a pending back-follow, and either direction of a block, all the same", async () => {
    const c = client();
    const a = await person(c, { name: "A" });
    const oneWay = await person(c, { name: "One way" });
    const theyFollowOnly = await person(c, { name: "Reverse" });
    const pendingBack = await person(c, { name: "Pending", visibility: "private" });
    const blockedByMe = await person(c, { name: "BlockedByMe" });
    const blocksMe = await person(c, { name: "BlocksMe" });
    await follow(c, a, oneWay.id);
    await follow(c, theyFollowOnly, a.id);
    await follow(c, pendingBack, a.id); // pendingBack follows a (active) ...
    await follow(c, a, pendingBack.id); // ... and a's follow of the private account waits for approval
    await follow(c, a, blockedByMe.id);
    await follow(c, blockedByMe, a.id);
    await follow(c, a, blocksMe.id);
    await follow(c, blocksMe, a.id);
    await block(c, a, blockedByMe.id);
    await block(c, blocksMe, a.id);

    const bodies = new Set<string>();
    for (const target of [a.id, UNKNOWN, oneWay.id, theyFollowOnly.id, pendingBack.id, blockedByMe.id, blocksMe.id]) {
      const res = await nudge(c, a, { userId: target });
      expect(res.status, target).toBe(404);
      expect(errorOf(res).code).toBe("not_found");
      bodies.add(res.text);
    }
    expect(bodies.size).toBe(1); // the same body for every refusal that is about the other person
    expect(await countWhere("nudges", "from_id = ?", a.id)).toBe(0);
  });

  it("stops working when either side unfollows, and a block hides what was already sent", async () => {
    const c = client();
    const { a, b } = await pair(c);
    await unfollow(c, b, a.id);
    expect((await nudge(c, a, { userId: b.id })).status).toBe(404);
    await follow(c, b, a.id);
    expect((await nudge(c, a, { userId: b.id })).status).toBe(201);
    expect(await unseen(c, b)).toHaveLength(1);
    await block(c, b, a.id);
    expect(await unseen(c, b)).toEqual([]);
  });

  it("refuses with 409 already_active when the recipient studied today (the sender's day) or later, and allows the day before", async () => {
    const c = client();
    const { a, b } = await pair(c);
    await setStats(b.id, { lastDay: TODAY });
    let res = await nudge(c, a, { userId: b.id });
    expect(res.status).toBe(409);
    expect(errorOf(res)).toMatchObject({ code: "already_active" });
    await setStats(b.id, { lastDay: "2026-10-15" }); // the recipient is a time zone ahead
    expect((await nudge(c, a, { userId: b.id })).status).toBe(409);
    await setStats(b.id, { lastDay: "2026-10-13" });
    res = await nudge(c, a, { userId: b.id });
    expect(res.status).toBe(201);
  });

  it("learns that the recipient studied from a real sync", async () => {
    const c = client();
    const { a, b } = await pair(c);
    await c.syncOk(b.bearer, { push: [sessionEvent({ localDay: TODAY })] });
    expect(errorOf(await nudge(c, a, { userId: b.id })).code).toBe("already_active");
  });

  it("allows one nudge per pair per day: 409 already_nudged, but the next (server) day, another sender and another recipient are fine", async () => {
    clock.ms = NEAR_MIDNIGHT; // 23:30 UTC: 45 minutes later it is the next UTC day, and the 1-hour access tokens still work
    const c = client();
    const { a, b } = await pair(c);
    const other = await person(c, { name: "Other" });
    await follow(c, a, other.id);
    await follow(c, other, a.id);
    expect((await nudge(c, a, { userId: b.id })).status).toBe(201);
    const again = await nudge(c, a, { userId: b.id, template: "alone" });
    expect(again.status).toBe(409);
    expect(errorOf(again)).toMatchObject({ code: "already_nudged" });
    expect((await nudge(c, a, { userId: other.id })).status).toBe(201); // another recipient
    expect((await nudge(c, b, { userId: a.id })).status).toBe(201); // the other direction is its own pair
    // The sender's own claim of a new day does not start over (B4); the server's day changing does.
    expect((await nudge(c, a, { userId: b.id, today: "2026-10-15" })).status).toBe(409);
    clock.ms += 45 * 60_000;
    expect((await nudge(c, a, { userId: b.id, today: "2026-10-15" })).status).toBe(201);
    expect(await countWhere("nudges", "from_id = ? AND to_id = ?", a.id, b.id)).toBe(2);
  });

  it(`allows ${MAX_NUDGES_PER_SENDER_PER_DAY} nudges a sender a day, then 429 nudge_limit; the next (server) day starts over`, async () => {
    clock.ms = NEAR_MIDNIGHT;
    const c = client();
    const sender = await person(c, { name: "Busy" });
    const friends = await seedUsers(MAX_NUDGES_PER_SENDER_PER_DAY + 1, { handlePrefix: "nf" });
    await seedFollows(friends.flatMap((f) => [{ follower: sender.id, followee: f.id }, { follower: f.id, followee: sender.id }]));
    for (const f of friends.slice(0, MAX_NUDGES_PER_SENDER_PER_DAY)) expect((await nudge(c, sender, { userId: f.id })).status, f.id).toBe(201);
    const last = friends[MAX_NUDGES_PER_SENDER_PER_DAY]!;
    const res = await nudge(c, sender, { userId: last.id });
    expect(res.status).toBe(429);
    expect(errorOf(res)).toMatchObject({ code: "nudge_limit" });
    expect((await nudge(c, sender, { userId: last.id, today: "2026-10-15" })).status).toBe(429); // claiming a new day gains nothing
    clock.ms += 45 * 60_000;
    expect((await nudge(c, sender, { userId: last.id, today: "2026-10-15" })).status).toBe(201);
  });

  it("rejects a malformed body with 400: custom without text, text on a fixed template, a newline, 81 characters, an unknown template, a bad day or id", async () => {
    const c = client();
    const { a, b } = await pair(c);
    const bad: Record<string, unknown>[] = [
      { userId: b.id, template: "custom" },
      { userId: b.id, template: "wake_up", text: "hi" },
      { userId: b.id, template: "custom", text: "two\nlines" },
      { userId: b.id, template: "custom", text: "x".repeat(81) },
      { userId: b.id, template: "custom", text: "   " },
      { userId: b.id, template: "shout" },
      { userId: b.id, today: "14/10/2026" },
      { userId: "not-an-id" },
    ];
    for (const body of bad) {
      const res = await nudge(c, a, body);
      expect(res.status, JSON.stringify(body)).toBe(400);
    }
    expect((await c.send("POST", "/v1/nudges", { template: "wake_up", today: TODAY }, a.bearer)).status).toBe(400); // no userId
    expect((await nudge(c, a, { userId: b.id, template: "custom", text: "x".repeat(80) })).status).toBe(201);
    expect(await countWhere("nudges", "from_id = ?", a.id)).toBe(1);
  });

  it("refuses a `today` more than 2 days from the server's UTC date, before any other rule, and accepts it within 2 days", async () => {
    const c = client();
    const { a, b } = await pair(c);
    for (const today of ["2030-01-01", "2026-10-17", "2026-10-11", "2020-01-01"]) {
      const res = await nudge(c, a, { userId: b.id, today });
      expect(res.status, today).toBe(400);
      expect(errorOf(res).code).toBe("bad_local_day");
    }
    // Checked before the 404s too: the answer does not depend on the other person.
    expect(errorOf(await nudge(c, a, { userId: UNKNOWN, today: "2030-01-01" })).code).toBe("bad_local_day");
    expect(await countWhere("nudges", "from_id = ?", a.id)).toBe(0);
    for (const today of ["2026-10-13", "2026-10-15"]) {
      const other = await person(c, { name: "Other" });
      await follow(c, a, other.id);
      await follow(c, other, a.id);
      expect((await nudge(c, a, { userId: other.id, today })).status, today).toBe(201);
    }
  });

  it("accepts the edges, 2 days either way", async () => {
    const c = client();
    for (const today of ["2026-10-12", "2026-10-16"]) {
      const { a, b } = await pair(c);
      expect((await nudge(c, a, { userId: b.id, today })).status, today).toBe(201);
    }
  });

  it("needs a token on all three endpoints", async () => {
    const c = client();
    for (const [method, path] of [["POST", "/v1/nudges"], ["GET", "/v1/nudges"], ["POST", "/v1/nudges/seen"]] as const) {
      expect((await c.call(path, { method })).status, path).toBe(401);
    }
  });

  it("lists the newest 20 unseen nudges, newest first, and leaves out senders in a block with the caller", async () => {
    const c = client();
    const me = await person(c, { name: "Me" });
    const senders = await seedUsers(22, { handlePrefix: "sn" });
    await seedFollows(senders.flatMap((s) => [{ follower: s.id, followee: me.id }, { follower: me.id, followee: s.id }]));
    for (const [i, s] of senders.entries()) {
      await env.DB.prepare("INSERT INTO nudges (id, from_id, to_id, template, text, sender_day, created_at) VALUES (?, ?, ?, 'wake_up', NULL, ?, ?)")
        .bind(`n${String(i).padStart(2, "0")}`, s.id, me.id, TODAY, new Date(T0 - (100 - i) * 1000).toISOString())
        .run();
    }
    const got = await unseen(c, me);
    expect(got).toHaveLength(20);
    expect(got[0]!.id).toBe("n21");
    expect(got[19]!.id).toBe("n02");

    await c.send("POST", `/v1/blocks/${senders[21]!.id}`, undefined, me.bearer);
    expect((await unseen(c, me)).map((n) => n.id)[0]).toBe("n20");
  });
});

describe("POST /v1/nudges/seen", () => {
  it("hides the caller's nudges from the list, ignores other people's ids and unknown ids, and answers 204", async () => {
    const c = client();
    const { a, b } = await pair(c);
    const other = await person(c, { name: "Other" });
    await follow(c, a, other.id);
    await follow(c, other, a.id);
    const mine = CreateNudgeResponse.parse((await nudge(c, a, { userId: b.id })).json()).id;
    const theirs = CreateNudgeResponse.parse((await nudge(c, a, { userId: other.id })).json()).id;

    // b tries to mark other's nudge, and a made-up one: neither changes anything.
    expect((await c.send("POST", "/v1/nudges/seen", { ids: [theirs, "nope"] }, b.bearer)).status).toBe(204);
    expect((await unseen(c, other)).map((n) => n.id)).toEqual([theirs]);
    expect((await unseen(c, b)).map((n) => n.id)).toEqual([mine]);

    expect((await c.send("POST", "/v1/nudges/seen", { ids: [mine, theirs] }, b.bearer)).status).toBe(204);
    expect(await unseen(c, b)).toEqual([]);
    expect((await unseen(c, other)).map((n) => n.id)).toEqual([theirs]);
    expect(await countWhere("nudges", "seen_at IS NOT NULL")).toBe(1);

    // Marking again keeps the first time.
    clock.ms = T0 + 60_000;
    await c.send("POST", "/v1/nudges/seen", { ids: [mine] }, b.bearer);
    const row = await env.DB.prepare("SELECT seen_at FROM nudges WHERE id = ?").bind(mine).first<{ seen_at: string }>();
    expect(row?.seen_at).toBe(new Date(T0).toISOString());
  });

  it("rejects an empty list, more than 50 ids, and a body that is not that", async () => {
    const c = client();
    const me = await person(c);
    for (const body of [{ ids: [] }, { ids: Array.from({ length: 51 }, (_, i) => `n${i}`) }, {}, { ids: [1] }]) {
      expect((await c.send("POST", "/v1/nudges/seen", body, me.bearer)).status, JSON.stringify(body)).toBe(400);
    }
    expect((await c.send("POST", "/v1/nudges/seen", { ids: Array.from({ length: 50 }, (_, i) => `n${i}`) }, me.bearer)).status).toBe(204);
  });
});

describe("sweepNudges", () => {
  it("deletes nudges sent more than 7 days ago, seen or not, and keeps newer ones", async () => {
    expect(NUDGE_RETENTION_DAYS).toBe(7);
    const c = client();
    const { a, b } = await pair(c);
    const now = T0 + 3 * DAY_MS; // the other tests' nudges (sent at T0) are 3 days old: kept
    const insert = (id: string, createdAt: number, seen: boolean) =>
      env.DB.prepare("INSERT INTO nudges (id, from_id, to_id, template, sender_day, created_at, seen_at) VALUES (?, ?, ?, 'coffee', '2026-10-01', ?, ?)").bind(
        id,
        a.id,
        b.id,
        new Date(createdAt).toISOString(),
        seen ? "x" : null,
      );
    await env.DB.batch([
      insert("old-unseen", now - 8 * DAY_MS, false),
      insert("old-seen", now - 30 * DAY_MS, true),
      insert("just-over", now - 7 * DAY_MS - 1000, false),
      insert("exactly-7", now - 7 * DAY_MS, false),
      insert("recent", now - 2 * DAY_MS, false),
      insert("fresh", now - 1000, true),
    ]);
    expect(await sweepNudges(env, new Date(now))).toBe(3);
    const { results } = await env.DB.prepare("SELECT id FROM nudges WHERE from_id = ? AND sender_day = '2026-10-01' ORDER BY id").bind(a.id).all<{ id: string }>();
    expect(results.map((r) => r.id)).toEqual(["exactly-7", "fresh", "recent"]);
    expect(await sweepNudges(env, new Date(now))).toBe(0);
  });

  it("is deleted with the user (cascade), on either side", async () => {
    const c = client();
    const { a, b } = await pair(c);
    await nudge(c, a, { userId: b.id });
    await env.DB.prepare("DELETE FROM users WHERE id = ?").bind(a.id).run();
    expect(await countWhere("nudges", "to_id = ?", b.id)).toBe(0);
  });
});
