import type { FollowingResponse, FriendRow, MeResponse } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { client, T0, uuidv7 } from "./helpers";

type Client = ReturnType<typeof client>;

export type Person = Awaited<ReturnType<Client["signIn"]>> & { id: string; email: string };

/** A handle nobody else has: "u" and 12 hex digits (hex letters spell nothing the blocklist knows). */
export const freshHandle = () => `u${Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, "0")).join("")}`;

/**
 * A signed-in test user with a handle (default: unique), optionally private or hidden from search.
 * Goes through the real API: sign-in, then PATCH /v1/me.
 *
 * A NEW account is private (follow requests need approval), but most friends tests are about what happens when a follow
 * goes through, so a test user is opened to followers unless the test says `visibility: "private"` or
 * `visibility: "default"` (leave it as sign-in made it).
 */
export async function person(
  c: Client,
  opts: { name?: string; handle?: string | null; visibility?: "followers" | "private" | "default"; searchable?: boolean } = {},
): Promise<Person> {
  const a = await c.signIn({ name: opts.name ?? "Test User" });
  const handle = opts.handle === undefined ? freshHandle() : opts.handle;
  const patch: Record<string, unknown> = {};
  if (handle !== null) patch["handle"] = handle;
  if (opts.visibility !== "default") patch["visibility"] = opts.visibility ?? "followers";
  if (opts.searchable !== undefined) patch["searchable"] = opts.searchable;
  let user = a.user;
  if (Object.keys(patch).length > 0) {
    const res = await c.send("PATCH", "/v1/me", patch, a.bearer);
    if (res.status !== 200) throw new Error(`profile setup failed with ${res.status}: ${res.text}`);
    user = res.json<MeResponse>().user;
  }
  const email = (await env.DB.prepare("SELECT email FROM users WHERE id = ?").bind(a.user.id).first<{ email: string }>())?.email ?? "";
  return { ...a, user, id: a.user.id, email };
}

export const follow = (c: Client, who: Person, target: string) => c.send("POST", `/v1/follows/${target}`, undefined, who.bearer);
export const unfollow = (c: Client, who: Person, target: string) => c.send("DELETE", `/v1/follows/${target}`, undefined, who.bearer);
export const block = (c: Client, who: Person, target: string) => c.send("POST", `/v1/blocks/${target}`, undefined, who.bearer);
export const getFollowing = async (c: Client, who: Person) => (await c.send("GET", "/v1/following", undefined, who.bearer)).json<FollowingResponse>();
export const getMe = async (c: Client, who: Person) => (await c.send("GET", "/v1/me", undefined, who.bearer)).json<MeResponse>();

/** `following` of `who` as a list of ids. */
export const followingIds = async (c: Client, who: Person) => (await getFollowing(c, who)).following.map((f: FriendRow) => f.id);

/** The stored follow row from `a` to `b`, straight from D1 (null when there is none). */
export const followRow = (a: string, b: string) =>
  env.DB.prepare("SELECT status FROM follows WHERE follower_id = ? AND followee_id = ?").bind(a, b).first<{ status: string }>();

