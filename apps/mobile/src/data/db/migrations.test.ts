import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { backupDatabaseName, hasUserData, LATEST_VERSION, MIGRATIONS, migrate, readVersion, type Migration, type SqlExec } from './migrations';

// Vite cannot resolve the prefix-only builtin `node:sqlite` with a static import, so load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

/** Adapts node:sqlite to the same minimal interface the app implements over expo-sqlite. */
function sqlExec(db: InstanceType<typeof DatabaseSync>): SqlExec {
  return {
    exec: (sql) => db.exec(sql),
    all: <T>(sql: string, ...params: (string | number | null)[]) => db.prepare(sql).all(...params).map((row) => ({ ...row })) as T[],
    run: (sql, ...params) => {
      db.prepare(sql).run(...params);
    },
  };
}

function memoryDb() {
  const raw = new DatabaseSync(':memory:');
  return { raw, db: sqlExec(raw) };
}

/** Frozen copy of the first-release schema (the app before any `ALTER TABLE`): do not edit when the schema moves on. */
const FIRST_RELEASE_SQL = `
CREATE TABLE item_state (item_id TEXT PRIMARY KEY NOT NULL, fsrs_card_json TEXT NOT NULL, due TEXT NOT NULL);
CREATE INDEX item_state_due ON item_state (due);
CREATE TABLE lesson_progress (lesson_id TEXT PRIMARY KEY NOT NULL, best_accuracy REAL NOT NULL, completed_at TEXT NOT NULL);
CREATE TABLE path (id INTEGER PRIMARY KEY NOT NULL, next_lesson_index INTEGER NOT NULL, include_section0 INTEGER NOT NULL);
CREATE TABLE xp_log (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, amount INTEGER NOT NULL, source TEXT NOT NULL, local_day TEXT NOT NULL);
CREATE INDEX xp_log_day ON xp_log (local_day);
CREATE TABLE streak (id INTEGER PRIMARY KEY NOT NULL, current INTEGER NOT NULL, longest INTEGER NOT NULL, last_day TEXT);
CREATE TABLE user_prefs (id INTEGER PRIMARY KEY NOT NULL, name TEXT, address_gender TEXT NOT NULL, include_section0 INTEGER NOT NULL, daily_goal_minutes INTEGER NOT NULL, translit_on INTEGER, speech_check INTEGER NOT NULL, audio_on INTEGER NOT NULL, mic_on INTEGER NOT NULL, onboarded INTEGER NOT NULL);
`;

/** A learner's data as the first release wrote it. */
const FIRST_RELEASE_ROWS_SQL = `
INSERT INTO item_state VALUES ('w.salam', '{"due":"2026-01-02T00:00:00.000Z","stability":3}', '2026-01-02T00:00:00.000Z'), ('w.shukran', '{"due":"2026-01-05T00:00:00.000Z","stability":9}', '2026-01-05T00:00:00.000Z');
INSERT INTO lesson_progress VALUES ('u01.l1', 0.9, '2026-01-01T10:00:00.000Z');
INSERT INTO path VALUES (1, 4, 1);
INSERT INTO xp_log (amount, source, local_day) VALUES (10, 'lesson', '2026-01-01'), (5, 'review', '2026-01-02');
INSERT INTO streak VALUES (1, 2, 3, '2026-01-02');
INSERT INTO user_prefs VALUES (1, 'Dana', 'f', 0, 20, 1, 0, 1, 0, 1);
`;

const USER_PREFS_COLUMNS_V1 = [
  'id',
  'name',
  'address_gender',
  'include_section0',
  'daily_goal_minutes',
  'translit_on',
  'speech_check',
  'audio_on',
  'mic_on',
  'onboarded',
  'theme',
  'arabic_scale',
  'reminder_enabled',
  'reminder_time',
  'last_seen_version',
  'typing_input_mode',
];

/** Every table of the latest schema, sorted by name (the order `tables()` returns). */
const ALL_TABLES = ['completed_steps', 'events', 'item_state', 'lesson_progress', 'path', 'streak', 'sync_state', 'user_prefs', 'xp_log'];
/** The tables migration 2 adds. */
const EVENT_TABLES = ['completed_steps', 'events', 'sync_state'];

