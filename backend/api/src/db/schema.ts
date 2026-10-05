import { index, integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

/** Mirrors migrations/0001_init.sql + 0002_auth.sql (hand-written; keep them in step). Plain sqlite-core, so it ports off D1. */

export const users = sqliteTable("users", {
  id: text("id").primaryKey(),
  googleSub: text("google_sub").unique(),
  appleSub: text("apple_sub").unique(),
  email: text("email").notNull(),
  displayName: text("display_name").notNull(),
  /** 1 once the user edited the name: a later Google sign-in then no longer overwrites it. */
  displayNameCustom: integer("display_name_custom", { mode: "boolean" }).notNull().default(false),
  handle: text("handle").unique(),
  avatarUrl: text("avatar_url"),
  visibility: text("visibility", { enum: ["followers", "private"] }).notNull().default("followers"),
  searchable: integer("searchable", { mode: "boolean" }).notNull().default(true),
  createdAt: text("created_at").notNull(),
});

export const authSessions = sqliteTable(
  "auth_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    refreshHash: text("refresh_hash").notNull().unique(),
    /** SHA-256 of the refresh token before the latest rotation; presenting it again is reuse and revokes the session. */
    prevRefreshHash: text("prev_refresh_hash"),
    deviceLabel: text("device_label"),
    createdAt: text("created_at").notNull(),
    expiresAt: text("expires_at").notNull(),
    revokedAt: text("revoked_at"),
    rotatedAt: text("rotated_at"),
  },
  (t) => [index("idx_auth_sessions_user_id").on(t.userId), index("idx_auth_sessions_prev_refresh").on(t.prevRefreshHash)],
);

export const events = sqliteTable(
  "events",
  {
    seq: integer("seq").primaryKey({ autoIncrement: true }),
    id: text("id").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    createdAt: text("created_at").notNull(),
    /** Sessions only (NULL otherwise). */
    localDay: text("local_day"),
    /** Sessions only: the session's XP, so the stats queries stay index-only. */
    xp: integer("xp"),
    /** The validated SyncEvent as JSON text (re-serialised from the parsed event, never the raw request). */
    payload: text("payload").notNull(),
  },
  (t) => [
    index("idx_events_user_seq").on(t.userId, t.seq),
    index("idx_events_user_day_xp").on(t.userId, t.localDay, t.xp),
  ],
);

export const accountPrefs = sqliteTable("account_prefs", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  json: text("json").notNull(),
  updatedAt: text("updated_at").notNull(),
});

export const userStats = sqliteTable("user_stats", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  totalXp: integer("total_xp").notNull().default(0),
  weekXp: integer("week_xp").notNull().default(0),
  weekStart: text("week_start"),
  streakCurrent: integer("streak_current").notNull().default(0),
  streakLongest: integer("streak_longest").notNull().default(0),
  lastActiveDay: text("last_active_day"),
  currentStepId: text("current_step_id"),
  learnedItems: integer("learned_items").notNull().default(0),
  strengthenedWeek: integer("strengthened_week").notNull().default(0),
  /** Quota counters for the user's events (rows and payload bytes), maintained on insert. */
  eventCount: integer("event_count").notNull().default(0),
  eventBytes: integer("event_bytes").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});
