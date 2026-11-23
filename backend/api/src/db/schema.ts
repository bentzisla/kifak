import { sql } from "drizzle-orm";
import { blob, foreignKey, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

/**
 * Mirrors migrations/0001_init.sql to 0011_problem_report_screenshots.sql (hand-written; keep them in step). Plain sqlite-core, so it ports off D1.
 *
 * Columns, keys and indexes are mirrored; the SQL's CHECK constraints (enum-like `status`, `reason` and `source` columns,
 * `follower_id <> followee_id`, the size limits of problem reports and so on) are NOT: they live only in the migrations, and
 * drizzle's `enum` option below is a TypeScript type only. The migrations are what the database enforces.
 * `users.apple_sub` and the `account_prefs` table are not used by any route yet (kept for a later sign-in method and for
 * account-wide settings); do not drop them without a migration.
 */

export const users = sqliteTable(
  "users",
  {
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
  },
  // Handles are stored lower-case already; this makes the database refuse two that differ only in case.
  (t) => [uniqueIndex("idx_users_handle_lower").on(sql`lower(${t.handle})`)],
);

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
    /** The `deviceId` of the sync request that stored the event; NULL for rows stored before migration 0004. A pull leaves a device's own events out. */
    deviceId: text("device_id"),
    /** When the Worker stored the event (ISO, server clock); NULL for rows stored before migration 0009. */
    receivedAt: text("received_at"),
    /** 1 = counts for what friends see (streak, XP, week, charts); 0 = a session received more than FRIEND_COUNT_GRACE_DAYS after its `localDay`. Migration 0009. */
    counted: integer("counted").notNull().default(1),
  },
  (t) => [
    index("idx_events_user_seq").on(t.userId, t.seq),
    // Covering index of the streak, week and chart queries (counted = 1 first, so uncounted rows are never scanned) and of the per-day session cap.
    index("idx_events_user_counted_day_xp").on(t.userId, t.counted, t.localDay, t.xp),
  ],
);

/** SHA-256 (hex) of every Google ID token that signed in, kept until the token's own `exp` (audit B11, migration 0010). WITHOUT ROWID in SQL. */
export const usedGoogleTokens = sqliteTable(
  "used_google_tokens",
  {
    tokenHash: text("token_hash").primaryKey(),
    expiresAt: text("expires_at").notNull(),
  },
  (t) => [index("idx_used_google_tokens_expires").on(t.expiresAt)],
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
  /** The UTC day of the latest push that stored events, and the new events (all types, and prefs alone) and payload bytes stored on that day: the daily budgets. Any other day reads as 0. */
  insDay: text("ins_day"),
  insCount: integer("ins_count").notNull().default(0),
  insPrefs: integer("ins_prefs").notNull().default(0),
  insBytes: integer("ins_bytes").notNull().default(0),
  /** Baseline events stored, ever. */
  baselineCount: integer("baseline_count").notNull().default(0),
  /** Bit i (0 = Sunday) set = a session on day i of the week that starts on `weekStart` (friends' week dots). */
  weekDaysMask: integer("week_days_mask").notNull().default(0),
  /** Bit i (0 = `lastActiveDay`) set = a session on the day i days before it, i below 30 (the friend profile's activity chart). */
  activityMask: integer("activity_mask").notNull().default(0),
  /** JSON `[{"d","xp","n"}]`, oldest first: the sessions and XP per day of the 7 days that end on `lastActiveDay` (the friend day chart). NULL = not computed yet. */
  recentDays: text("recent_days"),
  /** From the client's `clientStats.completedLessons`; friends derive the level label from it. */
  completedLessons: integer("completed_lessons").notNull().default(0),
  updatedAt: text("updated_at").notNull(),
});

/** `followerId` follows `followeeId`; `pending` is a request to a private account. WITHOUT ROWID in SQL (the primary key is the table). */
export const follows = sqliteTable(
  "follows",
  {
    followerId: text("follower_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    followeeId: text("followee_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    status: text("status", { enum: ["active", "pending"] }).notNull(),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.followerId, t.followeeId] }), index("idx_follows_followee").on(t.followeeId, t.status, t.createdAt)],
);

