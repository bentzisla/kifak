import { newCard, review } from '@app/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite', async () => (await import('./testing/fakeExpoSqlite')).fakeExpoSqliteModule());
// `drizzle-orm/expo-sqlite` also re-exports a live-query module that imports the real expo-sqlite; the repo only needs the driver.
vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));

import { MIGRATIONS, migrate, readVersion, type SqlExec } from './db/migrations';
import { defineDeviceStateContract, defineEventLogContract, defineLessonProgressContract, session } from './eventLogContract';
import { createRepo } from './repo.native';
import { fakeExpoSqliteState, FakeSQLiteDatabase } from './testing/fakeExpoSqlite';

/*
 * The REAL `repo.native.ts` (Drizzle's expo driver, the real migrations, the event store and the transaction runner)
 * on node:sqlite through a fake `expo-sqlite`. What it cannot show is expo-sqlite's native layer itself.
 */

let n = 0;
const freshName = () => `native-repo-${++n}.db`;

const exec = (db: FakeSQLiteDatabase): SqlExec => ({
  exec: (sql) => db.execSync(sql),
  all: (sql, ...params) => db.getAllSync(sql, ...params),
  run: (sql, ...params) => void db.runSync(sql, ...params),
});

beforeEach(() => {
  fakeExpoSqliteState.backups.length = 0;
});

defineEventLogContract('native repo', () => createRepo(freshName()));
defineDeviceStateContract('native repo', () => createRepo(freshName()));
defineLessonProgressContract('native repo', () => createRepo(freshName()));

describe('native repo: everything that existed before the event log still works', () => {
  it('round-trips cards, XP, streak, path, lesson progress and prefs', async () => {
    const repo = createRepo(freshName());
    const card = review(newCard(new Date('2026-10-01T08:00:00Z')), 'good', new Date('2026-10-01T08:00:00Z'));

    await repo.upsertCards([{ itemId: 'w.a', card }]);
    await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
    await repo.appendXp({ amount: 5, source: 'review', localDay: '2026-10-06' });
    await repo.setStreak({ current: 2, longest: 3, lastDay: '2026-10-06' });
    await repo.setPath({ nextIndex: 4, includeSection0: false });
    await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.5, now: new Date('2026-10-05T08:00:00Z') });
    await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.9, now: new Date('2026-10-06T08:00:00Z') });
    await repo.savePrefs({ ...(await repo.loadPrefs()), name: 'Dana', onboarded: true });

    expect(await repo.getCards()).toEqual({ 'w.a': card });
    expect(await repo.countCards()).toBe(1);
    expect(await repo.countDue(new Date('2030-01-01T00:00:00Z'))).toBe(1);
    expect(await repo.totalXp()).toBe(15);
    expect(await repo.xpOnDay('2026-10-05')).toBe(10);
    expect(await repo.xpByDay('2026-10-06')).toEqual({ '2026-10-06': 5 });
    expect(await repo.getStreak()).toEqual({ current: 2, longest: 3, lastDay: '2026-10-06' });
    expect(await repo.getPath()).toEqual({ nextIndex: 4, includeSection0: false });
    expect(await repo.getLessonProgress()).toEqual([{ lessonId: 'u01.l1', bestAccuracy: 0.9, completedAt: '2026-10-05T08:00:00.000Z' }]);
    expect(await repo.loadPrefs()).toMatchObject({ name: 'Dana', onboarded: true });
  });

  it('stores the challenge pref (adaptive by default) and reads any other value as adaptive', async () => {
    const name = freshName();
    const repo = createRepo(name);
    expect((await repo.loadPrefs()).challenge).toBe('adaptive');

    await repo.savePrefs({ ...(await repo.loadPrefs()), challenge: 'gentle' });
    expect((await repo.loadPrefs()).challenge).toBe('gentle');
    await repo.savePrefs({ ...(await repo.loadPrefs()), challenge: 'adaptive' });
    expect((await repo.loadPrefs()).challenge).toBe('adaptive');

    fakeExpoSqliteState.databases.get(name)!.execSync("UPDATE user_prefs SET challenge = 'brutal'");
    expect((await repo.loadPrefs()).challenge).toBe('adaptive');
  });

  it('upsertCards on its own is atomic: a bad row undoes the rows before it', async () => {
    const repo = createRepo(freshName());
    const card = newCard(new Date('2026-10-01T08:00:00Z'));
    const circular: Record<string, unknown> = {};
    circular.self = circular;

    await expect(
      repo.upsertCards([
        { itemId: 'w.a', card },
        { itemId: 'w.b', card: circular as never }, // JSON.stringify throws
      ]),
    ).rejects.toThrow();

    expect(await repo.countCards()).toBe(0);
  });

  it('upsertCards inside a transaction joins it instead of starting a nested one, and is undone with it', async () => {
    const repo = createRepo(freshName());
    const card = newCard(new Date('2026-10-01T08:00:00Z'));

    await repo.transaction(async () => {
      await repo.upsertCards([{ itemId: 'w.a', card }]);
      await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    });
    expect(await repo.countCards()).toBe(1);

    await expect(
      repo.transaction(async () => {
        await repo.upsertCards([{ itemId: 'w.b', card }]);
        await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');

    expect(Object.keys(await repo.getCards())).toEqual(['w.a']);
    expect(await repo.totalXp()).toBe(0);
  });

  it('resetAll empties every table, including the event log, and keeps only the device id', async () => {
    const repo = createRepo(freshName());
    const { deviceId } = await repo.getSyncState();
    await repo.upsertCards([{ itemId: 'w.a', card: newCard(new Date('2026-10-01T08:00:00Z')) }]);
    await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-05' });
    await repo.setStreak({ current: 1, longest: 1, lastDay: '2026-10-05' });
    await repo.setPath({ nextIndex: 3, includeSection0: true });
    await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 1, now: new Date('2026-10-05T08:00:00Z') });
    await repo.savePrefs({ ...(await repo.loadPrefs()), name: 'Dana' });
    await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 1);
    await repo.setSyncState({ cursor: 'c1', lastSyncAt: '2026-10-05T08:00:00.000Z' });
    await repo.setKv('challenge_state', '{}');

    await repo.resetAll();

    expect(await repo.getKv('challenge_state')).toBeNull();
    expect(await repo.countCards()).toBe(0);
    expect(await repo.totalXp()).toBe(0);
    expect(await repo.getStreak()).toEqual({ current: 0, longest: 0, lastDay: null });
    expect(await repo.getPath()).toEqual({ nextIndex: 0, includeSection0: true });
    expect(await repo.getLessonProgress()).toEqual([]);
    expect((await repo.loadPrefs()).name).toBeUndefined();
    expect(await repo.countEvents()).toBe(0);
    expect((await repo.getCompletedSteps()).size).toBe(0);
    expect(await repo.getSyncState()).toEqual({ deviceId, cursor: null, lastSyncAt: null });
  });
});

