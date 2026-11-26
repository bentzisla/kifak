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

describe("0001_init + 0002_auth + 0003_friends + 0004_event_device + 0005_event_limits + 0006_activity_and_byte_budget + 0007_recent_days_and_nudges + 0008_problem_reports + 0009_event_received + 0010_used_google_tokens + 0011_problem_report_screenshots + 0012_usage migrations", () => {
  it("creates the sixteen tables", async () => {
    expect(await tables()).toEqual(["account_prefs", "auth_sessions", "blocks", "events", "follows", "invite_codes", "nudges", "problem_report_screenshots", "problem_reports", "reports", "usage_days", "usage_lesson_months", "usage_months", "used_google_tokens", "user_stats", "users"]);
  });

  it("creates the columns the Drizzle schema expects", async () => {
    expect(await columns("users")).toEqual([
      "id", "google_sub", "apple_sub", "email", "display_name", "handle", "avatar_url", "visibility", "searchable", "created_at",
      "display_name_custom",
    ]);
    expect(await columns("events")).toEqual(["seq", "id", "user_id", "type", "created_at", "local_day", "payload", "xp", "device_id", "received_at", "counted"]);
    expect(await columns("auth_sessions")).toEqual([
      "id", "user_id", "refresh_hash", "device_label", "created_at", "expires_at", "revoked_at", "rotated_at", "prev_refresh_hash",
    ]);
    expect(await columns("account_prefs")).toEqual(["user_id", "json", "updated_at"]);
    expect(await columns("user_stats")).toEqual([
      "user_id", "total_xp", "week_xp", "week_start", "streak_current", "streak_longest",
      "last_active_day", "current_step_id", "learned_items", "strengthened_week", "updated_at", "event_count", "event_bytes",
      "week_days_mask", "completed_lessons", "ins_day", "ins_count", "ins_prefs", "baseline_count", "ins_bytes", "activity_mask", "recent_days",
    ]);
    expect(await columns("follows")).toEqual(["follower_id", "followee_id", "status", "created_at"]);
    expect(await columns("blocks")).toEqual(["blocker_id", "blocked_id", "created_at"]);
    expect(await columns("invite_codes")).toEqual(["code", "user_id", "created_at"]);
    expect(await columns("nudges")).toEqual(["id", "from_id", "to_id", "template", "text", "sender_day", "created_at", "seen_at"]);
    expect(await columns("reports")).toEqual(["id", "reporter_id", "target_id", "reason", "note", "created_at"]);
    expect(await columns("problem_reports")).toEqual([
      "user_id", "id", "source", "reason", "note", "reported_at", "app_version", "platform", "content_version", "route",
      "lesson_id", "exercise_id", "exercise_kind", "prompt", "answer", "verdict", "created_at", "handled_at",
    ]);
    // The image is the last column: reading the others never touches its overflow pages.
    expect(await columns("problem_report_screenshots")).toEqual(["user_id", "report_id", "bytes", "created_at", "jpeg"]);
    // ADR 0029: no usage table has a user id, a device id or a timestamp.
    expect(await columns("usage_days")).toEqual([
      "analytics_id", "day", "received_on", "app_version", "platform", "content_schema_version", "lessons_done", "reviews", "goal_met", "lessons", "kinds",
    ]);
    expect(await columns("usage_lesson_months")).toEqual(["month", "lesson_id", "plays", "completions", "timed_completions", "active_seconds"]);
    expect(await columns("usage_months")).toEqual(["month", "active_days", "lessons_done", "reviews", "goal_days"]);
  });

  it("creates the lookup indexes", async () => {
    const { results } = await env.DB.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND name LIKE 'idx_%' ORDER BY name").all<{ name: string }>();
    expect(results.map((r) => r.name)).toEqual([
      "idx_auth_sessions_prev_refresh", "idx_auth_sessions_user_id", "idx_blocks_blocked", "idx_events_user_counted_day_xp", "idx_events_user_seq",
      "idx_follows_followee", "idx_nudges_from_day", "idx_nudges_to", "idx_problem_report_screenshots_user_day", "idx_problem_reports_handled", "idx_problem_reports_user_day", "idx_reports_reporter", "idx_reports_target", "idx_usage_days_day", "idx_used_google_tokens_expires", "idx_users_handle_lower",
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
    // Active days and per-day XP for the streak and the week: COUNTED sessions only (0009), index only, newest first, no sort, no table reads.
    const days = await plan("SELECT local_day, SUM(xp) FROM events WHERE user_id = ? AND counted = 1 AND local_day IS NOT NULL GROUP BY local_day ORDER BY local_day DESC LIMIT 400", "u");
    expect(days).toContain("COVERING INDEX idx_events_user_counted_day_xp");
    expect(days).not.toContain("TEMP B-TREE");
    // The jump to the next older active day (the recursive step of readActivity): a seek, not a scan of the uncounted rows.
    const step = await plan("SELECT MAX(local_day) FROM events WHERE user_id = ? AND counted = 1 AND local_day < ?", "u", "2026-10-14");
    expect(step).toContain("idx_events_user_counted_day_xp (user_id=? AND counted=? AND local_day<?)");
    // Sessions already stored for the pushed days (every session, counted or not).
    const perDay = await plan("SELECT local_day, count(*) FROM events WHERE user_id = ? AND counted IN (0, 1) AND local_day IN (SELECT value FROM json_each(?)) GROUP BY local_day", "u", "[]");
    expect(perDay).toContain("COVERING INDEX idx_events_user_counted_day_xp");
    expect(perDay).toContain("(user_id=? AND counted=? AND local_day=?)");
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

  it("serves the problem report queries from their indexes", async () => {
    const plan = async (sql: string, ...binds: unknown[]) => {
      const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${sql}`).bind(...binds).all<{ detail: string }>();
      return results.map((r) => r.detail).join(" | ");
    };
    // The per-day limit: a range of one user's rows by time.
    expect(await plan("SELECT count(*) FROM problem_reports WHERE user_id = ? AND created_at > ?", "u", "t")).toContain("idx_problem_reports_user_day (user_id=? AND created_at>?)");
    // Unhandled, newest first (scripts/reports.mjs): the handled_at IS NULL range, in created_at order, no sort.
    const unhandled = await plan("SELECT * FROM problem_reports WHERE handled_at IS NULL ORDER BY created_at DESC LIMIT 200");
    expect(unhandled).toContain("idx_problem_reports_handled");
    expect(unhandled).not.toContain("TEMP B-TREE");
    // A retry's lookup: the primary key.
    expect(await plan("SELECT 1 FROM problem_reports WHERE user_id = ? AND id = ?", "u", "i")).toContain("sqlite_autoindex_problem_reports_1");
    // The screenshot limits (0011): both counts are index-only ranges, no table rows (and so no image) read.
    const day = await plan("SELECT count(*) FROM problem_report_screenshots x WHERE x.user_id = ? AND x.created_at > ?", "u", "t");
    expect(day).toContain("COVERING INDEX idx_problem_report_screenshots_user_day (user_id=? AND created_at>?)");
    const stored = await plan("SELECT count(*) FROM problem_report_screenshots x WHERE x.user_id = ?", "u");
    expect(stored).toMatch(/COVERING INDEX (idx_problem_report_screenshots_user_day|sqlite_autoindex_problem_report_screenshots_1) \(user_id=\?\)/);
    // The script's lookup of one screenshot: the primary key.
    expect(await plan("SELECT hex(jpeg) FROM problem_report_screenshots WHERE user_id = ? AND report_id = ?", "u", "i")).toContain("sqlite_autoindex_problem_report_screenshots_1");
  });

  it("0006 fills activity_mask from the log of a learner who already has sessions, and only 29 days back from the last active day", async () => {
    const migration = env.TEST_MIGRATIONS.find((m) => m.name.startsWith("0006"));
    const update = migration?.queries.find((q) => q.trim().startsWith("UPDATE"));
    expect(update).toBeDefined();
    await env.DB.batch([
      env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES ('m1', 'm1@example.com', 'M', 'x'), ('m2', 'm2@example.com', 'N', 'x'), ('m3', 'm3@example.com', 'O', 'x')"),
    ]);
    const session = (id: string, user: string, day: string) =>
      env.DB.prepare("INSERT INTO events (id, user_id, type, created_at, local_day, xp, payload) VALUES (?, ?, 'session', 'x', ?, 1, '{}')").bind(id, user, day);
    await env.DB.batch([
      // m1: the 14th (bit 0, twice: one bit), the 12th (bit 2), the 15th of September (29 days back: bit 29), the 14th of September (30 back: out)
      session("m1a", "m1", "2026-10-14"), session("m1b", "m1", "2026-10-14"), session("m1c", "m1", "2026-10-12"),
      session("m1d", "m1", "2026-09-15"), session("m1e", "m1", "2026-09-14"),
      session("m2a", "m2", "2026-10-01"), // m2: only its own sessions count
      env.DB.prepare("INSERT INTO user_stats (user_id, last_active_day, updated_at) VALUES ('m1', '2026-10-14', 'x'), ('m2', '2026-10-01', 'x'), ('m3', NULL, 'x')"),
    ]);
    await env.DB.prepare(update!).run();
    const mask = async (u: string) => (await env.DB.prepare("SELECT activity_mask AS m FROM user_stats WHERE user_id = ?").bind(u).first<{ m: number }>())?.m;
    expect(await mask("m1")).toBe(1 | (1 << 2) | (1 << 29));
    expect(await mask("m2")).toBe(1);
    expect(await mask("m3")).toBe(0); // no last active day: nothing to anchor on
  });

  it("refuses a screenshot without its report, and one over 400 KB (0011)", async () => {
    await expect(
      env.DB.prepare("INSERT INTO problem_report_screenshots (user_id, report_id, bytes, created_at, jpeg) VALUES ('nobody', 'none', 4, 'x', x'FFD8FFD9')").run(),
    ).rejects.toThrow(/FOREIGN KEY/);
    await env.DB.prepare("INSERT INTO users (id, email, display_name, created_at) VALUES ('u4', 'd@example.com', 'D', 'x')").run();
    await env.DB.prepare("INSERT INTO problem_reports (user_id, id, source, reason, reported_at, app_version, platform, created_at) VALUES ('u4', 'r1', 'screen', 'display', 'x', '1', 'web', 'x')").run();
    await expect(
      env.DB.prepare("INSERT INTO problem_report_screenshots (user_id, report_id, bytes, created_at, jpeg) VALUES ('u4', 'r1', 409601, 'x', x'FFD8FFD9')").run(),
    ).rejects.toThrow(/CHECK/);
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
      env.DB.prepare("INSERT INTO problem_reports (user_id, id, source, reason, reported_at, app_version, platform, created_at) VALUES ('u2', 'r1', 'screen', 'display', 'x', '1', 'web', 'x')"),
      env.DB.prepare("INSERT INTO problem_report_screenshots (user_id, report_id, bytes, created_at, jpeg) VALUES ('u2', 'r1', 4, 'x', x'FFD8FFD9')"),
    ]);
    await env.DB.prepare("DELETE FROM users WHERE id = 'u2'").run();
    for (const t of ["events", "account_prefs", "user_stats", "auth_sessions", "problem_reports", "problem_report_screenshots"]) {
      const row = await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE user_id = 'u2'`).first<{ n: number }>();
      expect(row?.n, t).toBe(0);
    }
  });
});
