import { env } from "cloudflare:workers";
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

describe("0001_init migration", () => {
  it("creates the five tables", async () => {
    expect(await tables()).toEqual(["account_prefs", "auth_sessions", "events", "user_stats", "users"]);
  });

  it("creates the columns the Drizzle schema expects", async () => {
    expect(await columns("users")).toEqual([
      "id", "google_sub", "apple_sub", "email", "display_name", "handle", "avatar_url", "visibility", "searchable", "created_at",
    ]);
    expect(await columns("events")).toEqual(["seq", "id", "user_id", "type", "created_at", "local_day", "payload"]);
    expect(await columns("auth_sessions")).toEqual([
      "id", "user_id", "refresh_hash", "device_label", "created_at", "expires_at", "revoked_at", "rotated_at",
    ]);
    expect(await columns("account_prefs")).toEqual(["user_id", "json", "updated_at"]);
    expect(await columns("user_stats")).toEqual([
      "user_id", "total_xp", "week_xp", "week_start", "streak_current", "streak_longest",
      "last_active_day", "current_step_id", "learned_items", "strengthened_week", "updated_at",
    ]);
  });

  it("creates the lookup indexes", async () => {
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name").all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual(["idx_auth_sessions_user_id", "idx_events_user_local_day", "idx_events_user_seq"]);
  });

  it("round-trips a user through Drizzle with the schema defaults", async () => {
    const d = db(env);
    await d.insert(users).values({ id: "u1", email: "a@example.com", displayName: "A", createdAt: "2026-10-05T00:00:00.000Z" });
    const [row] = await d.select().from(users);
    expect(row).toMatchObject({ id: "u1", visibility: "followers", searchable: true, handle: null, googleSub: null });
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
