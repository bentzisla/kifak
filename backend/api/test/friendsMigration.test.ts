import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { client, clock, makeApp, T0, testEnv } from "./helpers";
import { block, follow, person, plansOf, recordD1, seedFollows, seedUsers } from "./friendsHelpers";

beforeEach(() => {
  clock.ms = T0;
});

const run = (sql: string, ...binds: unknown[]) => env.DB.prepare(sql).bind(...binds).run();
const count = async (sql: string, ...binds: unknown[]) => (await env.DB.prepare(sql).bind(...binds).first<{ n: number }>())?.n ?? 0;
const addUser = (id: string, extra = "") =>
  run(`INSERT INTO users (id, email, display_name, created_at${extra ? ", handle" : ""}) VALUES (?, ?, ?, 'x'${extra ? ", ?" : ""})`, ...[id, `${id}@example.com`, id, ...(extra ? [extra] : [])]);

describe("0003_friends: constraints", () => {
  it("only allows a follow between two existing, different people with a known status", async () => {
    await addUser("m-a");
    await addUser("m-b");
    const ins = (a: string, b: string, status: string) => run("INSERT INTO follows (follower_id, followee_id, status, created_at) VALUES (?, ?, ?, 'x')", a, b, status);
    await ins("m-a", "m-b", "active");
    await expect(ins("m-a", "m-b", "active")).rejects.toThrow(/UNIQUE|PRIMARY/i); // one row per pair
    await expect(ins("m-b", "m-a", "maybe")).rejects.toThrow(/CHECK/i);
    await expect(ins("m-a", "m-a", "active")).rejects.toThrow(/CHECK/i);
    await expect(ins("m-a", "nobody", "active")).rejects.toThrow(/FOREIGN KEY/i);
    await expect(ins("nobody", "m-a", "active")).rejects.toThrow(/FOREIGN KEY/i);
    await ins("m-b", "m-a", "pending"); // the other direction is a different row
  });

  it("only allows blocks, invite codes and reports of existing people, one code per person", async () => {
    await addUser("c-a");
    await addUser("c-b");
    const block = (a: string, b: string) => run("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, 'x')", a, b);
    await block("c-a", "c-b");
    await expect(block("c-a", "c-b")).rejects.toThrow(/UNIQUE|PRIMARY/i);
    await expect(block("c-a", "c-a")).rejects.toThrow(/CHECK/i);
    await expect(block("c-a", "nobody")).rejects.toThrow(/FOREIGN KEY/i);

    await run("INSERT INTO invite_codes (code, user_id, created_at) VALUES ('AAAAAAAAAA', 'c-a', 'x')");
    await expect(run("INSERT INTO invite_codes (code, user_id, created_at) VALUES ('BBBBBBBBBB', 'c-a', 'x')")).rejects.toThrow(/UNIQUE/i); // one per user
    await expect(run("INSERT INTO invite_codes (code, user_id, created_at) VALUES ('AAAAAAAAAA', 'c-b', 'x')")).rejects.toThrow(/UNIQUE|PRIMARY/i); // a code is one user's
    await expect(run("INSERT INTO invite_codes (code, user_id, created_at) VALUES ('CCCCCCCCCC', 'nobody', 'x')")).rejects.toThrow(/FOREIGN KEY/i);

    const report = (reason: string, target = "c-b") => run("INSERT INTO reports (reporter_id, target_id, reason, created_at) VALUES ('c-a', ?, ?, 'x')", target, reason);
    await report("handle");
    await report("name");
    await report("other");
    await expect(report("spam")).rejects.toThrow(/CHECK/i);
    await expect(report("other", "nobody")).rejects.toThrow(/FOREIGN KEY/i);
  });

  it("deletes the rows of a deleted user on both sides of every friends table", async () => {
    for (const id of ["d-a", "d-b", "d-c"]) await addUser(id);
    await run("INSERT INTO follows (follower_id, followee_id, status, created_at) VALUES ('d-a', 'd-b', 'active', 'x'), ('d-b', 'd-a', 'pending', 'x'), ('d-b', 'd-c', 'active', 'x')");
    await run("INSERT INTO blocks (blocker_id, blocked_id, created_at) VALUES ('d-a', 'd-b', 'x'), ('d-c', 'd-a', 'x'), ('d-b', 'd-c', 'x')");
    await run("INSERT INTO invite_codes (code, user_id, created_at) VALUES ('DDDDDDDDDD', 'd-a', 'x'), ('EEEEEEEEEE', 'd-b', 'x')");
    await run("INSERT INTO reports (reporter_id, target_id, reason, created_at) VALUES ('d-a', 'd-b', 'other', 'x'), ('d-c', 'd-a', 'other', 'x'), ('d-b', 'd-c', 'other', 'x')");

    await run("DELETE FROM users WHERE id = 'd-a'");
    expect(await count("SELECT COUNT(*) AS n FROM follows WHERE 'd-a' IN (follower_id, followee_id)")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM blocks WHERE 'd-a' IN (blocker_id, blocked_id)")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM invite_codes WHERE user_id = 'd-a'")).toBe(0);
    expect(await count("SELECT COUNT(*) AS n FROM reports WHERE 'd-a' IN (reporter_id, target_id)")).toBe(0);
    // The rest is still there.
    expect(await count("SELECT COUNT(*) AS n FROM follows WHERE follower_id = 'd-b' AND followee_id = 'd-c'")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM blocks WHERE blocker_id = 'd-b'")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM invite_codes WHERE user_id = 'd-b'")).toBe(1);
    expect(await count("SELECT COUNT(*) AS n FROM reports WHERE reporter_id = 'd-b'")).toBe(1);

    // Deleting the rest leaves nothing of theirs either.
    await run("DELETE FROM users WHERE id IN ('d-b', 'd-c')");
    for (const [table, columns] of [["follows", "follower_id, followee_id"], ["blocks", "blocker_id, blocked_id"], ["reports", "reporter_id, target_id"]] as const) {
      expect(await count(`SELECT COUNT(*) AS n FROM ${table} WHERE ${columns.split(", ").map((c) => `${c} IN ('d-a', 'd-b', 'd-c')`).join(" OR ")}`), table).toBe(0);
    }
    expect(await count("SELECT COUNT(*) AS n FROM invite_codes WHERE user_id IN ('d-a', 'd-b', 'd-c')")).toBe(0);
  });

  it("keeps handles unique ignoring case, and lets any number of people have none", async () => {
    await addUser("h-1", "Mixed_Case");
    await expect(addUser("h-2", "mixed_case")).rejects.toThrow(/UNIQUE/i);
    await expect(addUser("h-3", "MIXED_CASE")).rejects.toThrow(/UNIQUE/i);
    await addUser("h-4");
    await addUser("h-5");
  });
});