/** `blockerId` blocked `blockedId`. No follow exists between two people while a block does (either direction). */
export const blocks = sqliteTable(
  "blocks",
  {
    blockerId: text("blocker_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    blockedId: text("blocked_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: text("created_at").notNull(),
  },
  (t) => [primaryKey({ columns: [t.blockerId, t.blockedId] }), index("idx_blocks_blocked").on(t.blockedId)],
);

/** One permanent invite code per user. */
export const inviteCodes = sqliteTable("invite_codes", {
  code: text("code").primaryKey(),
  userId: text("user_id")
    .notNull()
    .unique()
    .references(() => users.id, { onDelete: "cascade" }),
  createdAt: text("created_at").notNull(),
});

export const reports = sqliteTable(
  "reports",
  {
    id: integer("id").primaryKey(),
    reporterId: text("reporter_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    targetId: text("target_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    reason: text("reason", { enum: ["handle", "name", "other"] }).notNull(),
    note: text("note"),
    createdAt: text("created_at").notNull(),
  },
  (t) => [index("idx_reports_reporter").on(t.reporterId, t.createdAt), index("idx_reports_target").on(t.targetId)],
);

/**
 * A nudge from `fromId` to `toId` (ADR 0010): one of the fixed templates, or `custom` with the sender's own `text`.
 * `senderDay` is the sender's local day (limits count by it); `seenAt` is set once the recipient's app showed it.
 */
export const nudges = sqliteTable(
  "nudges",
  {
    id: text("id").primaryKey(),
    fromId: text("from_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    toId: text("to_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    template: text("template").notNull(),
    text: text("text"),
    senderDay: text("sender_day").notNull(),
    createdAt: text("created_at").notNull(),
    seenAt: text("seen_at"),
  },
  (t) => [index("idx_nudges_to").on(t.toId, t.seenAt, t.createdAt), index("idx_nudges_from_day").on(t.fromId, t.senderDay)],
);

/**
 * A problem report (ADR 0011) a signed-in learner sent about an exercise or a screen. The key is (userId, id): `id` is made by
 * the app, so a retry is stored once and ids of different users cannot collide. `reportedAt` is the device's time, `createdAt`
 * the server's. `handledAt` is set by scripts/reports.mjs. Deleted with the account.
 */
export const problemReports = sqliteTable(
  "problem_reports",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    id: text("id").notNull(),
    source: text("source", { enum: ["exercise", "screen"] }).notNull(),
    reason: text("reason").notNull(),
    note: text("note"),
    reportedAt: text("reported_at").notNull(),
    appVersion: text("app_version").notNull(),
    platform: text("platform", { enum: ["android", "ios", "web"] }).notNull(),
    contentVersion: text("content_version"),
    route: text("route"),
    lessonId: text("lesson_id"),
    exerciseId: text("exercise_id"),
    exerciseKind: text("exercise_kind"),
    prompt: text("prompt"),
    answer: text("answer"),
    verdict: text("verdict", { enum: ["correct", "almost", "wrong"] }),
    createdAt: text("created_at").notNull(),
    handledAt: text("handled_at"),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.id] }),
    index("idx_problem_reports_handled").on(t.handledAt, t.createdAt),
    index("idx_problem_reports_user_day").on(t.userId, t.createdAt),
  ],
);

/**
 * The screenshot a learner attached to a problem report (ADR 0011 §4a), at most one per report, keyed like the report and
 * deleted with it (ON DELETE CASCADE to problem_reports, which cascades from users). `jpeg` is the image as sent, `bytes`
 * its length; the routes write it with raw SQL. Kept apart so that listing reports never reads an image.
 */
export const problemReportScreenshots = sqliteTable(
  "problem_report_screenshots",
  {
    userId: text("user_id").notNull(),
    reportId: text("report_id").notNull(),
    bytes: integer("bytes").notNull(),
    createdAt: text("created_at").notNull(),
    jpeg: blob("jpeg", { mode: "buffer" }).notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.reportId] }),
    foreignKey({ columns: [t.userId, t.reportId], foreignColumns: [problemReports.userId, problemReports.id] }).onDelete("cascade"),
    index("idx_problem_report_screenshots_user_day").on(t.userId, t.createdAt),
  ],
);

/**
 * One anonymous usage day of one install (ADR 0029 §2-§3, POST /v1/usage). No user id: `analyticsId` is random and made
 * on the device. `lessons` and `kinds` hold the validated JSON arrays of the wire format. Deleted 90 days after `day`.
 */
export const usageDays = sqliteTable(
  "usage_days",
  {
    analyticsId: text("analytics_id").notNull(),
    day: text("day").notNull(),
    receivedOn: text("received_on").notNull(),
    appVersion: text("app_version").notNull(),
    platform: text("platform", { enum: ["android", "ios", "web"] }).notNull(),
    contentSchemaVersion: integer("content_schema_version").notNull(),
    lessonsDone: integer("lessons_done").notNull(),
    reviews: integer("reviews").notNull(),
    goalMet: integer("goal_met", { mode: "boolean" }).notNull(),
    lessons: text("lessons").notNull(),
    kinds: text("kinds").notNull(),
  },
  (t) => [primaryKey({ columns: [t.analyticsId, t.day] }), index("idx_usage_days_day").on(t.day)],
);

/** Usage older than 180 days, per month and lesson, with no analytics id (written by the daily sweep with raw SQL). */
export const usageLessonMonths = sqliteTable(
  "usage_lesson_months",
  {
    month: text("month").notNull(),
    lessonId: text("lesson_id").notNull(),
    plays: integer("plays").notNull(),
    completions: integer("completions").notNull(),
    timedCompletions: integer("timed_completions").notNull(),
    activeSeconds: integer("active_seconds").notNull(),
  },
  (t) => [primaryKey({ columns: [t.month, t.lessonId] })],
);

/** Usage older than 180 days, per month: the day totals (written by the daily sweep with raw SQL). */
export const usageMonths = sqliteTable("usage_months", {
  month: text("month").primaryKey(),
  activeDays: integer("active_days").notNull(),
  lessonsDone: integer("lessons_done").notNull(),
  reviews: integer("reviews").notNull(),
  goalDays: integer("goal_days").notNull(),
});
