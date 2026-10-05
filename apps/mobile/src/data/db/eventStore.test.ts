import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { defineEventLogContract, idN, session, type EventLogRepo } from '../eventLogContract';
import { newId } from '../ids';
import { createEventStore } from './eventStore';
import { migrate, type SqlExec } from './migrations';
import { createTransactionRunner } from './transaction';

// Vite cannot resolve the prefix-only builtin `node:sqlite` with a static import, so load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

function sqlExec(db: InstanceType<typeof DatabaseSync>): SqlExec {
  return {
    exec: (sql) => db.exec(sql),
    all: <T>(sql: string, ...params: (string | number | null)[]) => db.prepare(sql).all(...params).map((row) => ({ ...row })) as T[],
    run: (sql, ...params) => {
      db.prepare(sql).run(...params);
    },
  };
}

/** A migrated in-memory database, wired the way `repo.native.ts` wires expo-sqlite: the event store plus the transaction runner. */
function openStore() {
  const raw = new DatabaseSync(':memory:');
  const db = sqlExec(raw);
  migrate(db);
  const store = createEventStore(db, newId);
  const transaction = createTransactionRunner({
    begin: () => raw.exec('BEGIN IMMEDIATE'),
    commit: () => raw.exec('COMMIT'),
    rollback: () => raw.exec('ROLLBACK'),
  });
  const repo: EventLogRepo = {
    transaction,
    appendEvent: async (e) => store.appendEvent(e),
    listEvents: async (o) => store.listEvents(o),
    markSynced: async (ids) => store.markSynced(ids),
    countEvents: async () => store.countEvents(),
    getCompletedSteps: async () => store.getCompletedSteps(),
    upsertCompletedStep: async (s, at, acc) => store.upsertCompletedStep(s, at, acc),
    getSyncState: async () => store.getSyncState(),
    setSyncState: async (p) => store.setSyncState(p),
  };
  return { raw, db, store, repo };
}

defineEventLogContract('sqlite event store', () => openStore().repo);

describe('sqlite event store: storage details', () => {
  it('stores the whole event as the payload, with the day of a session in local_day', () => {
    const { db, store } = openStore();
    const s = session(1, '2026-10-05T08:00:00.000Z', { localDay: '2026-10-04' });
    store.appendEvent(s);
    store.appendEvent({ id: idN(2), type: 'baseline', createdAt: '2026-10-05T07:00:00.000Z', cards: {}, completedSteps: [], xpByDay: {} });

    expect(db.all<{ id: string; type: string; created_at: string; local_day: string | null; synced: number; payload: string }>('SELECT * FROM events ORDER BY id')).toEqual([
      { id: idN(1), type: 'session', created_at: '2026-10-05T08:00:00.000Z', local_day: '2026-10-04', synced: 0, payload: JSON.stringify(s) },
      { id: idN(2), type: 'baseline', created_at: '2026-10-05T07:00:00.000Z', local_day: null, synced: 0, payload: expect.any(String) },
    ]);
  });

  it('lists unsynced events through the (synced, created_at) index', () => {
    const { db } = openStore();
    const plan = db.all<{ detail: string }>('EXPLAIN QUERY PLAN SELECT payload FROM events WHERE synced = 0 ORDER BY created_at, id');
    expect(plan.map((p) => p.detail).join(' ')).toContain('events_synced_created');
  });

  it('clear() deletes events and completed steps and forgets the cursor, but keeps the device id', () => {
    const { store } = openStore();
    store.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    store.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 1);
    const { deviceId } = store.getSyncState();
    store.setSyncState({ cursor: 'c9', lastSyncAt: '2026-10-05T08:00:00.000Z' });

    store.clear();

    expect(store.countEvents()).toBe(0);
    expect(store.getCompletedSteps().size).toBe(0);
    expect(store.getSyncState()).toEqual({ deviceId, cursor: null, lastSyncAt: null });
  });

  it('clear() on a database that never had a sync state does nothing odd', () => {
    const { store } = openStore();
    store.clear();
    expect(store.getSyncState().cursor).toBeNull();
  });
});