describe('native repo: opening an existing database', () => {
  /** The schema and a learner's rows as the first release left them (before any migration). */
  const FIRST_RELEASE = `
    CREATE TABLE item_state (item_id TEXT PRIMARY KEY NOT NULL, fsrs_card_json TEXT NOT NULL, due TEXT NOT NULL);
    CREATE TABLE lesson_progress (lesson_id TEXT PRIMARY KEY NOT NULL, best_accuracy REAL NOT NULL, completed_at TEXT NOT NULL);
    CREATE TABLE path (id INTEGER PRIMARY KEY NOT NULL, next_lesson_index INTEGER NOT NULL, include_section0 INTEGER NOT NULL);
    CREATE TABLE xp_log (id INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, amount INTEGER NOT NULL, source TEXT NOT NULL, local_day TEXT NOT NULL);
    CREATE TABLE streak (id INTEGER PRIMARY KEY NOT NULL, current INTEGER NOT NULL, longest INTEGER NOT NULL, last_day TEXT);
    CREATE TABLE user_prefs (id INTEGER PRIMARY KEY NOT NULL, name TEXT, address_gender TEXT NOT NULL, include_section0 INTEGER NOT NULL, daily_goal_minutes INTEGER NOT NULL, translit_on INTEGER, speech_check INTEGER NOT NULL, audio_on INTEGER NOT NULL, mic_on INTEGER NOT NULL, onboarded INTEGER NOT NULL);
    INSERT INTO item_state VALUES ('w.a', '{"due":"2026-10-02T00:00:00.000Z","stability":3}', '2026-10-02T00:00:00.000Z');
    INSERT INTO lesson_progress VALUES ('u01.l1', 0.9, '2026-10-01T10:00:00.000Z');
    INSERT INTO path VALUES (1, 2, 1);
    INSERT INTO xp_log (amount, source, local_day) VALUES (10, 'lesson', '2026-10-01');
    INSERT INTO streak VALUES (1, 1, 1, '2026-10-01');
  `;

  function prefill(name: string, upTo?: number) {
    const db = fakeExpoSqliteState.databases.get(name) ?? new FakeSQLiteDatabase();
    fakeExpoSqliteState.databases.set(name, db);
    db.execSync(FIRST_RELEASE);
    if (upTo) migrate(exec(db), MIGRATIONS.slice(0, upTo));
    return db;
  }

  it('migrates a version-0 install to the latest version, backs it up first, and keeps every row', async () => {
    const db = prefill('legacy-v0.db');

    const repo = createRepo('legacy-v0.db');

    expect(readVersion(exec(db))).toBe(MIGRATIONS.length);
    expect(fakeExpoSqliteState.backups).toEqual([['legacy-v0.db', 'legacy-v0.backup-v0.db']]);
    expect(await repo.getPath()).toEqual({ nextIndex: 2, includeSection0: true });
    expect(await repo.totalXp()).toBe(10);
    expect(await repo.countCards()).toBe(1);
    expect(await repo.getLessonProgress()).toHaveLength(1);
    expect(await repo.countEvents()).toBe(0); // the baseline is the app's job (needs course content), not the migration's
    expect((await repo.getCompletedSteps()).size).toBe(0);
  });

  it('migrates a version-1 install (the app as it shipped before the event log) and backs it up as version 1', async () => {
    const db = prefill('legacy-v1.db', 1);
    expect(readVersion(exec(db))).toBe(1);

    const repo = createRepo('legacy-v1.db');

    expect(readVersion(exec(db))).toBe(MIGRATIONS.length);
    expect(fakeExpoSqliteState.backups).toEqual([['legacy-v1.db', 'legacy-v1.backup-v1.db']]);
    expect(await repo.totalXp()).toBe(10);
    expect((await repo.getSyncState()).deviceId.length).toBeGreaterThan(0);
  });

  it('migrates a version-2 install (the app with the event log): backs it up as version 2, keeps the prefs and the events, and finds old sessions by step', async () => {
    const db = prefill('legacy-v2.db', 2);
    const old = { id: 'e1', type: 'session', createdAt: '2026-10-05T08:00:00.000Z', sessionKind: 'lesson', stepId: 'lesson:u01.l1', completedStep: true, localDay: '2026-10-05', xp: 15, accuracy: 0.97, reviews: [] };
    db.runSync('INSERT INTO events (id, type, created_at, local_day, payload, synced) VALUES (?, ?, ?, ?, ?, 1)', old.id, old.type, old.createdAt, old.localDay, JSON.stringify(old));
    db.execSync("INSERT INTO user_prefs VALUES (1, 'Dana', 'f', 0, 20, 1, 0, 1, 0, 1, 'dark', 1.15, 1, '19:30', '1.2.0', 'translit')");
    expect(readVersion(exec(db))).toBe(2);

    const repo = createRepo('legacy-v2.db');

    expect(readVersion(exec(db))).toBe(MIGRATIONS.length);
    expect(fakeExpoSqliteState.backups).toEqual([['legacy-v2.db', 'legacy-v2.backup-v2.db']]);
    expect(await repo.loadPrefs()).toMatchObject({ name: 'Dana', theme: 'dark', arabicScale: 1.15, typingInputMode: 'translit', challenge: 'adaptive' });
    expect(await repo.listEvents()).toEqual([old]);
    expect(await repo.lastSessionFor('lesson:u01.l1', { minAccuracy: 0.95 })).toEqual({ createdAt: old.createdAt, accuracy: 0.97 });
    expect(await repo.getKv('challenge_state')).toBeNull();
  });

  it('does not back up a new database, nor one that is already current', async () => {
    createRepo('brand-new.db');
    createRepo('brand-new.db'); // reopened: already at the latest version
    expect(fakeExpoSqliteState.backups).toEqual([]);
  });

  it('keeps the same device id when the database is opened again', async () => {
    const first = await createRepo('same.db').getSyncState();
    const second = await createRepo('same.db').getSyncState();
    expect(second.deviceId).toBe(first.deviceId);
  });
});
