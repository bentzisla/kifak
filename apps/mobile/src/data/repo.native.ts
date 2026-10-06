import { emptyStreak, type CardJson, type StreakState, type XpLogEntry } from '@app/core';
import { eq, inArray, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { backupDatabaseSync, openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { createEventStore } from './db/eventStore';
import { backupDatabaseName, hasUserData, LATEST_VERSION, migrate, readVersion, type SqlExec, type SqlParam } from './db/migrations';
import { createTransactionRunner } from './db/transaction';
import { newId } from './ids';
import { canonicalIso, clamp01 } from './normalize';
import { defaultPath, defaultPrefs, type ProgressRepo, type UserPrefs } from './types';

export * from './types';

/*
 * SQLite repo (docs/02-architecture.md §4). The schema is versioned with `PRAGMA user_version` and managed by
 * the ordered migrations in `./db/migrations` (pure, tested against node:sqlite); `migrateDatabase` below runs
 * them when the database is opened. To change the schema, append a migration there (no drizzle-kit). The
 * Drizzle table definitions below are the query-side mirror of the latest schema and must be kept in step, except
 * for the event log (`events`, `completed_steps`, `sync_state`), which is queried through `./db/eventStore`.
 * `kv` is the device-local key/value store (challenge state, latency history).
 * Singleton tables (user_prefs, path, streak, sync_state) hold one row with id = 1.
 *
 * `item_state`, `xp_log`, `lesson_progress`, `streak` and `path` are caches that drive the UI; the source of truth
 * for sync is the `events` table, written in the same transaction (`transaction`) as those caches.
 */
const itemState = sqliteTable('item_state', {
  itemId: text('item_id').primaryKey(),
  fsrsCardJson: text('fsrs_card_json').notNull(),
  due: text('due').notNull(), // ISO-8601 UTC, sortable
});
const lessonProgress = sqliteTable('lesson_progress', {
  lessonId: text('lesson_id').primaryKey(),
  bestAccuracy: real('best_accuracy').notNull(),
  completedAt: text('completed_at').notNull(),
});
const path = sqliteTable('path', {
  id: integer('id').primaryKey(),
  nextLessonIndex: integer('next_lesson_index').notNull(),
  includeSection0: integer('include_section0', { mode: 'boolean' }).notNull(),
});
const xpLog = sqliteTable('xp_log', {
  id: integer('id').primaryKey({ autoIncrement: true }),
  amount: integer('amount').notNull(),
  source: text('source').notNull(),
  localDay: text('local_day').notNull(),
});
const streak = sqliteTable('streak', {
  id: integer('id').primaryKey(),
  current: integer('current').notNull(),
  longest: integer('longest').notNull(),
  lastDay: text('last_day'),
});
const userPrefs = sqliteTable('user_prefs', {
  id: integer('id').primaryKey(),
  name: text('name'),
  addressGender: text('address_gender').notNull(),
  includeSection0: integer('include_section0', { mode: 'boolean' }).notNull(),
  dailyGoalMinutes: integer('daily_goal_minutes').notNull(),
  translitOn: integer('translit_on', { mode: 'boolean' }),
  speechCheck: integer('speech_check', { mode: 'boolean' }).notNull(),
  audioOn: integer('audio_on', { mode: 'boolean' }).notNull(),
  micOn: integer('mic_on', { mode: 'boolean' }).notNull(),
  onboarded: integer('onboarded', { mode: 'boolean' }).notNull(),
  theme: text('theme').notNull().default('system'),
  arabicScale: real('arabic_scale').notNull().default(1),
  reminderEnabled: integer('reminder_enabled', { mode: 'boolean' }).notNull().default(false),
  reminderTime: text('reminder_time').notNull().default('20:00'),
  lastSeenVersion: text('last_seen_version'),
  typingInputMode: text('typing_input_mode').notNull().default('ar'),
  challenge: text('challenge').notNull().default('adaptive'),
});
const kv = sqliteTable('kv', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
});

/** Adapts expo-sqlite's synchronous API to the pure migration runner. */
function toSqlExec(sqlite: SQLiteDatabase): SqlExec {
  return {
    exec: (sql) => sqlite.execSync(sql),
    all: <T>(sql: string, ...params: SqlParam[]) => sqlite.getAllSync<T>(sql, ...params),
    run: (sql, ...params) => {
      sqlite.runSync(sql, ...params);
    },
    runMany: (sql, rows) => {
      const statement = sqlite.prepareSync(sql);
      try {
        for (const row of rows) statement.executeSync([...row]);
      } finally {
        statement.finalizeSync();
      }
    },
  };
}

/**
 * Copies the database to `arabic.backup-v<from>.db` (SQLite online backup) before a migration touches it.
 * A failed backup is logged and does not stop the migration: migrations are transactional and roll back on
 * error, so the backup is a second safety net, not a gate.
 */
function backupBeforeMigrating(sqlite: SQLiteDatabase, databaseName: string, fromVersion: number): void {
  try {
    const backup = openDatabaseSync(backupDatabaseName(databaseName, fromVersion));
    try {
      backupDatabaseSync({ sourceDatabase: sqlite, destDatabase: backup });
    } finally {
      backup.closeSync();
    }
  } catch (e) {
    console.warn('[db] backup before migration failed; continuing', e);
  }
}

/** Brings `sqlite` to the latest schema, backing it up first when it holds learner data and is behind. */
export function migrateDatabase(sqlite: SQLiteDatabase, databaseName: string): void {
  const exec = toSqlExec(sqlite);
  const from = readVersion(exec);
  if (from < LATEST_VERSION && hasUserData(exec)) backupBeforeMigrating(sqlite, databaseName, from);
  migrate(exec);
}

export function createRepo(databaseName = 'arabic.db'): ProgressRepo {
  const sqlite = openDatabaseSync(databaseName);
  migrateDatabase(sqlite, databaseName);
  const db = drizzle(sqlite);
  const eventStore = createEventStore(toSqlExec(sqlite), newId);
  const runTransaction = createTransactionRunner({
    begin: () => sqlite.execSync('BEGIN IMMEDIATE'),
    commit: () => sqlite.execSync('COMMIT'),
    rollback: () => sqlite.execSync('ROLLBACK'),
  });
  /** Runs `fn` in a transaction, or just joins the one `transaction()` already opened (SQLite cannot nest BEGIN). */
  const atomically = (fn: () => void): void => {
    if (sqlite.isInTransactionSync()) fn();
    else sqlite.withTransactionSync(fn);
  };

  return {
    async loadPrefs() {
      const row = db.select().from(userPrefs).where(eq(userPrefs.id, 1)).get();
      if (!row) return { ...defaultPrefs };
      return {
        name: row.name ?? undefined,
        addressGender: row.addressGender === 'f' ? 'f' : 'm',
        includeSection0: row.includeSection0,
        dailyGoalMinutes: row.dailyGoalMinutes as UserPrefs['dailyGoalMinutes'],
        translit: row.translitOn,
        speechCheck: row.speechCheck,
        audioOn: row.audioOn,
        micOn: row.micOn,
        onboarded: row.onboarded,
        theme: row.theme === 'light' || row.theme === 'dark' ? row.theme : 'system',
        arabicScale: row.arabicScale === 1.15 || row.arabicScale === 1.3 ? row.arabicScale : 1,
        reminderEnabled: row.reminderEnabled,
        reminderTime: row.reminderTime,
        lastSeenVersion: row.lastSeenVersion ?? undefined,
        typingInputMode: row.typingInputMode === 'translit' ? 'translit' : 'ar',
        challenge: row.challenge === 'gentle' ? 'gentle' : 'adaptive',
      };
    },
    async savePrefs(p) {
      const values = {
        id: 1,
        name: p.name ?? null,
        addressGender: p.addressGender,
        includeSection0: p.includeSection0,
        dailyGoalMinutes: p.dailyGoalMinutes,
        translitOn: p.translit,
        speechCheck: p.speechCheck,
        audioOn: p.audioOn,
        micOn: p.micOn,
        onboarded: p.onboarded,
        theme: p.theme,
        arabicScale: p.arabicScale,
        reminderEnabled: p.reminderEnabled,
        reminderTime: p.reminderTime,
        lastSeenVersion: p.lastSeenVersion ?? null,
        typingInputMode: p.typingInputMode,
        challenge: p.challenge,
      };
      db.insert(userPrefs).values(values).onConflictDoUpdate({ target: userPrefs.id, set: values }).run();
    },
    async getPath() {
      const row = db.select().from(path).where(eq(path.id, 1)).get();
      return row ? { nextIndex: row.nextLessonIndex, includeSection0: row.includeSection0 } : { ...defaultPath };
    },
    async setPath(p) {
      const values = { id: 1, nextLessonIndex: p.nextIndex, includeSection0: p.includeSection0 };
      db.insert(path).values(values).onConflictDoUpdate({ target: path.id, set: values }).run();
    },
    async appendXp(e: XpLogEntry) {
      db.insert(xpLog).values({ amount: e.amount, source: e.source, localDay: e.localDay }).run();
    },
    async xpOnDay(day) {
      const row = db
        .select({ total: sql<number>`coalesce(sum(${xpLog.amount}), 0)` })
        .from(xpLog)
        .where(eq(xpLog.localDay, day))
        .get();
      return row?.total ?? 0;
    },
    async xpByDay(sinceDay) {
      const rows = db
        .select({ day: xpLog.localDay, total: sql<number>`sum(${xpLog.amount})` })
        .from(xpLog)
        .where(sql`${xpLog.localDay} >= ${sinceDay}`)
        .groupBy(xpLog.localDay)
        .all();
      return Object.fromEntries(rows.map((r) => [r.day, r.total]));
    },
    async totalXp() {
      const row = db.select({ total: sql<number>`coalesce(sum(${xpLog.amount}), 0)` }).from(xpLog).get();
      return row?.total ?? 0;
    },
    async getStreak(): Promise<StreakState> {
      const row = db.select().from(streak).where(eq(streak.id, 1)).get();
      return row ? { current: row.current, longest: row.longest, lastDay: row.lastDay } : { ...emptyStreak };
    },
    async setStreak(s) {
      const values = { id: 1, current: s.current, longest: s.longest, lastDay: s.lastDay };
      db.insert(streak).values(values).onConflictDoUpdate({ target: streak.id, set: values }).run();
    },
    async getCards(ids) {
      const out: Record<string, CardJson> = {};
      if (ids && ids.length === 0) return out;
      const rows = ids
        ? db.select().from(itemState).where(inArray(itemState.itemId, [...ids])).all()
        : db.select().from(itemState).all();
      for (const r of rows) out[r.itemId] = JSON.parse(r.fsrsCardJson) as CardJson;
      return out;
    },
    async countCards() {
      const row = db.select({ n: sql<number>`count(*)` }).from(itemState).get();
      return row?.n ?? 0;
    },
    async upsertCards(cards) {
      atomically(() => {
        for (const { itemId, card } of cards) {
          const values = { itemId, fsrsCardJson: JSON.stringify(card), due: card.due };
          db.insert(itemState).values(values).onConflictDoUpdate({ target: itemState.itemId, set: values }).run();
        }
      });
    },
    async countDue(now) {
      const row = db
        .select({ n: sql<number>`count(*)` })
        .from(itemState)
        .where(lte(itemState.due, now.toISOString()))
        .get();
      return row?.n ?? 0;
    },
    async recordLessonCompletion({ lessonId, accuracy, now }) {
      const prev = db.select().from(lessonProgress).where(eq(lessonProgress.lessonId, lessonId)).get();
      const values = {
        lessonId,
        bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, accuracy),
        completedAt: prev?.completedAt ?? now.toISOString(),
      };
      db.insert(lessonProgress).values(values).onConflictDoUpdate({ target: lessonProgress.lessonId, set: values }).run();
    },
    async getLessonProgress() {
      return db.select().from(lessonProgress).all();
    },
    async upsertLessonProgress({ lessonId, bestAccuracy, completedAt }) {
      const at = canonicalIso(completedAt);
      const best = clamp01(bestAccuracy);
      const prev = db.select().from(lessonProgress).where(eq(lessonProgress.lessonId, lessonId)).get();
      const values = {
        lessonId,
        bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, best),
        completedAt: prev && Date.parse(prev.completedAt) <= Date.parse(at) ? prev.completedAt : at,
      };
      db.insert(lessonProgress).values(values).onConflictDoUpdate({ target: lessonProgress.lessonId, set: values }).run();
    },
    transaction: runTransaction,
    async appendEvent(event) {
      eventStore.appendEvent(event);
    },
    async appendEvents(events) {
      let added = 0;
      atomically(() => {
        added = eventStore.appendEvents(events);
      });
      return added;
    },
    async listEvents(opts) {
      return eventStore.listEvents(opts);
    },
    async markSynced(ids) {
      eventStore.markSynced(ids);
    },
    async markAllUnsynced() {
      atomically(() => eventStore.markAllUnsynced());
    },
    async countEvents() {
      return eventStore.countEvents();
    },
    async lastSessionFor(stepId, opts) {
      return eventStore.lastSession(stepId, opts);
    },
    async getKv(key) {
      return db.select().from(kv).where(eq(kv.key, key)).get()?.value ?? null;
    },
    async setKv(key, value) {
      db.insert(kv).values({ key, value }).onConflictDoUpdate({ target: kv.key, set: { value } }).run();
    },
    async getCompletedSteps() {
      return eventStore.getCompletedSteps();
    },
    async upsertCompletedStep(stepId, completedAt, accuracy) {
      eventStore.upsertCompletedStep(stepId, completedAt, accuracy);
    },
    async getSyncState() {
      return eventStore.getSyncState();
    },
    async renewDeviceId() {
      eventStore.renewDeviceId();
    },
    async setSyncState(partial) {
      eventStore.setSyncState(partial);
    },
    async resetAll() {
      atomically(() => {
        for (const t of [itemState, lessonProgress, path, xpLog, streak, userPrefs, kv]) db.delete(t).run();
        eventStore.clear();
      });
    },
  };
}

/** The repo of an account store: the database `arabic.<storeKey>.db` (`storeKey` as `storeKeyOf` makes it). */
export function createAccountRepo(storeKey: string): ProgressRepo {
  if (!/^[0-9a-z-]+$/.test(storeKey)) throw new RangeError('not a store key');
  return createRepo(`arabic.${storeKey}.db`);
}
