import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { client, clock, makeApp, meterD1, T0, testEnv } from "./helpers";
import { follow, person, seedFollows, seedUsers } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0;
});

/** Same app and clock, but every D1 call goes through the meter. The person signs in on an unmetered client. */
const metered = () => {
  const meter = meterD1(env.DB);
  return { meter, c: client(makeApp(), testEnv({ DB: meter.binding })) };
};

describe("D1 cost of the friends endpoints (free tier: 5M rows read and 100k rows written a day)", () => {
  it("GET /v1/following with 50 friends, 3 requests and 20 followers stays under 200 rows", async () => {
    const setup = client();
    const me = await person(setup, { visibility: "private" });
    const friends = await seedUsers(50, { stats: true });
    const askers = await seedUsers(3);
    const followers = await seedUsers(20);
    await seedFollows([
      ...friends.map((f) => ({ follower: me.id, followee: f.id })),
      ...askers.map((f) => ({ follower: f.id, followee: me.id, status: "pending" as const })),
      ...followers.map((f) => ({ follower: f.id, followee: me.id })),
    ]);

    const { meter, c } = metered();
    meter.reset();
    const res = await c.send("GET", "/v1/following", undefined, me.bearer);
    expect(res.status).toBe(200);
    const body = res.json<any>();
    expect(body.following).toHaveLength(50);
    expect(body.requests).toHaveLength(3);
    expect(body.followersCount).toBe(20);
    console.log("GET /v1/following (50 friends):", JSON.stringify(meter.total));
    // 3 reads per friend (follow row, user, stats) + 1 per follower counted + 2 per request + the gate: about 180.
    expect(meter.total.rowsRead).toBeLessThanOrEqual(200);
    expect(meter.total.rowsWritten).toBe(0);
    expect(meter.total.calls).toBe(2); // the gate's session check, then the one batch
  });

  it("GET /v1/following with nothing in it is just the gate and an empty batch", async () => {
    const setup = client();
    const me = await person(setup);
    const { meter, c } = metered();
    meter.reset();
    expect((await c.send("GET", "/v1/following", undefined, me.bearer)).status).toBe(200);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(5);
    expect(meter.total.calls).toBe(2);
  });

  it("GET /v1/following stays bounded for the biggest account: 200 friends, 1000+ followers", async () => {
    const setup = client();
    const me = await person(setup);
    const friends = await seedUsers(200, { stats: true });
    const followers = await seedUsers(1100);
    await seedFollows([
      ...friends.map((f) => ({ follower: me.id, followee: f.id })),
      ...followers.map((f) => ({ follower: f.id, followee: me.id })),
    ]);
    const { meter, c } = metered();
    meter.reset();
    const res = await c.send("GET", "/v1/following", undefined, me.bearer);
    expect(res.json<any>().following).toHaveLength(200);
    expect(res.json<any>().followersCount).toBe(1000); // capped, so the count never reads more than 1000 index entries
    console.log("GET /v1/following (200 friends, 1100 followers):", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(200 * 3 + 1000 + 50); // friends x3, the follower count stops at 1000
  });

  it("GET /v1/followers reads two rows per follower (the follow entry and the user)", async () => {
    const setup = client();
    const me = await person(setup);
    const followers = await seedUsers(50);
    await seedFollows(followers.map((f) => ({ follower: f.id, followee: me.id })));
    const { meter, c } = metered();
    meter.reset();
    const res = await c.send("GET", "/v1/followers", undefined, me.bearer);
    expect(res.json<any>().followers).toHaveLength(50);
    console.log("GET /v1/followers (50):", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(50 * 2 + 5);
    expect(meter.total.calls).toBe(2);
  });

  it("GET /v1/users/search stops at the limit however many handles share the prefix", async () => {
    const setup = client();
    const me = await person(setup);
    await seedUsers(400, { handlePrefix: "crowd" });
    const { meter, c } = metered();
    meter.reset();
    const res = await c.send("GET", "/v1/users/search?handle=crowd", undefined, me.bearer);
    expect(res.json<any>().users).toHaveLength(10);
    console.log("GET /v1/users/search (400 matches):", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(10 * 2 + 5); // about one per result: the scan stops at the limit
    expect(meter.total.calls).toBe(2);
    meter.reset();
    await c.send("GET", "/v1/users/search?handle=nobody_here", undefined, me.bearer);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(3);
    // 3 and 4 characters look up the exact handle only: one seek, no range scan, so a short probe never reads a crowd.
    meter.reset();
    const short = await c.send("GET", "/v1/users/search?handle=cro", undefined, me.bearer);
    expect(short.json<any>().users).toEqual([]);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(3);
    expect(meter.total.calls).toBe(2); // the gate and the one query
  });

  it("DELETE /v1/invites writes the code's rows and nothing else; the next POST writes the new ones", async () => {
    const setup = client();
    const me = await person(setup);
    await setup.send("POST", "/v1/invites", undefined, me.bearer);
    const { meter, c } = metered();
    meter.reset();
    expect((await c.send("DELETE", "/v1/invites", undefined, me.bearer)).status).toBe(204);
    console.log("DELETE /v1/invites:", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(2); // the row and its user_id index entry (WITHOUT ROWID, code is the key)
    expect(meter.total.calls).toBe(2);
    meter.reset();
    expect((await c.send("DELETE", "/v1/invites", undefined, me.bearer)).status).toBe(204);
    expect(meter.total.rowsWritten).toBe(0); // nothing to delete
  });

  it("POST /v1/reports with the 24 hour cap in the INSERT: a stored report is still 3 rows written, a refused one writes none", async () => {
    const setup = client();
    const me = await person(setup);
    const target = await person(setup);
    const { meter, c } = metered();
    meter.reset();
    expect((await c.send("POST", "/v1/reports", { userId: target.id, reason: "other" }, me.bearer)).status).toBe(204);
    console.log("POST /v1/reports:", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(3);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(8); // the gate, the target, and the reporter's reports of the last day (at most 5 entries)
    expect(meter.total.calls).toBe(2);
    for (let i = 0; i < 4; i++) await c.send("POST", "/v1/reports", { userId: target.id, reason: "other" }, me.bearer);
    // The sixth (a second app instance has no in-memory count, the database does): 429, nothing written.
    const { meter: m2, c: c2 } = metered();
    m2.reset();
    expect((await c2.send("POST", "/v1/reports", { userId: target.id, reason: "other" }, me.bearer)).status).toBe(429);
    expect(m2.total.rowsWritten).toBe(0);
    expect(m2.total.rowsRead).toBeLessThanOrEqual(16);
    expect(m2.total.calls).toBe(3); // the gate, the refused insert, the count that tells the limit from an unknown id
  });

  it("GET /v1/users/:id/summary is a few rows", async () => {
    const setup = client();
    const me = await person(setup);
    const [friend] = await seedUsers(1, { stats: true });
    await seedFollows([{ follower: me.id, followee: friend!.id }]);
    const { meter, c } = metered();
    meter.reset();
    expect((await c.send("GET", `/v1/users/${friend!.id}/summary`, undefined, me.bearer)).json<any>().locked).toBe(false);
    console.log("GET /v1/users/:id/summary:", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(12);
    expect(meter.total.calls).toBe(2);
  });

  it("follow, unfollow, block and unblock cost a handful of rows", async () => {
    const setup = client();
    const me = await person(setup);
    const [a, b] = await seedUsers(2);
    const { meter, c } = metered();

    meter.reset();
    expect((await c.send("POST", `/v1/follows/${a!.id}`, undefined, me.bearer)).status).toBe(200);
    console.log("POST /v1/follows/:id (new):", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(2); // the follow row and its index entry
    expect(meter.total.rowsRead).toBeLessThanOrEqual(15);
    expect(meter.total.calls).toBe(2);

    meter.reset();
    await c.send("POST", `/v1/follows/${a!.id}`, undefined, me.bearer); // a repeat
    console.log("POST /v1/follows/:id (repeat):", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBe(0);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(20);

    meter.reset();
    expect((await c.send("DELETE", `/v1/follows/${a!.id}`, undefined, me.bearer)).status).toBe(204);
    console.log("DELETE /v1/follows/:id:", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(2);
    expect(meter.total.calls).toBe(2);

    meter.reset();
    expect((await c.send("POST", `/v1/blocks/${b!.id}`, undefined, me.bearer)).status).toBe(204);
    console.log("POST /v1/blocks/:id:", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(2);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(10);
    expect(meter.total.calls).toBe(2);

    meter.reset();
    expect((await c.send("DELETE", `/v1/blocks/${b!.id}`, undefined, me.bearer)).status).toBe(204);
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(2);
  });

  it("invite create, lookup and accept are a handful of rows", async () => {
    const setup = client();
    const inviter = await person(setup);
    const me = await person(setup);
    const { meter, c } = metered();

    meter.reset();
    const code = (await c.send("POST", "/v1/invites", undefined, inviter.bearer)).json<any>().code;
    console.log("POST /v1/invites (new):", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(2);
    meter.reset();
    await c.send("POST", "/v1/invites", undefined, inviter.bearer);
    expect(meter.total.rowsWritten).toBe(0);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(5);

    meter.reset();
    expect((await c.send("GET", `/v1/invites/${code}`, undefined, me.bearer)).status).toBe(200);
    console.log("GET /v1/invites/:code:", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(12);

    meter.reset();
    expect((await c.send("POST", `/v1/invites/${code}/accept`, undefined, me.bearer)).status).toBe(200);
    console.log("POST /v1/invites/:code/accept:", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(2);
    expect(meter.total.rowsRead).toBeLessThanOrEqual(15);

    // The public landing page: no gate, one lookup.
    meter.reset();
    expect((await c.call(`/i/${code}`)).status).toBe(200);
    console.log("GET /i/:code:", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(4);
    expect(meter.total.calls).toBe(1);
  });

  it("report and handle change are a few rows written", async () => {
    const setup = client();
    const me = await person(setup);
    const other = await person(setup);
    const { meter, c } = metered();
    meter.reset();
    expect((await c.send("POST", "/v1/reports", { userId: other.id, reason: "other" }, me.bearer)).status).toBe(204);
    console.log("POST /v1/reports:", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(4); // the row and its two indexes
    meter.reset();
    expect((await c.send("PATCH", "/v1/me", { handle: "cost_check_h" }, me.bearer)).status).toBe(200);
    console.log("PATCH /v1/me (handle):", JSON.stringify(meter.total));
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(6);
    expect(meter.total.calls).toBe(2);
  });
  it("nudges: a send is a few reads and one row (plus its two index entries) written; the unseen list is an indexed read", async () => {
    const setup = client();
    const a = await person(setup);
    const b = await person(setup);
    await follow(setup, a, b.id);
    await follow(setup, b, a.id);
    const { meter, c } = metered();
    meter.reset();
    const res = await c.send("POST", "/v1/nudges", { userId: b.id, template: "wake_up", today: "2026-10-14" }, a.bearer);
    expect(res.status).toBe(201);
    console.log("POST /v1/nudges:", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(4);
    expect(meter.total.rowsWritten).toBeLessThanOrEqual(4); // the row and its two indexes (the text primary key is its own entry)
    expect(meter.total.calls).toBe(4); // the gate, the target, the sender's count, the insert

    meter.reset();
    const list = await c.send("GET", "/v1/nudges", undefined, b.bearer);
    expect(list.json<any>().nudges).toHaveLength(1);
    console.log("GET /v1/nudges:", JSON.stringify(meter.total));
    expect(meter.total.rowsRead).toBeLessThanOrEqual(4);
    expect(meter.total.rowsWritten).toBe(0);
    expect(meter.total.calls).toBe(2);
  });
});
