import { createRequire } from 'node:module';

import { describe, expect, it } from 'vitest';

import { defineEventLogContract, idN, session, type EventLogRepo } from '../testing/eventLogContract';
import { newId } from '../ids';
import { createEventStore } from './eventStore';
import { migrate, type SqlExec } from './migrations';
import { createTransactionRunner } from './transaction';

// Vite cannot resolve the prefix-only builtin `node:sqlite` with a static import, so load it at runtime.
const { DatabaseSync } = createRequire(import.meta.url)('node:sqlite') as typeof import('node:sqlite');

function sqlExec(db: InstanceType<typeof DatabaseSync>, { prepared = false } = {}): SqlExec {
  return {
    exec: (sql) => db.exec(sql),
    all: <T>(sql: string, ...params: (string | number | null)[]) => db.prepare(sql).all(...params).map((row) => ({ ...row })) as T[],
    run: (sql, ...params) => {
      db.prepare(sql).run(...params);
    },
    // The way `repo.native.ts` does it (prepare once, run per row); left out, the store loops over `run`.
    ...(prepared
      ? {
          runMany: (sql: string, rows: readonly (readonly (string | number | null)[])[]) => {
            const statement = db.prepare(sql);
            for (const row of rows) statement.run(...row);
          },
        }
      : {}),
  };
}

/** A migrated in-memory database, wired the way `repo.native.ts` wires expo-sqlite: the event store plus the transaction runner. */
function openStore({ prepared = false } = {}) {
  const raw = new DatabaseSync(':memory:');
  const db = sqlExec(raw, { prepared });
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
    appendEvents: async (e) => store.appendEvents(e),
    listEvents: async (o) => store.listEvents(o),
    markSynced: async (ids) => store.markSynced(ids),
    markAllUnsynced: async () => store.markAllUnsynced(),
    countEvents: async () => store.countEvents(),
    getCompletedSteps: async () => store.getCompletedSteps(),
    upsertCompletedStep: async (s, at, acc) => store.upsertCompletedStep(s, at, acc),
    getSyncState: async () => store.getSyncState(),
    renewDeviceId: async () => store.renewDeviceId(),
    setSyncState: async (p) => store.setSyncState(p),
  };
  return { raw, db, store, repo };
}

defineEventLogContract('sqlite event store', () => openStore().repo);
defineEventLogContract('sqlite event store with a prepared bulk insert', () => openStore({ prepared: true }).repo);

