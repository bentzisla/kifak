/*
 * SQL behind the event log: `events`, `completed_steps` and `sync_state` (migration 2). PURE over `SqlExec`, so
 * `repo.native.ts` runs exactly this code on expo-sqlite and the tests run it on node:sqlite. The Drizzle tables in
 * `repo.native.ts` do not mirror these three tables: all access goes through here.
 *
 * Everything is synchronous and uses plain statements, so it joins whatever transaction the connection is in.
 */
import type { StepId, SyncEvent } from '@app/core';

import type { SqlExec, SqlParam } from './migrations';
import { canonicalIso, clamp01 } from '../normalize';
import type { CompletedStep, ListEventsOptions, SessionLookup, SessionLookupOptions, SyncState } from '../types';

/** Float slack for `minAccuracy`, so an exact threshold (19 of 20 = 0.95) never flips on rounding. */
const ACCURACY_EPSILON = 1e-9;

/** Ids per `UPDATE ... IN (...)`: far below SQLite's bound-variable limit, even the old 999. */
const MARK_SYNCED_CHUNK = 500;

export type EventStore = {
  appendEvent(event: SyncEvent): void;
  /** Appends many events (ids that are stored already are ignored) with one prepared statement; returns how many were new. */
  appendEvents(events: readonly SyncEvent[]): number;
  listEvents(opts?: ListEventsOptions): SyncEvent[];
  markSynced(ids: readonly string[]): void;
  countEvents(): number;
  /** The latest session event of a step that satisfies `opts` (see `ProgressRepo.lastSessionFor`). */
  lastSession(stepId: StepId, opts?: SessionLookupOptions): SessionLookup | undefined;
  getCompletedSteps(): Map<StepId, CompletedStep>;
  upsertCompletedStep(stepId: StepId, completedAt: string, accuracy: number): void;
  getSyncState(): SyncState;
  setSyncState(partial: Partial<Pick<SyncState, 'cursor' | 'lastSyncAt'>>): void;
  /** Deletes every event and completed step, and forgets the cursor; keeps the device id. */
  clear(): void;
};

type SyncStateRow = { device_id: string; cursor: string | null; last_sync_at: string | null };

/** `newDeviceId` supplies the UUID of this device the first time `getSyncState` runs. */
const INSERT_EVENT_SQL =
  'INSERT INTO events (id, type, created_at, local_day, payload, synced, step_id) VALUES (?, ?, ?, ?, ?, 0, ?) ON CONFLICT (id) DO NOTHING';

const eventRow = (event: SyncEvent): SqlParam[] => [
  event.id,
  event.type,
  event.createdAt,
  event.type === 'session' ? event.localDay : null,
  JSON.stringify(event),
  event.type === 'session' ? (event.stepId ?? null) : null,
];

