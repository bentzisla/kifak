import { env } from "cloudflare:workers";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "../src/db/client";
import { users } from "../src/db/schema";

const tables = async () => {
  const { results } = await env.DB.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE '_cf_%' AND name <> 'd1_migrations' ORDER BY name",
  ).all<{ name: string }>();
  return results.map((r) => r.name);
};

const columns = async (table: string) => {
  const { results } = await env.DB.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  return results.map((r) => r.name);
};

describe("0001_init + 0002_auth + 0003_friends + 0004_event_device + 0005_event_limits migrations", () => {
  it("creates the nine tables", async () => {
    expect(await tables()).toEqual(["account_prefs", "auth_sessions", "blocks", "events", "follows", "invite_codes", "reports", "user_stats", "users"]);
  });

  it("creates the columns the Drizzle schema expects", async () => {
    expect(await columns("users")).toEqual([
      "id", "google_sub", "apple_sub", "email", "display_name", "handle", "avatar_url", "visibility", "searchable", "created_at",
      "display_name_custom",
    ]);
    expect(await columns("events")).toEqual(["seq", "id", "user_id", "type", "created_at", "local_day", "payload", "xp", "device_id"]);
    expect(await columns("auth_sessions")).toEqual([
      "id", "user_id", "refresh_hash", "device_label", "created_at", "expires_at", "revoked_at", "rotated_at", "prev_refresh_hash",
    ]);
    expect(await columns("account_prefs")).toEqual(["user_id", "json", "updated_at"]);
    expect(await columns("user_stats")).toEqual([
      "user_id", "total_xp", "week_xp", "week_start", "streak_current", "streak_longest",
      "last_active_day", "current_step_id", "learned_items", "strengthened_week", "updated_at", "event_count", "event_bytes",
      "week_days_mask", "completed_lessons", "ins_day", "ins_count", "ins_prefs", "baseline_count",
    ]);
    expect(await columns("follows")).toEqual(["follower_id", "followee_id", "status", "created_at"]);
    expect(await columns("blocks")).toEqual(["blocker_id", "blocked_id", "created_at"]);
    expect(await columns("invite_codes")).toEqual(["code", "user_id", "created_at"]);
    expect(await columns("reports")).toEqual(["id", "reporter_id", "target_id", "reason", "note", "created_at"]);
  });

  it("creates the lookup indexes", async () => {
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name").all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      "idx_auth_sessions_prev_refresh", "idx_auth_sessions_user_id", "idx_blocks_blocked", "idx_events_user_day_xp", "idx_events_user_seq",
      "idx_follows_followee", "idx_reports_reporter", "idx_reports_target", "idx_users_handle_lower",
    ]);
  });

  it("round-trips a user through Drizzle with the schema defaults", async () => {
    const d = db(env);
    await d.insert(users).values({ id: "u1", email: "a@example.com", displayName: "A", createdAt: "2026-10-05T00:00:00.000Z" });
    const [row] = await d.select().from(users).where(eq(users.id, "u1"));
    expect(row).toMatchObject({ id: "u1", visibility: "followers", searchable: true, handle: null, googleSub: null, displayNameCustom: false });
  });

  // D1 bills rows READ per row scanned, so the sync and auth queries must run on the indexes they were designed for.
  it("serves the sync and auth queries from their indexes", async () => {
    const plan = async (sql: string, ...binds: unknown[]) => {
      const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(...binds).all<{ detail: string }>();
      return results.map((r) => r.detail).join(" | ");
    };
    // Active days and per-day XP for the streak and the week: index only, newest first, no sort, no table reads.
    const days = await plan("SELECT local_day, SUM(xp) FROM events WHERE user_id = ? AND local_day IS NOT NULL GROUP BY local_day ORDER BY local_day DESC LIMIT 400", "u");
    expect(days).toContain("COVERING INDEX idx_events_user_day_xp");
    expect(days).not.toContain("TEMP B-TREE");
    // Sessions already stored for the pushed days.
    expect(await plan("SELECT local_day, count(*) FROM events WHERE user_id = ? AND local_day IN (SELECT value FROM json_each(?)) GROUP BY local_day", "u", "[]")).toContain("idx_events_user_day_xp");
    // The pull page: by (user_id, seq), already in seq order.
    const pull = await plan("SELECT seq, payload FROM events WHERE user_id = ? AND seq > ? AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY seq LIMIT 501", "u", 0, "[]");
    expect(pull).toContain("idx_events_user_seq");
    expect(pull).not.toContain("TEMP B-TREE");
    // ... and with the device filter (0004): still that one range scan, device_id is a residual test on it, so no new index.
    const ownOut = await plan(
      "SELECT seq, payload FROM events WHERE user_id = ? AND seq > ? AND (device_id IS NULL OR device_id <> ?) AND id NOT IN (SELECT value FROM json_each(?)) ORDER BY seq LIMIT 501",
      "u", 0, "d", "[]",
    );
    expect(ownOut).toContain("SEARCH events USING INDEX idx_events_user_seq (user_id=? AND seq>?)");
    expect(ownOut).not.toContain("TEMP B-TREE");
    expect(ownOut).not.toContain("SCAN events");
    // The newest seq of a user (the cursor at the end of the log): one seek on the same index, nothing scanned.
    const head = await plan("SELECT max(seq) FROM events WHERE user_id = ?", "u");
    expect(head).toContain("idx_events_user_seq (user_id=?)");
    expect(head).not.toContain("SCAN events");
    // Which pushed ids exist: the unique index on id.
    expect(await plan("SELECT id, user_id FROM events WHERE id IN (SELECT value FROM json_each(?))", "[]")).toContain("sqlite_autoindex_events_1");
    // Refresh: current or previous hash, each by its own index.
    const refresh = await plan("SELECT * FROM auth_sessions WHERE refresh_hash = ?1 OR prev_refresh_hash = ?1", "h");
    expect(refresh).toContain("(refresh_hash=?)");
    expect(refresh).toContain("idx_auth_sessions_prev_refresh");
  });

  it("leaves events.device_id NULL for a row written without one (what 0004 does to existing rows)", async () => {
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES ('u3', 'c@example.com', 'C', 'x')").run();
    await env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, payload) VALUES ('e-legacy', 'u3', 'prefs', 'x', '{}')").run();
    const row = await env.DB.prepare("SELECT device_id FROM events WHERE id = 'e-legacy'").first<{ device_id: string | null }>();
    expect(row?.device_id).toBeNull();
  });

  it("deletes a user's rows with the user (account deletion relies on the cascade)", async () => {
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES ('u2', 'b@example.com', 'B', 'x')").run();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, payload) VALUES ('e1', 'u2', 'session', 'x', '{}')"),
      env.DB.prepare("INSERT INTO account_prefs (user_id, json, updated_at) VALUES ('u2', '{}', 'x')"),
      env.DB.prepare("INSERT INTO user_stats (user_id, updated_at) VALUES ('u2', 'x')"),
      env.DB.prepare("INSERT INTO auth_sessions (id, user_id, refresh_hash, created_at, expires_at) VALUES ('s1', 'u2', 'h', 'x', 'y')"),
    ]);
    await env.DB.prepare("DELETE FROM users WHERE id = 'u2'").run();
    for (const t of ["events", "account_prefs", "user_stats", "auth_sessions"]) {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = 'u2'`).first<{ n: number }>();
      expect(row?.n, t).toBe(0);
    }
  });
});