const tables = (db: SqlExec) =>
  db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name);
const indexes = (db: SqlExec) =>
  db.all<{ name: string }>("SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((r) => r.name);
const columns = (db: SqlExec, table: string) => db.all<{ name: string }>(`PRAGMA table_info(${table})`).map((c) => c.name);

/** Everything a learner could lose, as plain rows. */
function snapshot(db: SqlExec) {
  return {
    item_state: db.all('SELECT * FROM item_state ORDER BY item_id'),
    lesson_progress: db.all('SELECT * FROM lesson_progress ORDER BY lesson_id'),
    path: db.all('SELECT * FROM path'),
    xp_log: db.all('SELECT * FROM xp_log ORDER BY id'),
    streak: db.all('SELECT * FROM streak'),
  };
}

describe('MIGRATIONS', () => {
  it('has consecutive versions from 1 and LATEST_VERSION is the last one', () => {
    expect(MIGRATIONS.map((m) => m.version)).toEqual(MIGRATIONS.map((_, i) => i + 1));
    expect(LATEST_VERSION).toBe(MIGRATIONS.length);
  });
});

describe('migrate: fresh database', () => {
  it('creates every table, index and column and sets the version', () => {
    const { db } = memoryDb();
    expect(readVersion(db)).toBe(0);

    expect(migrate(db)).toEqual({ from: 0, to: LATEST_VERSION });

    expect(readVersion(db)).toBe(LATEST_VERSION);
    expect(tables(db)).toEqual(ALL_TABLES);
    expect(indexes(db)).toEqual(['events_synced_created', 'item_state_due', 'xp_log_day']);
    expect(columns(db, 'user_prefs')).toEqual(USER_PREFS_COLUMNS_V1);
  });

  it('gives a new user_prefs row the column defaults', () => {
    const { db } = memoryDb();
    migrate(db);
    db.run('INSERT INTO user_prefs (id, address_gender, include_section0, daily_goal_minutes, speech_check, audio_on, mic_on, onboarded) VALUES (1, ?, 1, 10, 1, 1, 1, 0)', 'm');
    expect(db.all('SELECT theme, arabic_scale, reminder_enabled, reminder_time, last_seen_version, typing_input_mode FROM user_prefs')).toEqual([
      { theme: 'system', arabic_scale: 1, reminder_enabled: 0, reminder_time: '20:00', last_seen_version: null, typing_input_mode: 'ar' },
    ]);
  });
});

describe('migrate: existing installs (user_version 0)', () => {
  it('keeps every row of a first-release database and adds the later columns with their defaults', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    expect(columns(db, 'user_prefs')).not.toContain('theme');
    const before = snapshot(db);

    expect(migrate(db)).toEqual({ from: 0, to: LATEST_VERSION });

    expect(readVersion(db)).toBe(LATEST_VERSION);
    expect(snapshot(db)).toEqual(before);
    expect(columns(db, 'user_prefs')).toEqual(USER_PREFS_COLUMNS_V1);
    expect(db.all('SELECT * FROM user_prefs')).toEqual([
      {
        id: 1,
        name: 'Dana',
        address_gender: 'f',
        include_section0: 0,
        daily_goal_minutes: 20,
        translit_on: 1,
        speech_check: 0,
        audio_on: 1,
        mic_on: 0,
        onboarded: 1,
        theme: 'system',
        arabic_scale: 1,
        reminder_enabled: 0,
        reminder_time: '20:00',
        last_seen_version: null,
        typing_input_mode: 'ar',
      },
    ]);
  });

  it('only adds the columns that are missing on a partly upgraded install', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    // An install from the middle of the history: the first two later columns exist, the rest do not.
    raw.exec("ALTER TABLE user_prefs ADD COLUMN theme TEXT NOT NULL DEFAULT 'system'");
    raw.exec('ALTER TABLE user_prefs ADD COLUMN arabic_scale REAL NOT NULL DEFAULT 1');
    raw.exec("UPDATE user_prefs SET theme = 'dark', arabic_scale = 1.3");
    const before = snapshot(db);

    migrate(db);

    expect(snapshot(db)).toEqual(before);
    expect(columns(db, 'user_prefs')).toEqual(USER_PREFS_COLUMNS_V1);
    expect(db.all('SELECT theme, arabic_scale, reminder_time, typing_input_mode FROM user_prefs')).toEqual([
      { theme: 'dark', arabic_scale: 1.3, reminder_time: '20:00', typing_input_mode: 'ar' },
    ]);
  });

  it('is a no-op for a current-schema database that was never versioned (the usual install today)', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    migrate(db);
    raw.exec('PRAGMA user_version = 0'); // what the app left behind before versioning existed
    raw.exec("UPDATE user_prefs SET theme = 'dark', last_seen_version = '1.2.0', typing_input_mode = 'translit'");
    const before = { ...snapshot(db), prefs: db.all('SELECT * FROM user_prefs') };

    expect(migrate(db)).toEqual({ from: 0, to: LATEST_VERSION });

    expect({ ...snapshot(db), prefs: db.all('SELECT * FROM user_prefs') }).toEqual(before);
    expect(readVersion(db)).toBe(LATEST_VERSION);
  });

  it('handles a database that is missing some tables', () => {
    const { raw, db } = memoryDb();
    raw.exec('CREATE TABLE item_state (item_id TEXT PRIMARY KEY NOT NULL, fsrs_card_json TEXT NOT NULL, due TEXT NOT NULL)');
    raw.exec("INSERT INTO item_state VALUES ('w.salam', '{}', '2026-01-02T00:00:00.000Z')");

    migrate(db);

    expect(tables(db)).toEqual(ALL_TABLES);
    expect(db.all('SELECT item_id FROM item_state')).toEqual([{ item_id: 'w.salam' }]);
  });
});