describe('sqlite event store: storage details', () => {
  it('stores the whole event as the payload, with the day of a session in local_day and its step in step_id', () => {
    const { db, store } = openStore();
    const s = session(1, '2026-10-05T08:00:00.000Z', { localDay: '2026-10-04' });
    store.appendEvent(s);
    store.appendEvent({ id: idN(2), type: 'baseline', createdAt: '2026-10-05T07:00:00.000Z', cards: {}, completedSteps: [], xpByDay: {} });

    expect(db.all<{ id: string; type: string; created_at: string; local_day: string | null; synced: number; payload: string; step_id: string | null }>('SELECT * FROM events ORDER BY id')).toEqual([
      { id: idN(1), type: 'session', created_at: '2026-10-05T08:00:00.000Z', local_day: '2026-10-04', synced: 0, payload: JSON.stringify(s), step_id: 'lesson:u01.l1' },
      { id: idN(2), type: 'baseline', created_at: '2026-10-05T07:00:00.000Z', local_day: null, synced: 0, payload: expect.any(String), step_id: null },
    ]);
  });

  it('lists unsynced events through the (synced, created_at) index', () => {
    const { db } = openStore();
    const plan = db.all<{ detail: string }>('EXPLAIN QUERY PLAN SELECT payload FROM events WHERE synced = 0 ORDER BY created_at, id');
    expect(plan.map((p) => p.detail).join(' ')).toContain('events_synced_created');
  });

  it('looks up the sessions of a step through the (step_id, created_at) index', () => {
    const { db } = openStore();
    const plan = db.all<{ detail: string }>("EXPLAIN QUERY PLAN SELECT created_at, payload FROM events WHERE type = 'session' AND step_id = ? AND created_at > ? ORDER BY created_at DESC, id DESC", 'lesson:u01.l1', 'x');
    expect(plan.map((p) => p.detail).join(' ')).toContain('events_step_created');
  });

  it('keeps step_id null for a session without a step (a review) and for any other event type', () => {
    const { db, store } = openStore();
    const { stepId: _stepId, ...review } = session(1, '2026-10-05T08:00:00.000Z', { sessionKind: 'review' });
    store.appendEvent(review);
    store.appendEvent({ id: idN(2), type: 'baseline', createdAt: '2026-10-05T07:00:00.000Z', cards: {}, completedSteps: [], xpByDay: {} });

    expect(db.all('SELECT step_id FROM events')).toEqual([{ step_id: null }, { step_id: null }]);
  });

  describe('lastSession', () => {
    const l1 = 'lesson:u01.l1';
    const at = (hour: number, minute = 0) => `2026-10-05T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`;

    it('is undefined when the step was never played, and ignores other steps, reviews and baselines', () => {
      const { store } = openStore();
      expect(store.lastSession(l1)).toBeUndefined();
      store.appendEvent(session(1, at(8), { stepId: 'lesson:u01.l2' }));
      const { stepId: _stepId, ...review } = session(2, at(9), { sessionKind: 'review' });
      store.appendEvent(review);
      store.appendEvent({ id: idN(3), type: 'baseline', createdAt: at(7), cards: {}, completedSteps: [l1], xpByDay: {} });
      expect(store.lastSession(l1)).toBeUndefined();
    });

    it('returns the latest session of the step, with its time and accuracy; the id breaks a tie at the same instant', () => {
      const { store } = openStore();
      store.appendEvent(session(1, at(8), { accuracy: 0.5 }));
      store.appendEvent(session(3, at(10), { accuracy: 0.8 }));
      store.appendEvent(session(2, at(10), { accuracy: 0.9 }));
      store.appendEvent(session(4, at(9), { accuracy: 1 }));

      expect(store.lastSession(l1)).toEqual({ createdAt: at(10), accuracy: 0.8 }); // idN(3) > idN(2)
    });

    it('since is exclusive and until is inclusive (the 24 h rule: strictly less than 24 h ago)', () => {
      const { store } = openStore();
      store.appendEvent(session(1, at(8)));

      expect(store.lastSession(l1, { since: new Date(at(8)) })).toBeUndefined(); // exactly at `since` is not after it
      expect(store.lastSession(l1, { since: new Date('2026-10-05T07:59:59.999Z') })).toEqual({ createdAt: at(8), accuracy: 1 });
      expect(store.lastSession(l1, { until: new Date(at(8)) })).toEqual({ createdAt: at(8), accuracy: 1 });
      expect(store.lastSession(l1, { until: new Date('2026-10-05T07:59:59.999Z') })).toBeUndefined();
    });

    it('minAccuracy picks the latest session that is accurate enough, not just the latest session', () => {
      const { store } = openStore();
      store.appendEvent(session(1, at(8), { accuracy: 0.96 }));
      store.appendEvent(session(2, at(9), { accuracy: 0.6 }));

      expect(store.lastSession(l1)).toEqual({ createdAt: at(9), accuracy: 0.6 });
      expect(store.lastSession(l1, { minAccuracy: 0.95 })).toEqual({ createdAt: at(8), accuracy: 0.96 });
      expect(store.lastSession(l1, { minAccuracy: 0.97 })).toBeUndefined();
    });

    it('minAccuracy has slack for float noise: 19 of 20 = 0.95 passes a 0.95 threshold, 0.9499 does not', () => {
      const { store } = openStore();
      store.appendEvent(session(1, at(8), { accuracy: 19 / 20 }));
      expect(store.lastSession(l1, { minAccuracy: 0.95 })).toBeDefined();
      store.appendEvent(session(2, at(9), { stepId: 'lesson:u01.l2', accuracy: 0.9499 }));
      expect(store.lastSession('lesson:u01.l2', { minAccuracy: 0.95 })).toBeUndefined();
    });

    it('skips a payload that is not JSON or has no usable accuracy instead of throwing', () => {
      const { db, store } = openStore();
      db.run("INSERT INTO events (id, type, created_at, local_day, payload, synced, step_id) VALUES (?, 'session', ?, '2026-10-05', '{broken', 0, ?)", idN(9), at(12), l1);
      db.run("INSERT INTO events (id, type, created_at, local_day, payload, synced, step_id) VALUES (?, 'session', ?, '2026-10-05', ?, 0, ?)", idN(8), at(11), JSON.stringify({ accuracy: 'high' }), l1);
      store.appendEvent(session(1, at(8), { accuracy: 0.7 }));

      expect(store.lastSession(l1)).toEqual({ createdAt: at(8), accuracy: 0.7 });
    });
  });

  it('clear() deletes events and completed steps, forgets the cursor and starts a NEW device id (an id belongs to one log)', () => {
    const { store } = openStore();
    store.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
    store.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 1);
    const { deviceId } = store.getSyncState();
    store.setSyncState({ cursor: 'c9', lastSyncAt: '2026-10-05T08:00:00.000Z' });

    store.clear();

    expect(store.countEvents()).toBe(0);
    expect(store.getCompletedSteps().size).toBe(0);
    const after = store.getSyncState();
    expect(after).toEqual({ deviceId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7/), cursor: null, lastSyncAt: null });
    expect(after.deviceId).not.toBe(deviceId);
    expect(store.getSyncState().deviceId).toBe(after.deviceId); // the new one is kept
    store.clear();
    expect(store.getSyncState().deviceId).not.toBe(after.deviceId); // every clear is a new log
  });

  it('clear() on a database that never had a sync state does nothing odd', () => {
    const { store } = openStore();
    store.clear();
    expect(store.getSyncState()).toEqual({ deviceId: expect.any(String), cursor: null, lastSyncAt: null });
  });
});