describe("0003_friends: the week mask of learners who already have stats", () => {
  it("is filled from their stored sessions, one bit per day of the stored week", async () => {
    const backfill = env.TEST_MIGRATIONS.find((m) => m.name.includes("0003_friends"))!.queries.find((q) => /^\s*UPDATE user_stats/i.test(q))!;
    expect(backfill).toBeTruthy();

    // The state before the migration: stats with week_start and a zero mask, and sessions in the log.
    for (const id of ["b-active", "b-idle", "b-nostats", "b-unsynced"]) await addUser(id);
    const stats = (id: string, weekStart: string | null) =>
      run("INSERT INTO user_stats (user_id, week_start, updated_at) VALUES (?, ?, 'x')", id, weekStart);
    await stats("b-active", "2026-10-11");
    await stats("b-idle", "2026-10-11");
    await stats("b-unsynced", null);
    const session = (id: string, user: string, day: string) =>
      run("INSERT INTO events (id, user_id, type, created_at, local_day, xp, payload) VALUES (?, ?, 'session', 'x', ?, 1, '{}')", id, user, day);
    let n = 0;
    for (const day of ["2026-10-10", "2026-10-11", "2026-10-13", "2026-10-14", "2026-10-14", "2026-10-17", "2026-10-18"]) await session(`bf-${n++}`, "b-active", day);
    await session("bf-other", "b-unsynced", "2026-10-12");
    await run("INSERT INTO events (id, user_id, type, created_at, payload) VALUES ('bf-prefs', 'b-active', 'prefs', 'x', '{}')"); // not a session: no local_day

    await env.DB.prepare(backfill).run();
    const mask = async (id: string) => (await env.DB.prepare("SELECT week_days_mask AS m FROM user_stats WHERE user_id = ?").bind(id).first<{ m: number }>())?.m;
    // Sun 11 (bit 0), Tue 13 (bit 2), Wed 14 (bit 3, two sessions), Sat 17 (bit 6); Sat 10 and Sun 18 are other weeks.
    expect(await mask("b-active")).toBe(0b1001101);
    expect(await mask("b-idle")).toBe(0);
    expect(await mask("b-unsynced")).toBe(0); // no week_start yet: left alone
    // Running it twice gives the same answer.
    await env.DB.prepare(backfill).run();
    expect(await mask("b-active")).toBe(0b1001101);
  });
});