describe('migration 2: the event log', () => {
  const rows = (db: SqlExec, table: string) => db.all(`SELECT * FROM ${table}`);

  it('creates events, completed_steps and sync_state with the agreed columns and the (synced, created_at) index', () => {
    const { db } = memoryDb();
    migrate(db);

    expect(columns(db, 'events')).toEqual(['id', 'type', 'created_at', 'local_day', 'payload', 'synced']);
    expect(columns(db, 'completed_steps')).toEqual(['step_id', 'completed_at', 'best_accuracy']);
    expect(columns(db, 'sync_state')).toEqual(['id', 'cursor', 'last_sync_at', 'device_id']);
    expect(db.all("SELECT sql FROM sqlite_master WHERE name = 'events_synced_created'")).toEqual([
      { sql: 'CREATE INDEX events_synced_created ON events (synced, created_at)' },
    ]);
    for (const table of EVENT_TABLES) expect(rows(db, table)).toEqual([]);
  });

  it('applies the column defaults and constraints', () => {
    const { db } = memoryDb();
    migrate(db);

    db.run("INSERT INTO events (id, type, created_at, payload) VALUES ('e1', 'session', '2026-10-05T08:00:00.000Z', '{}')");
    db.run("INSERT INTO completed_steps (step_id, completed_at) VALUES ('lesson:u01.l1', '2026-10-05T08:00:00.000Z')");
    expect(rows(db, 'events')).toEqual([
      { id: 'e1', type: 'session', created_at: '2026-10-05T08:00:00.000Z', local_day: null, payload: '{}', synced: 0 },
    ]);
    expect(rows(db, 'completed_steps')).toEqual([{ step_id: 'lesson:u01.l1', completed_at: '2026-10-05T08:00:00.000Z', best_accuracy: 0 }]);

    expect(() => db.run("INSERT INTO events (id, type, created_at, payload) VALUES ('e1', 'session', 'x', '{}')")).toThrow(); // id is the primary key
    expect(() => db.run("INSERT INTO events (id, type, created_at) VALUES ('e2', 'session', 'x')")).toThrow(); // payload is required
    expect(() => db.run('INSERT INTO sync_state (id) VALUES (1)')).toThrow(); // device_id is required
    db.run("INSERT INTO sync_state (id, device_id) VALUES (1, 'device-1')");
    expect(rows(db, 'sync_state')).toEqual([{ id: 1, cursor: null, last_sync_at: null, device_id: 'device-1' }]);
  });

  it('upgrades a version-1 database with learner data without touching it', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    expect(migrate(db, MIGRATIONS.slice(0, 1))).toEqual({ from: 0, to: 1 }); // the app as it shipped before this migration
    raw.exec("UPDATE user_prefs SET theme = 'dark', last_seen_version = '1.2.0'");
    expect(readVersion(db)).toBe(1);
    expect(tables(db)).not.toContain('events');
    const before = { ...snapshot(db), prefs: rows(db, 'user_prefs') };

    expect(migrate(db)).toEqual({ from: 1, to: 2 });

    expect(readVersion(db)).toBe(2);
    expect({ ...snapshot(db), prefs: rows(db, 'user_prefs') }).toEqual(before);
    expect(tables(db)).toEqual(ALL_TABLES);
    for (const table of EVENT_TABLES) expect(rows(db, table)).toEqual([]); // no backfill in SQL: the app builds the baseline
  });

  it('goes straight from a first-release (version 0) database to version 2 with the data intact', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    const before = snapshot(db);

    expect(migrate(db)).toEqual({ from: 0, to: 2 });

    expect(snapshot(db)).toEqual(before);
    expect(tables(db)).toEqual(ALL_TABLES);
  });

  it('is safe to run twice and keeps events that were already written', () => {
    const { db } = memoryDb();
    migrate(db);
    db.run("INSERT INTO events (id, type, created_at, payload, synced) VALUES ('e1', 'baseline', '2026-10-05T08:00:00.000Z', '{}', 1)");
    db.run("INSERT INTO sync_state (id, cursor, device_id) VALUES (1, 'c1', 'device-1')");

    MIGRATIONS[1]!.up(db); // IF NOT EXISTS: running the body again changes nothing

    expect(rows(db, 'events')).toHaveLength(1);
    expect(rows(db, 'sync_state')).toEqual([{ id: 1, cursor: 'c1', last_sync_at: null, device_id: 'device-1' }]);
  });

  it('is undone as a whole when it fails after creating a table', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    migrate(db, MIGRATIONS.slice(0, 1));
    const before = snapshot(db);
    const broken: Migration[] = [
      MIGRATIONS[0]!,
      {
        version: 2,
        up(d) {
          MIGRATIONS[1]!.up(d);
          throw new Error('after creating the event tables');
        },
      },
    ];

    expect(() => migrate(db, broken)).toThrow('after creating the event tables');

    expect(readVersion(db)).toBe(1);
    expect(tables(db)).not.toContain('events');
    expect(snapshot(db)).toEqual(before);
  });
});