export function createEventStore(db: SqlExec, newDeviceId: () => string): EventStore {
  const readSyncState = (): SyncState | undefined => {
    const row = db.all<SyncStateRow>('SELECT device_id, cursor, last_sync_at FROM sync_state WHERE id = 1')[0];
    return row && { deviceId: row.device_id, cursor: row.cursor, lastSyncAt: row.last_sync_at };
  };
  const countEvents = (): number => db.all<{ n: number }>('SELECT count(*) AS n FROM events')[0]?.n ?? 0;
  const ensureSyncState = (): SyncState => {
    const existing = readSyncState();
    if (existing) return existing;
    const deviceId = newDeviceId();
    db.run('INSERT OR IGNORE INTO sync_state (id, device_id) VALUES (1, ?)', deviceId);
    return readSyncState() ?? { deviceId, cursor: null, lastSyncAt: null };
  };

  return {
    appendEvent(event) {
      db.run(INSERT_EVENT_SQL, ...eventRow(event));
    },

    appendEvents(events) {
      if (events.length === 0) return 0;
      const before = countEvents();
      const rows = events.map(eventRow);
      if (db.runMany) db.runMany(INSERT_EVENT_SQL, rows);
      else for (const row of rows) db.run(INSERT_EVENT_SQL, ...row);
      return countEvents() - before;
    },

    listEvents(opts = {}) {
      const where: string[] = [];
      const params: SqlParam[] = [];
      if (opts.unsyncedOnly) where.push('synced = 0');
      if (opts.types) {
        if (opts.types.length === 0) return [];
        where.push(`type IN (${opts.types.map(() => '?').join(', ')})`);
        params.push(...opts.types);
      }
      let sql = 'SELECT payload FROM events';
      if (where.length > 0) sql += ` WHERE ${where.join(' AND ')}`;
      sql += ' ORDER BY created_at, id';
      if (opts.limit !== undefined) {
        sql += ' LIMIT ?';
        params.push(Math.max(0, Math.floor(opts.limit)));
      }
      return db.all<{ payload: string }>(sql, ...params).map((row) => JSON.parse(row.payload) as SyncEvent);
    },

    markSynced(ids) {
      for (let i = 0; i < ids.length; i += MARK_SYNCED_CHUNK) {
        const chunk = ids.slice(i, i + MARK_SYNCED_CHUNK);
        db.run(`UPDATE events SET synced = 1 WHERE id IN (${chunk.map(() => '?').join(', ')})`, ...chunk);
      }
    },

    countEvents,

    lastSession(stepId, opts = {}) {
      // The index (step_id, created_at) narrows this to the few sessions of one step; the accuracy lives in the payload,
      // so it is checked here (newest first, the first match wins) instead of with SQLite's JSON functions.
      const where = ["type = 'session'", 'step_id = ?'];
      const params: SqlParam[] = [stepId];
      if (opts.since) {
        where.push('created_at > ?');
        params.push(opts.since.toISOString());
      }
      if (opts.until) {
        where.push('created_at <= ?');
        params.push(opts.until.toISOString());
      }
      const rows = db.all<{ created_at: string; payload: string }>(
        `SELECT created_at, payload FROM events WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC`,
        ...params,
      );
      for (const row of rows) {
        let accuracy: unknown;
        try {
          accuracy = (JSON.parse(row.payload) as { accuracy?: unknown }).accuracy;
        } catch {
          continue;
        }
        if (typeof accuracy !== 'number' || !Number.isFinite(accuracy)) continue;
        if (opts.minAccuracy !== undefined && accuracy < opts.minAccuracy - ACCURACY_EPSILON) continue;
        return { createdAt: row.created_at, accuracy };
      }
      return undefined;
    },

    getCompletedSteps() {
      const rows = db.all<{ step_id: string; completed_at: string; best_accuracy: number }>(
        'SELECT step_id, completed_at, best_accuracy FROM completed_steps ORDER BY step_id',
      );
      return new Map(rows.map((r) => [r.step_id, { completedAt: r.completed_at, bestAccuracy: r.best_accuracy }]));
    },

    upsertCompletedStep(stepId, completedAt, accuracy) {
      db.run(
        `INSERT INTO completed_steps (step_id, completed_at, best_accuracy) VALUES (?, ?, ?)
         ON CONFLICT (step_id) DO UPDATE SET
           completed_at = MIN(completed_at, excluded.completed_at),
           best_accuracy = MAX(best_accuracy, excluded.best_accuracy)`,
        stepId,
        canonicalIso(completedAt),
        clamp01(accuracy),
      );
    },

    getSyncState: ensureSyncState,

    setSyncState(partial) {
      ensureSyncState();
      const sets: string[] = [];
      const params: SqlParam[] = [];
      if (partial.cursor !== undefined) {
        sets.push('cursor = ?');
        params.push(partial.cursor);
      }
      if (partial.lastSyncAt !== undefined) {
        sets.push('last_sync_at = ?');
        params.push(partial.lastSyncAt);
      }
      if (sets.length > 0) db.run(`UPDATE sync_state SET ${sets.join(', ')} WHERE id = 1`, ...params);
    },

    clear() {
      db.exec('DELETE FROM events; DELETE FROM completed_steps; UPDATE sync_state SET cursor = NULL, last_sync_at = NULL;');
    },
  };
}
