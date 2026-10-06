/*
 * Versioned SQLite migrations (ADR 0007 §3, plan WP A-01). PURE: no expo imports, so it runs unchanged
 * against expo-sqlite on the device and against `node:sqlite` in the tests.
 *
 * The schema version is `PRAGMA user_version`. Installs from before this file have `user_version = 0`
 * and some or all of the tables and columns of migration 1, so migration 1 is written to be safe on a
 * fresh database and on any of those installs.
 *
 * Rules for adding a migration (never edit one that has shipped):
 *   - append `{ version: N + 1, up }` to `MIGRATIONS`; versions are consecutive, starting at 1;
 *   - `up` may run any SQL; it runs inside the shared transaction, so a throw undoes it and every other
 *     pending migration, and `user_version` stays where it was;
 *   - do not use statements that cannot run inside a transaction (e.g. `VACUUM`, `PRAGMA foreign_keys`).
 */

/** Values the migrations bind as parameters (a subset that expo-sqlite and node:sqlite both accept). */
export type SqlParam = string | number | null;

/** The minimal synchronous SQL surface the migrations need. */
export interface SqlExec {
  /** Runs one or more statements; no parameters, no result. */
  exec(sql: string): void;
  /** Runs one statement and returns every row as a plain object. */
  all<T>(sql: string, ...params: SqlParam[]): T[];
  /** Runs one statement with parameters and discards the result. */
  run(sql: string, ...params: SqlParam[]): void;
  /**
   * Optional: runs one statement once per row of parameters, preparing it only once (a bulk insert). An implementation
   * that has no prepared statements leaves it out and callers loop over `run`.
   */
  runMany?(sql: string, rows: readonly (readonly SqlParam[])[]): void;
}

export type Migration = {
  /** Target `user_version` once this migration has run. */
  version: number;
  up(db: SqlExec): void;
};

/** Tables of the first release; `IF NOT EXISTS`, so existing installs are left untouched. */
const SCHEMA_V1_SQL = `
CREATE TABLE IF NOT EXISTS item_state (item_id TEXT PRIMARY KEY NOT NULL, fsrs_card_json TEXT NOT NULL, due TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS item_state_due ON item_state (due);
CREATE TABLE IF NOT EXISTS lesson_progress (lesson_id TEXT PRIMARY KEY NOT NULL, best_accuracy REAL NOT NULL, completed_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS path (id INTEGER PRIMARY KEY NOT NULL, next_lesson_index INTEGER NOT NULL, include_section0 INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS xp_log (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, amount INTEGER NOT NULL, source TEXT NOT NULL, local_day TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS xp_log_day ON xp_log (local_day);
CREATE TABLE IF NOT EXISTS streak (id INTEGER PRIMARY KEY NOT NULL, current INTEGER NOT NULL, longest INTEGER NOT NULL, last_day TEXT);
CREATE TABLE IF NOT EXISTS user_prefs (id INTEGER PRIMARY KEY NOT NULL, name TEXT, address_gender TEXT NOT NULL, include_section0 INTEGER NOT NULL, daily_goal_minutes INTEGER NOT NULL, translit_on INTEGER, speech_check INTEGER NOT NULL, audio_on INTEGER NOT NULL, mic_on INTEGER NOT NULL, onboarded INTEGER NOT NULL);
`;

/** `user_prefs` columns added after the first release, in the order they shipped. */
const USER_PREFS_ADDED_COLUMNS: readonly (readonly [column: string, definition: string])[] = [
  ['theme', "TEXT NOT NULL DEFAULT 'system'"],
  ['arabic_scale', 'REAL NOT NULL DEFAULT 1'],
  ['reminder_enabled', 'INTEGER NOT NULL DEFAULT 0'],
  ['reminder_time', "TEXT NOT NULL DEFAULT '20:00'"],
  ['last_seen_version', 'TEXT'],
  ['typing_input_mode', "TEXT NOT NULL DEFAULT 'ar'"],
];

/** Migration 1: the schema as of app 1.2.x. Idempotent, so it is a no-op on a fully up-to-date version-0 database. */
function migrateToV1(db: SqlExec): void {
  db.exec(SCHEMA_V1_SQL);
  // Columns added after the first release: ALTER TABLE only when missing (existing installs already have some or all).
  const have = new Set(db.all<{ name: string }>('PRAGMA table_info(user_prefs)').map((c) => c.name));
  for (const [column, definition] of USER_PREFS_ADDED_COLUMNS) {
    if (!have.has(column)) db.exec(`ALTER TABLE user_prefs ADD COLUMN ${column} ${definition}`);
  }
}

/**
 * Migration 2 (ADR 0007 §3, plan WP A-03b): the offline-first event log.
 *   - `events`: immutable `SyncEvent`s (session / baseline / prefs) as JSON in `payload`; `synced` = 0 until the server has it.
 *   - `completed_steps`: the path as a set of step ids (`lesson:u01.l1`, `checkpoint:u05`) with first completion time and best accuracy.
 *   - `sync_state`: one row (id 1): the server cursor, the last sync time and this device's id (a UUID, created at first use).
 * No data is copied here: step ids need course content, so the baseline event is built by the app at first launch
 * (`persist.ts`). `item_state`, `xp_log`, `lesson_progress`, `streak` and `path` stay as caches of the events.
 */
const SCHEMA_V2_SQL = `
CREATE TABLE IF NOT EXISTS events (id TEXT PRIMARY KEY NOT NULL, type TEXT NOT NULL, created_at TEXT NOT NULL, local_day TEXT, payload TEXT NOT NULL, synced INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS events_synced_created ON events (synced, created_at);
CREATE TABLE IF NOT EXISTS completed_steps (step_id TEXT PRIMARY KEY NOT NULL, completed_at TEXT NOT NULL, best_accuracy REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS sync_state (id INTEGER PRIMARY KEY NOT NULL, cursor TEXT, last_sync_at TEXT, device_id TEXT NOT NULL);
`;

