import { createExecutionContext, createScheduledController, waitOnExecutionContext } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { DELETED_DEVICE_KEEP_DAYS, REVOKED_SESSION_KEEP_DAYS, sweepAuthSessions } from "../src/auth/sweep";
import worker from "../src/index";
import { DAY_MS, unique } from "./helpers";

// F16: a sign-in sweeps its own user's sessions, so a user who never comes back kept their dead sessions for ever.
// The daily Cron Trigger deletes them for everybody.

const iso = (ms: number) => new Date(ms).toISOString();
const NOW = Date.parse("2026-11-01T03:17:00.000Z");

let log: MockInstance<typeof console.log>;
beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => undefined);
});
afterEach(() => log.mockRestore());

async function user() {
  const id = unique("sweep-user");
  await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES (?, 'x@example.com', 'X', 'x')").bind(id).run();
  return id;
}

/** A session row with the given expiry and revocation time (null = not revoked). */
async function session(userId: string, expiresAt: string, revokedAt: string | null) {
  const id = unique("sweep-session");
  await env.DB.prepare("INSERT INTO auth_sessions (id, user_id, refresh_hash, created_at, expires_at, revoked_at) VALUES (?, ?, ?, 'x', ?, ?)")
    .bind(id, userId, unique("hash"), expiresAt, revokedAt)
    .run();
  return id;
}

const exists = async (id: string) => (await env.DB.prepare("SELECT 1 AS one FROM auth_sessions WHERE id = ?").bind(id).first()) !== null;

describe("sweepAuthSessions", () => {
  it("deletes expired sessions and ones revoked more than 30 days ago, and nothing else", async () => {
    const u = await user();
    const cutoff = NOW - REVOKED_SESSION_KEEP_DAYS * DAY_MS;
    expect(REVOKED_SESSION_KEEP_DAYS).toBe(30);
    const rows = {
      live: await session(u, iso(NOW + 90 * DAY_MS), null),
      expiredLongAgo: await session(u, iso(NOW - 200 * DAY_MS), null),
      expiredASecondAgo: await session(u, iso(NOW - 1000), null),
      expiresThisInstant: await session(u, iso(NOW), null),
      revokedLongAgo: await session(u, iso(NOW + 90 * DAY_MS), iso(cutoff - 1000)),
      revokedExactly30DaysAgo: await session(u, iso(NOW + 90 * DAY_MS), iso(cutoff)),
      revokedYesterday: await session(u, iso(NOW + 90 * DAY_MS), iso(NOW - DAY_MS)),
      revokedAndExpired: await session(u, iso(NOW - DAY_MS), iso(NOW - 2 * DAY_MS)),
    };
    const deleted = await sweepAuthSessions(env, new Date(NOW));
    expect(deleted).toBe(4);
    const kept = Object.fromEntries(await Promise.all(Object.entries(rows).map(async ([name, id]) => [name, await exists(id)] as const)));
    expect(kept).toEqual({
      live: true,
      expiredLongAgo: false,
      expiredASecondAgo: false,
      expiresThisInstant: true, // `<`, not `<=`: it is still valid at this very instant
      revokedLongAgo: false,
      revokedExactly30DaysAgo: true,
      revokedYesterday: true, // kept 30 days as the audit of a reused refresh token
      revokedAndExpired: false,
    });
  });

  it("sweeps every user, leaves the live sessions of a user whose others died, and is idempotent", async () => {
    const [a, b] = [await user(), await user()];
    const aDead = await session(a, iso(NOW - DAY_MS), null);
    const aLive = await session(a, iso(NOW + DAY_MS), null);
    const bDead = await session(b, iso(NOW - 5 * DAY_MS), null);
    expect(await sweepAuthSessions(env, new Date(NOW))).toBeGreaterThanOrEqual(2);
    expect([await exists(aDead), await exists(aLive), await exists(bDead)]).toEqual([false, true, false]);
    expect(await sweepAuthSessions(env, new Date(NOW))).toBe(0);
    expect(await exists(aLive)).toBe(true);
    // The users themselves stay.
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM users WHERE id IN (?, ?)").bind(a, b).first()).toEqual({ n: 2 });
  });

  it("deletes the tombstones of deleted accounts' refresh tokens once those tokens have expired", async () => {
    const tombstone = async (expiresAt: string) => {
      const hash = unique("tomb");
      await env.DB.prepare("INSERT INTO deleted_refresh_tokens (refresh_hash, expires_at) VALUES (?, ?)").bind(hash, expiresAt).run();
      return hash;
    };
    const kept = async (hash: string) =>
      (await env.DB.prepare("SELECT 1 AS one FROM deleted_refresh_tokens WHERE refresh_hash = ?").bind(hash).first()) !== null;
    const expired = await tombstone(iso(NOW - 1000));
    const atThisInstant = await tombstone(iso(NOW));
    const live = await tombstone(iso(NOW + 90 * DAY_MS));
    expect(await sweepAuthSessions(env, new Date(NOW))).toBeGreaterThanOrEqual(1);
    expect([await kept(expired), await kept(atThisInstant), await kept(live)]).toEqual([false, true, true]);
  });

  it("deletes the (account, device) tombstones of deleted accounts after 365 days", async () => {
    expect(DELETED_DEVICE_KEEP_DAYS).toBe(365);
    const tombstone = async (deletedAt: string) => {
      const hash = unique("pair");
      await env.DB.prepare("INSERT INTO deleted_devices (pair_hash, deleted_at) VALUES (?, ?)").bind(hash, deletedAt).run();
      return hash;
    };
    const kept = async (hash: string) => (await env.DB.prepare("SELECT 1 AS one FROM deleted_devices WHERE pair_hash = ?").bind(hash).first()) !== null;
    const cutoff = NOW - DELETED_DEVICE_KEEP_DAYS * DAY_MS;
    const old = await tombstone(iso(cutoff - 1000));
    const exactly = await tombstone(iso(cutoff));
    const recent = await tombstone(iso(NOW - DAY_MS));
    await sweepAuthSessions(env, new Date(NOW));
    expect([await kept(old), await kept(exactly), await kept(recent)]).toEqual([false, true, true]);
  });

  it("does nothing to other tables", async () => {
    const u = await user();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, payload) VALUES (?, ?, 'prefs', 'x', '{}')").bind(unique("e"), u),
      env.DB.prepare("INSERT INTO user_stats (user_id, updated_at) VALUES (?, 'x')").bind(u),
    ]);
    await session(u, iso(NOW - DAY_MS), null);
    await sweepAuthSessions(env, new Date(NOW));
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM events WHERE user_id = ?").bind(u).first()).toEqual({ n: 1 });
    expect(await env.DB.prepare("SELECT COUNT(*) AS n FROM user_stats WHERE user_id = ?").bind(u).first()).toEqual({ n: 1 });
  });
});