describe('migrate: repeat runs', () => {
  it('running twice is a no-op the second time', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    migrate(db);
    const after = { ...snapshot(db), prefs: db.all('SELECT * FROM user_prefs'), tables: tables(db), indexes: indexes(db) };

    expect(migrate(db)).toEqual({ from: LATEST_VERSION, to: LATEST_VERSION });

    expect({ ...snapshot(db), prefs: db.all('SELECT * FROM user_prefs'), tables: tables(db), indexes: indexes(db) }).toEqual(after);
    expect(readVersion(db)).toBe(LATEST_VERSION);
  });

  it('does not run any migration, nor open a transaction, on an up-to-date database', () => {
    const { db } = memoryDb();
    migrate(db);
    const statements: string[] = [];
    const spy: SqlExec = { ...db, exec: (sql) => (statements.push(sql), db.exec(sql)) };
    migrate(spy);

    expect(statements).toEqual([]);
  });

  it('leaves a database from a newer build alone', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(`PRAGMA user_version = ${LATEST_VERSION + 5}`);

    expect(migrate(db)).toEqual({ from: LATEST_VERSION + 5, to: LATEST_VERSION + 5 });

    expect(readVersion(db)).toBe(LATEST_VERSION + 5);
    expect(columns(db, 'user_prefs')).not.toContain('theme');
  });
});

