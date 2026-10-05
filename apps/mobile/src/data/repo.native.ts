import { emptyStreak, type CardJson, type StreakState, type XpLogEntry } from '@app/core';
import { eq, inArray, lte, sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/expo-sqlite';
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import { openDatabaseSync, type SQLiteDatabase } from 'expo-sqlite';

import { defaultPath, defaultPrefs, type ProgressRepo, type UserPrefs } from './types';

export * from './types';

/*
 * SQLite repo (docs/02-architecture.md §4). Schema management is deliberately minimal: no
 * drizzle-kit migrations. `initSchema` runs `CREATE TABLE IF NOT EXISTS` on every start, so
 * adding a table is safe; changing an existing table needs a manual `ALTER TABLE` step added
 * to `initSchema` guarded by `PRAGMA user_version`.
 * Singleton tables (user_prefs, path, streak) hold one row with id = 1.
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
});

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS item_state (item_id TEXT PRIMARY KEY NOT NULL, fsrs_card_json TEXT NOT NULL, due TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS item_state_due ON item_state (due);
CREATE TABLE IF NOT EXISTS lesson_progress (lesson_id TEXT PRIMARY KEY NOT NULL, best_accuracy REAL NOT NULL, completed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS path (id INTEGER PRIMARY KEY NOT NULL, next_lesson_index INTEGER NOT NULL, include_section0 INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS xp_log (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, amount INTEGER NOT NULL, source TEXT NOT NULL, local_day TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS xp_log_day ON xp_log (local_day);
CREATE TABLE IF NOT EXISTS streak (id INTEGER PRIMARY KEY NOT NULL, current INTEGER NOT NULL, longest INTEGER NOT NULL, last_day TEXT);
CREATE TABLE IF NOT EXISTS user_prefs (id INTEGER PRIMARY KEY NOT NULL, name TEXT, address_gender TEXT NOT NULL, include_section0 INTEGER NOT NULL, daily_goal_minutes INTEGER NOT NULL, translit_on INTEGER, speech_check INTEGER NOT NULL, audio_on INTEGER NOT NULL, mic_on INTEGER NOT NULL, onboarded INTEGER NOT NULL);
`;

export function initSchema(sqlite: SQLiteDatabase): void {
  sqlite.execSync(SCHEMA_SQL);
  // Columns added after the first release: ALTER TABLE only when missing (existing installs already have the table).
  const have = new Set(sqlite.getAllSync<{ name: string }>('PRAGMA table_info(user_prefs)').map((c) => c.name));
  const added: [string, string][] = [
    ['theme', "TEXT NOT NULL DEFAULT 'system'"],
    ['arabic_scale', 'REAL NOT NULL DEFAULT 1'],
    ['reminder_enabled', 'INTEGER NOT NULL DEFAULT 0'],
    ['reminder_time', "TEXT NOT NULL DEFAULT '20:00'"],
    ['last_seen_version', 'TEXT'],
    ['typing_input_mode', "TEXT NOT NULL DEFAULT 'ar'"],
  ];
  for (const [col, def] of added) {
    if (!have.has(col)) sqlite.execSync(`ALTER TABLE user_prefs ADD COLUMN ${col} ${def}`);
  }
}

export function createRepo(databaseName = 'arabic.db'): ProgressRepo {
  const sqlite = openDatabaseSync(databaseName);
  initSchema(sqlite);
  const db = drizzle(sqlite);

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
      db.transaction((tx) => {
        for (const { itemId, card } of cards) {
          const values = { itemId, fsrsCardJson: JSON.stringify(card), due: card.due };
          tx.insert(itemState).values(values).onConflictDoUpdate({ target: itemState.itemId, set: values }).run();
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
    async resetAll() {
      db.transaction((tx) => {
        for (const t of [itemState, lessonProgress, path, xpLog, streak, userPrefs]) tx.delete(t).run();
      });
    },
  };
}