describe("the scheduled handler (the daily Cron Trigger)", () => {
  const run = async (scheduledTime: number) => {
    const ctx = createExecutionContext();
    await worker.scheduled(createScheduledController({ scheduledTime, cron: "17 3 * * *" }), env, ctx);
    await waitOnExecutionContext(ctx);
  };

  it("sweeps with the time the trigger was scheduled for, and logs one line with a count only", async () => {
    const u = await user();
    const dead = await session(u, iso(NOW - DAY_MS), null);
    const live = await session(u, iso(NOW + DAY_MS), null);
    const revoked = await session(u, iso(NOW + 90 * DAY_MS), iso(NOW - 31 * DAY_MS));
    await run(NOW);
    expect([await exists(dead), await exists(live), await exists(revoked)]).toEqual([false, true, false]);

    // One line per sweep (sessions, nudges, follow requests, problem reports), each with a count only.
    const lines = log.mock.calls.map((args) => String(args[0]));
    expect(lines).toHaveLength(4);
    expect(JSON.parse(lines.find((l) => JSON.parse(l).type === "follow_request_sweep")!)).toMatchObject({ type: "follow_request_sweep", deleted: expect.any(Number) });
    const sessionLine = lines.find((l) => JSON.parse(l).type === "session_sweep")!;
    expect(JSON.parse(sessionLine)).toMatchObject({ type: "session_sweep", deleted: expect.any(Number) });
    expect(JSON.parse(sessionLine).deleted).toBeGreaterThanOrEqual(2);
    expect(JSON.parse(lines.find((l) => JSON.parse(l).type === "nudge_sweep")!)).toMatchObject({ type: "nudge_sweep", deleted: expect.any(Number) });
    expect(JSON.parse(lines.find((l) => JSON.parse(l).type === "problem_report_sweep")!)).toMatchObject({ type: "problem_report_sweep", deleted: expect.any(Number) });
    for (const line of lines) expect(line).not.toContain(u);

    // A run scheduled a day later than the session expires sweeps it: the cut-offs follow the schedule, not the wall clock.
    await run(NOW + 2 * DAY_MS);
    expect(await exists(live)).toBe(false);
  });

  it("still serves requests: the default export keeps its fetch handler", async () => {
    const res = await worker.fetch(new Request("https://api.test/v1/health"), env, createExecutionContext());
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
  });

});