describe("query plans of the friends endpoints (rows read are billed by D1, so no table scans)", () => {
  it("serves every statement from an index", async () => {
    const setup = client();
    const me = await person(setup, { visibility: "private" });
    const friend = await person(setup, { handle: "plan_friend" });
    const [other] = await seedUsers(1, { handlePrefix: "plan_other" });
    await follow(setup, me, friend.id);
    await seedFollows([{ follower: other!.id, followee: me.id, status: "pending" }]);
    await block(setup, me, friend.id);

    const rec = recordD1(env.DB);
    const c = client(makeApp(), testEnv({ DB: rec.binding }));
    const get = (path: string) => c.send("GET", path, undefined, me.bearer);
    const post = (path: string, body?: unknown) => c.send("POST", path, body, me.bearer);
    const code = (await post("/v1/invites")).json<any>().code;
    for (const path of [
      "/v1/following", "/v1/followers", "/v1/blocks", "/v1/users/search?handle=plan_", "/v1/users/search?handle=plan_other0",
      `/v1/users/${other!.id}/summary`, `/v1/invites/${code}`,
    ]) expect((await get(path)).status, path).toBe(200);
    await post(`/v1/follows/${other!.id}`);
    await post(`/v1/follows/${other!.id}`);
    await post(`/v1/blocks/${other!.id}`);
    await post(`/v1/invites/${code}/accept`);
    await post("/v1/reports", { userId: other!.id, reason: "other" });
    await c.send("DELETE", `/v1/followers/${other!.id}`, undefined, me.bearer);
    await c.send("POST", `/v1/followers/${other!.id}/approve`, undefined, me.bearer);

    const plans = await plansOf(rec.log);
    expect(plans.length).toBeGreaterThan(15);
    for (const { sql, plan } of plans) {
      for (const line of plan) {
        expect(line, sql).not.toMatch(/^SCAN (users|follows|blocks|user_stats|invite_codes|reports|events|auth_sessions)\b/);
      }
    }

    const planOf = (needle: RegExp) => plans.find((p) => needle.test(p.sql))!.plan.join(" | ");
    // The friends list: follows by primary key, users and stats by their keys, no sort (it is done in code).
    const friends = planOf(/from "follows" inner join "users" on "users"."id" = "follows"."followee_id"/);
    expect(friends).toContain("SEARCH follows USING PRIMARY KEY (follower_id=?)");
    expect(friends).toContain("SEARCH users USING INDEX sqlite_autoindex_users_1 (id=?)");
    expect(friends).toContain("SEARCH user_stats USING INDEX sqlite_autoindex_user_stats_1 (user_id=?)");
    expect(friends).not.toContain("TEMP B-TREE");
    // Followers and requests: the followee index, in its own order (no sort).
    for (const p of plans.filter((p) => /from "follows" inner join "users" on "users"."id" = "follows"."follower_id"/.test(p.sql))) {
      expect(p.plan.join(" | "), p.sql).toContain("USING COVERING INDEX idx_follows_followee");
      expect(p.plan.join(" | "), p.sql).not.toContain("TEMP B-TREE");
    }
    // The follower count never touches the table.
    expect(planOf(/active_followers/)).toContain("COVERING INDEX idx_follows_followee");
    // Search is two range scans of the handle index, in handle order.
    for (const p of plans.filter((p) => /"users"."handle" >= \?/.test(p.sql) || /"users"."handle" = \?/.test(p.sql))) {
      expect(p.plan.join(" | "), p.sql).toMatch(/SEARCH users USING INDEX sqlite_autoindex_users_\d \(handle/);
      expect(p.plan.join(" | "), p.sql).not.toContain("TEMP B-TREE");
    }
    // A block check is two primary-key seeks, never the multi-index OR plan that D1 bills per row.
    for (const p of plans.filter((p) => /NOT EXISTS/.test(p.sql) && /"blocks"/.test(p.sql) && /select/i.test(p.sql.slice(0, 8)))) {
      expect(p.plan.join(" | "), p.sql).not.toContain("MULTI-INDEX OR");
      expect(p.plan.join(" | "), p.sql).toContain("SEARCH blocks USING PRIMARY KEY (blocker_id=? AND blocked_id=?)");
    }
    // Invite lookups are by the code (the primary key) or by the owner (the unique index on user_id).
    const invitePlans = plans.filter((p) => /from "invite_codes"/.test(p.sql));
    expect(invitePlans.length).toBeGreaterThan(2);
    for (const p of invitePlans) expect(p.plan.join(" | "), p.sql).toMatch(/SEARCH invite_codes USING (COVERING )?INDEX sqlite_autoindex_invite_codes_\d \((code|user_id)=\?\)|SEARCH invite_codes USING PRIMARY KEY \(code=\?\)/);
  });
});