export const countWhere = async (table: string, where: string, ...binds: unknown[]) =>
  (await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE ${where}`).bind(...binds).first<{ n: number }>())?.n ?? 0;

/** Sets stats for a user directly (the numbers a sync would have produced), for tests that need a friend with activity. */
export async function setStats(
  userId: string,
  s: Partial<{ streak: number; longest: number; lastDay: string | null; weekStart: string; mask: number; strengthened: number; step: string | null; lessons: number; xp: number }> = {},
) {
  await env.DB.prepare(
    `INSERT INTO user_stats (user_id, total_xp, week_start, streak_current, streak_longest, last_active_day, current_step_id, strengthened_week, week_days_mask, completed_lessons, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'x')
     ON CONFLICT (user_id) DO UPDATE SET total_xp = excluded.total_xp, week_start = excluded.week_start, streak_current = excluded.streak_current,
       streak_longest = excluded.streak_longest, last_active_day = excluded.last_active_day, current_step_id = excluded.current_step_id,
       strengthened_week = excluded.strengthened_week, week_days_mask = excluded.week_days_mask, completed_lessons = excluded.completed_lessons`,
  )
    .bind(
      userId,
      s.xp ?? 0,
      s.weekStart ?? "2026-10-11",
      s.streak ?? 0,
      s.longest ?? s.streak ?? 0,
      s.lastDay === undefined ? null : s.lastDay,
      s.step === undefined ? null : s.step,
      s.strengthened ?? 0,
      s.mask ?? 0,
      s.lessons ?? 0,
    )
    .run();
}

export type Seeded = { id: string; handle: string; displayName: string };

const chunks = <T>(items: T[], size: number): T[][] => Array.from({ length: Math.ceil(items.length / size) }, (_, i) => items.slice(i * size, (i + 1) * size));

/**
 * Inserts `count` users straight into D1 (no sign-in), optionally with stats, for tests that need many people.
 * Handles are `<prefix><n>`; all searchable and public unless said otherwise.
 */
export async function seedUsers(
  count: number,
  opts: { handlePrefix?: string; stats?: boolean; searchable?: boolean; visibility?: "followers" | "private" } = {},
): Promise<Seeded[]> {
  const prefix = opts.handlePrefix ?? freshHandle();
  const people: Seeded[] = Array.from({ length: count }, (_, i) => ({ id: uuidv7(T0 + i), handle: `${prefix}${i}`, displayName: `Person ${i}` }));
  let n = 0;
  for (const part of chunks(people, 40)) {
    await env.DB.batch(
      part.flatMap((p) => {
        const day = `2026-10-${String(1 + (n++ % 14)).padStart(2, "0")}`;
        const rows = [
          env.DB.prepare("INSERT INTO users (id, email, display_name, handle, visibility, searchable, created_at) VALUES (?, ?, ?, ?, ?, ?, 'x')").bind(
            p.id, `${p.id}@seed.example.com`, p.displayName, p.handle, opts.visibility ?? "followers", opts.searchable === false ? 0 : 1,
          ),
        ];
        if (opts.stats) {
          rows.push(
            env.DB.prepare(
              "INSERT INTO user_stats (user_id, total_xp, week_start, streak_current, streak_longest, last_active_day, current_step_id, strengthened_week, week_days_mask, completed_lessons, updated_at) VALUES (?, 100, '2026-10-11', 3, 5, ?, 'lesson:u02.l1', 4, 11, 9, 'x')",
            ).bind(p.id, day),
          );
        }
        return rows;
      }),
    );
  }
  return people;
}

/** Inserts follow rows straight into D1. */
export async function seedFollows(rows: { follower: string; followee: string; status?: "active" | "pending" }[]) {
  for (const part of chunks(rows, 80)) {
    await env.DB.batch(
      part.map((r) =>
        env.DB.prepare("INSERT INTO follows (follower_id, followee_id, status, created_at) VALUES (?, ?, ?, '2026-10-01T00:00:00.000Z')").bind(r.follower, r.followee, r.status ?? "active"),
      ),
    );
  }
}

/**
 * Wraps a D1 binding and records every statement that runs through it (its SQL text and bound values), so a test can
 * ask SQLite for the query plan of exactly what an endpoint executed.
 */
export function recordD1(db: D1Database) {
  const UNWRAP = Symbol("unwrap");
  type Inner = { target: D1PreparedStatement; sql: string; binds: unknown[] };
  const log: { sql: string; binds: unknown[] }[] = [];
  const wrap = (s: D1PreparedStatement, sql: string, binds: unknown[]): D1PreparedStatement =>
    new Proxy(s, {
      get(target, p, recv) {
        if (p === UNWRAP) return { target, sql, binds } satisfies Inner;
        if (p === "bind") return (...a: unknown[]) => wrap(target.bind(...a), sql, a);
        if (p === "all" || p === "run" || p === "raw") {
          return async () => {
            log.push({ sql, binds });
            const res = await target.all();
            return p === "raw" ? res.results.map((o) => Object.values(o as object)) : res;
          };
        }
        return Reflect.get(target, p, recv);
      },
    });
  const binding = new Proxy(db, {
    get(target, p, recv) {
      if (p === "prepare") return (q: string) => wrap(target.prepare(q), q, []);
      if (p === "batch") {
        return async (statements: D1PreparedStatement[]) => {
          const inner = statements.map((s) => (s as unknown as Record<symbol, Inner>)[UNWRAP]!);
          inner.forEach((i) => log.push({ sql: i.sql, binds: i.binds }));
          return target.batch(inner.map((i) => i.target));
        };
      }
      return Reflect.get(target, p, recv);
    },
  });
  return { binding, log };
}

/** The query plan lines SQLite gives for each recorded statement (statements that cannot be explained are skipped). */
export async function plansOf(log: { sql: string; binds: unknown[] }[]) {
  const plans: { sql: string; plan: string[] }[] = [];
  for (const e of log) {
    if (!/^\s*(select|insert|update|delete|with)\b/i.test(e.sql)) continue;
    const { results } = await env.DB.prepare(`EXPLAIN QUERY PLAN ${e.sql}`).bind(...e.binds).all<{ detail: string }>();
    plans.push({ sql: e.sql, plan: results.map((r) => r.detail) });
  }
  return plans;
}