function migrateToV2(db: SqlExec): void {
  db.exec(SCHEMA_V2_SQL);
}

/**
 * Migration 3 (ADR 0008, plan WP W1a): retention and challenge.
 *   - `user_prefs.challenge`: 'adaptive' (default) or 'gentle'; existing rows get the default.
 *   - `kv`: small device-local JSON blobs that belong to the learner but not to the event log: `challenge_state` (the
 *     per-skill accuracy windows and levels) and `latency_history` (the answer times behind the personal medians).
 *   - `events.step_id` + the index `events_step_created (step_id, created_at)`: the path step a session event belongs to,
 *     so "was this step played in the last 24 h with >= 95%?" (`lastSessionFor`, the XP replay rule) is an index lookup
 *     and not a scan of the whole log. `appendEvent` fills the column from now on; the events that already exist are
 *     backfilled here from their payload in JS (`JSON.parse`), so nothing depends on SQLite's JSON functions.
 * Safe on an install that has some of it already (`IF NOT EXISTS`; a column is added only when missing).
 */
const SCHEMA_V3_SQL = `
CREATE TABLE IF NOT EXISTS kv (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS events_step_created ON events (step_id, created_at);
`;

/** The `stepId` of a stored session payload, or undefined for anything else (a baseline, a prefs event, garbage). */
function stepIdOfPayload(payload: string): string | undefined {
  try {
    const parsed = JSON.parse(payload) as { type?: unknown; stepId?: unknown } | null;
    return parsed?.type === 'session' && typeof parsed.stepId === 'string' ? parsed.stepId : undefined;
  } catch {
    return undefined;
  }
}

function migrateToV3(db: SqlExec): void {
  const prefsColumns = new Set(db.all<{ name: string }>('PRAGMA table_info(user_prefs)').map((c) => c.name));
  if (!prefsColumns.has('challenge')) db.exec("ALTER TABLE user_prefs ADD COLUMN challenge TEXT NOT NULL DEFAULT 'adaptive'");

  const eventColumns = new Set(db.all<{ name: string }>('PRAGMA table_info(events)').map((c) => c.name));
  if (!eventColumns.has('step_id')) db.exec('ALTER TABLE events ADD COLUMN step_id TEXT');
  for (const row of db.all<{ id: string; payload: string }>("SELECT id, payload FROM events WHERE type = 'session' AND step_id IS NULL")) {
    const stepId = stepIdOfPayload(row.payload);
    if (stepId !== undefined) db.run('UPDATE events SET step_id = ? WHERE id = ?', stepId, row.id);
  }
  db.exec(SCHEMA_V3_SQL);
}

export const MIGRATIONS: readonly Migration[] = [
  { version: 1, up: migrateToV1 },
  { version: 2, up: migrateToV2 },
  { version: 3, up: migrateToV3 },
];

/** The `user_version` of a fully migrated database. */
export const LATEST_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.version;

/** The database's schema version (`PRAGMA user_version`; 0 for a new or pre-migration database). */
export function readVersion(db: SqlExec): number {
  return db.all<{ user_version: number }>('PRAGMA user_version')[0]?.user_version ?? 0;
}

/** True when the learner has progress worth backing up: any FSRS card or any XP entry. Safe on a database without these tables. */
export function hasUserData(db: SqlExec): boolean {
  for (const table of ['item_state', 'xp_log']) {
    const exists = db.all<{ n: number }>("SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name = ?", table)[0]?.n ?? 0;
    if (exists === 0) continue;
    if ((db.all<{ n: number }>(`SELECT count(*) AS n FROM ${table}`)[0]?.n ?? 0) > 0) return true;
  }
  return false;
}

/** `arabic.db` -> `arabic.backup-v0.db`; `arabic.<userId>.db` -> `arabic.<userId>.backup-v0.db`. */
export function backupDatabaseName(databaseName: string, fromVersion: number): string {
  return databaseName.replace(/(\.db)?$/, `.backup-v${fromVersion}.db`);
}

function assertValid(migrations: readonly Migration[]): void {
  migrations.forEach((m, i) => {
    if (m.version !== i + 1) throw new Error(`Migration versions must be consecutive from 1: found ${m.version} at position ${i + 1}`);
  });
}

/**
 * Brings the database up to the latest schema and returns the version it started at and the one it ended at.
 *
 * All pending migrations and the `user_version` bump run in ONE `BEGIN IMMEDIATE` transaction (SQLite DDL and
 * `user_version` are transactional): on any error everything is rolled back, the original error is rethrown, and
 * the database is exactly as it was. A database already at the latest version is not written to at all.
 *
 * A database NEWER than this build (the app was downgraded) is left alone: nothing runs and `to === from`.
 *
 * `migrations` is a parameter only so the tests can inject failing ones.
 */
export function migrate(db: SqlExec, migrations: readonly Migration[] = MIGRATIONS): { from: number; to: number } {
  assertValid(migrations);
  const latest = migrations[migrations.length - 1]?.version ?? 0;
  const from = readVersion(db);
  if (from >= latest) return { from, to: from };

  db.exec('BEGIN IMMEDIATE');
  try {
    for (const m of migrations) if (m.version > from) m.up(db);
    db.exec(`PRAGMA user_version = ${latest}`);
    db.exec('COMMIT');
  } catch (e) {
    try {
      db.exec('ROLLBACK');
    } catch {
      /* SQLite may already have rolled back on its own; the original error is the one to report */
    }
    throw e;
  }
  return { from, to: latest };
}