describe('migrate: failure', () => {
  it('rolls back every pending migration and leaves user_version unchanged, then rethrows', () => {
    const { raw, db } = memoryDb();
    raw.exec(FIRST_RELEASE_SQL);
    raw.exec(FIRST_RELEASE_ROWS_SQL);
    const before = snapshot(db);
    const failing: Migration[] = [
      ...MIGRATIONS,
      {
        version: MIGRATIONS.length + 1,
        up(d) {
          d.exec('CREATE TABLE half_done (id INTEGER)');
          d.run('DELETE FROM xp_log');
          throw new Error('boom');
        },
      },
    ];

    expect(() => migrate(db, failing)).toThrow('boom');

    expect(readVersion(db)).toBe(0);
    expect(tables(db)).not.toContain('half_done');
    expect(columns(db, 'user_prefs')).not.toContain('theme'); // migration 1, which ran first, was undone too
    expect(snapshot(db)).toEqual(before);
    expect(raw.isTransaction).toBe(false);
  });

  it('keeps the earlier version when only the newer migration fails', () => {
    const { raw, db } = memoryDb();
    migrate(db); // at the latest real version
    raw.exec("INSERT INTO streak VALUES (1, 1, 1, '2026-01-01')");
    const failing: Migration[] = [
      ...MIGRATIONS,
      {
        version: MIGRATIONS.length + 1,
        up(d) {
          d.exec('ALTER TABLE streak ADD COLUMN extra TEXT');
          d.exec('THIS IS NOT SQL');
        },
      },
    ];

    expect(() => migrate(db, failing)).toThrow();

    expect(readVersion(db)).toBe(LATEST_VERSION);
    expect(columns(db, 'streak')).not.toContain('extra');
    expect(db.all('SELECT * FROM streak')).toEqual([{ id: 1, current: 1, longest: 1, last_day: '2026-01-01' }]);
  });

  it('can be retried after the cause is fixed', () => {
    const { db } = memoryDb();
    let fail = true;
    const flaky: Migration[] = [
      ...MIGRATIONS,
      {
        version: MIGRATIONS.length + 1,
        up(d) {
          d.exec('CREATE TABLE later (id INTEGER)');
          if (fail) throw new Error('first attempt');
        },
      },
    ];

    expect(() => migrate(db, flaky)).toThrow('first attempt');
    fail = false;

    expect(migrate(db, flaky)).toEqual({ from: 0, to: MIGRATIONS.length + 1 });
    expect(tables(db)).toContain('later');
    expect(readVersion(db)).toBe(MIGRATIONS.length + 1);
  });

  it('rejects a migration list whose versions are not consecutive', () => {
    const { db } = memoryDb();
    expect(() => migrate(db, [{ version: 2, up() {} }])).toThrow(/consecutive/);
    expect(readVersion(db)).toBe(0);
  });
});

describe('hasUserData', () => {
  it('is false for a database without tables, and for empty tables', () => {
    const { db } = memoryDb();
    expect(hasUserData(db)).toBe(false);
    migrate(db);
    expect(hasUserData(db)).toBe(false);
  });

  it('is true once item_state or xp_log has a row, even before migrating', () => {
    const a = memoryDb();
    a.raw.exec(FIRST_RELEASE_SQL);
    a.raw.exec("INSERT INTO item_state VALUES ('w.salam', '{}', '2026-01-02T00:00:00.000Z')");
    expect(hasUserData(a.db)).toBe(true);

    const b = memoryDb();
    b.raw.exec(FIRST_RELEASE_SQL);
    b.raw.exec("INSERT INTO xp_log (amount, source, local_day) VALUES (10, 'lesson', '2026-01-01')");
    expect(hasUserData(b.db)).toBe(true);
  });
});

describe('backupDatabaseName', () => {
  it('inserts the schema version before the .db extension', () => {
    expect(backupDatabaseName('arabic.db', 0)).toBe('arabic.backup-v0.db');
    expect(backupDatabaseName('arabic.u123.db', 2)).toBe('arabic.u123.backup-v2.db');
    expect(backupDatabaseName('arabic', 1)).toBe('arabic.backup-v1.db');
  });
});
