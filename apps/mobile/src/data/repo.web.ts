import { emptyStreak, type CardJson, type StepId, type StreakState, type SyncEvent, type XpLogEntry } from '@app/core';

import { createTransactionRunner } from './db/transaction';
import { newId } from './ids';
import { canonicalIso, clamp01 } from './normalize';
import {
  defaultPath,
  defaultPrefs,
  type CompletedStep,
  type LessonProgress,
  type ProgressRepo,
  type StoredPath,
  type SyncState,
  type UserPrefs,
} from './types';

export * from './types';

/**
 * localStorage-backed repo (the web app, and the tests). Falls back to memory when storage is unavailable.
 *
 * A repo is one STORE: the primary one under `arabic.` (the device's own store, whoever owns it) or an account store
 * under `arabic.<storeKey>.` (a second account on the same device, ADR 0007 §3). Stores share the one localStorage, so
 * every key is the prefix plus a name, and `resetAll` removes only the keys of ITS store: clearing the primary store
 * must not take the account stores along with it (their keys also start with `arabic.`).
 */
const PRIMARY_PREFIX = 'arabic.';
/** The names the primary store writes (`kv.<key>` rows besides): what `resetAll` of the primary store may delete. */
const PRIMARY_NAMES: ReadonlySet<string> = new Set(['prefs', 'path', 'xp', 'streak', 'cards', 'lessons', 'events', 'completed_steps', 'sync_state']);
/** Raw values by FULL key (prefix included), for when localStorage is unavailable. */
const memory = new Map<string, string>();

type WebStorage = {
  read<T>(key: string, fallback: T): T;
  write(key: string, value: unknown): void;
  clear(): void;
  runTransaction: ProgressRepo['transaction'];
};

function createWebStorage(prefix: string): WebStorage {
  /** Writes of the open `transaction()`, applied together when it commits and dropped when it fails. */
  let pending: Map<string, string> | null = null;

  /** Is the full key one this store wrote? (An account store owns everything under its prefix; the primary one only its names.) */
  const owns = (fullKey: string): boolean => {
    if (!fullKey.startsWith(prefix)) return false;
    if (prefix !== PRIMARY_PREFIX) return true;
    const name = fullKey.slice(prefix.length);
    return PRIMARY_NAMES.has(name) || name.startsWith('kv.');
  };

  /** Write one value; when localStorage refuses (quota, private window) the in-memory copy holds it and wins on reads. */
  const store = (key: string, raw: string): void => {
    try {
      if (!globalThis.localStorage) throw new Error('no storage');
      globalThis.localStorage.setItem(prefix + key, raw);
      memory.delete(prefix + key); // stored for real: an older in-memory copy must not shadow it
    } catch {
      memory.set(prefix + key, raw);
    }
  };

  /**
   * Apply a transaction's writes all-or-nothing: if localStorage refuses one of them, the ones already stored are put
   * back to their previous values (so a reload sees the consistent old state, never half a transaction) and every write
   * of the transaction is held in memory, which wins on reads, so the session keeps working.
   */
  const storeAll = (writes: Map<string, string>): void => {
    const done: Array<[string, string | null]> = [];
    try {
      const ls = globalThis.localStorage;
      if (!ls) throw new Error('no storage');
      for (const [key, raw] of writes) {
        const before = ls.getItem(prefix + key);
        ls.setItem(prefix + key, raw);
        done.push([key, before]);
      }
    } catch {
      try {
        const ls = globalThis.localStorage;
        for (const [key, before] of done.reverse()) {
          if (before === null) ls?.removeItem(prefix + key);
          else ls?.setItem(prefix + key, before);
        }
      } catch {
        /* storage is failing: the in-memory copy below still serves the session */
      }
      for (const [key, raw] of writes) memory.set(prefix + key, raw);
      return;
    }
    for (const key of writes.keys()) memory.delete(prefix + key);
  };

  return {
    read<T>(key: string, fallback: T): T {
      try {
        const raw = pending?.get(key) ?? memory.get(prefix + key) ?? globalThis.localStorage?.getItem(prefix + key) ?? null;
        return raw === null ? fallback : (JSON.parse(raw) as T);
      } catch {
        return fallback;
      }
    },
    write(key, value) {
      const raw = JSON.stringify(value);
      if (pending) pending.set(key, raw);
      else store(key, raw);
    },
    clear() {
      for (const key of [...memory.keys()]) if (owns(key)) memory.delete(key);
      try {
        const ls = globalThis.localStorage;
        if (!ls) return;
        Object.keys(ls)
          .filter(owns)
          .forEach((k) => ls.removeItem(k));
      } catch {
        /* ignore */
      }
    },
    // localStorage has no transactions: buffer the writes and apply them at commit.
    runTransaction: createTransactionRunner({
      begin() {
        pending = new Map();
      },
      commit() {
        const writes = pending;
        pending = null;
        if (writes && writes.size > 0) storeAll(writes);
      },
      rollback() {
        pending = null;
      },
    }),
  };
}

/** One storage (and one transaction runner) per prefix, shared by every repo over it, like the storage itself. */
const storages = new Map<string, WebStorage>();
function webStorage(prefix: string): WebStorage {
  let found = storages.get(prefix);
  if (!found) {
    found = createWebStorage(prefix);
    storages.set(prefix, found);
  }
  return found;
}

/** An event as stored: the web has no `events` table, so the whole log is one JSON array. */
type StoredEvent = { event: SyncEvent; synced: boolean };

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Float slack for `minAccuracy`, as in the SQL event store. */
const ACCURACY_EPSILON = 1e-9;

/** The device id is created the first time the state is read and written back at once; it changes only when the log is cleared (`resetAll`). */
function readOrCreateSyncState({ read, write }: WebStorage): SyncState {
  const stored = read<Partial<SyncState> | null>('sync_state', null);
  if (stored?.deviceId) return { deviceId: stored.deviceId, cursor: stored.cursor ?? null, lastSyncAt: stored.lastSyncAt ?? null };
  const created: SyncState = { deviceId: newId(), cursor: null, lastSyncAt: null };
  write('sync_state', created);
  return created;
}

/** `prefix` is the store: `arabic.` (the primary store, the default) or `arabic.<storeKey>.` (see `createAccountRepo`). */
export function createRepo(prefix: string = PRIMARY_PREFIX): ProgressRepo {
  const storage = webStorage(prefix);
  const { read, write } = storage;
  return {
    async loadPrefs() {
      const prefs: UserPrefs = { ...defaultPrefs, ...read<Partial<UserPrefs>>('prefs', {}) };
      return { ...prefs, challenge: prefs.challenge === 'gentle' ? 'gentle' : 'adaptive' }; // like the SQLite repo: any other value is the default
    },
    async savePrefs(prefs) {
      write('prefs', prefs);
    },
    async getPath() {
      return read<StoredPath>('path', defaultPath);
    },
    async setPath(path) {
      write('path', path);
    },
    async appendXp(entry) {
      write('xp', [...read<XpLogEntry[]>('xp', []), entry]);
    },
    async xpOnDay(day) {
      return read<XpLogEntry[]>('xp', []).reduce((s, e) => (e.localDay === day ? s + e.amount : s), 0);
    },
    async xpByDay(sinceDay) {
      const out: Record<string, number> = {};
      for (const e of read<XpLogEntry[]>('xp', [])) if (e.localDay >= sinceDay) out[e.localDay] = (out[e.localDay] ?? 0) + e.amount;
      return out;
    },
    async totalXp() {
      return read<XpLogEntry[]>('xp', []).reduce((s, e) => s + e.amount, 0);
    },
    async getStreak() {
      return read<StreakState>('streak', emptyStreak);
    },
    async setStreak(streak) {
      write('streak', streak);
    },
    async getCards(ids) {
      const all = read<Record<string, CardJson>>('cards', {});
      if (!ids) return all;
      const out: Record<string, CardJson> = {};
      for (const id of ids) if (all[id]) out[id] = all[id];
      return out;
    },
    async countCards() {
      return Object.keys(read<Record<string, CardJson>>('cards', {})).length;
    },
    async upsertCards(cards) {
      const all = read<Record<string, CardJson>>('cards', {});
      for (const { itemId, card } of cards) all[itemId] = card;
      write('cards', all);
    },
    async countDue(now) {
      const t = now.getTime();
      return Object.values(read<Record<string, CardJson>>('cards', {})).filter((c) => new Date(c.due).getTime() <= t).length;
    },
    async recordLessonCompletion({ lessonId, accuracy, now }) {
      const all = read<Record<string, LessonProgress>>('lessons', {});
      const prev = all[lessonId];
      all[lessonId] = {
        lessonId,
        bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, accuracy),
        completedAt: prev?.completedAt ?? now.toISOString(),
      };
      write('lessons', all);
    },
    async getLessonProgress() {
      return Object.values(read<Record<string, LessonProgress>>('lessons', {}));
    },
    async upsertLessonProgress({ lessonId, bestAccuracy, completedAt }) {
      const all = read<Record<string, LessonProgress>>('lessons', {});
      const at = canonicalIso(completedAt);
      const best = clamp01(bestAccuracy);
      const prev = Object.hasOwn(all, lessonId) ? all[lessonId] : undefined;
      all[lessonId] = {
        lessonId,
        bestAccuracy: Math.max(prev?.bestAccuracy ?? 0, best),
        completedAt: prev && Date.parse(prev.completedAt) <= Date.parse(at) ? prev.completedAt : at,
      };
      write('lessons', all);
    },
    transaction: storage.runTransaction,
    async appendEvent(event) {
      const all = read<StoredEvent[]>('events', []);
      if (all.some((e) => e.event.id === event.id)) return;
      write('events', [...all, { event, synced: false }]);
    },
    async appendEvents(events) {
      if (events.length === 0) return 0;
      const all = read<StoredEvent[]>('events', []);
      const known = new Set(all.map((e) => e.event.id));
      const added: StoredEvent[] = [];
      for (const event of events) {
        if (known.has(event.id)) continue;
        known.add(event.id);
        added.push({ event, synced: false });
      }
      if (added.length > 0) write('events', [...all, ...added]);
      return added.length;
    },
    async listEvents({ unsyncedOnly = false, limit, types } = {}) {
      const wanted = types && new Set(types);
      const matches = read<StoredEvent[]>('events', [])
        .filter((e) => (!unsyncedOnly || !e.synced) && (!wanted || wanted.has(e.event.type)))
        .map((e) => e.event)
        .sort((a, b) => compareText(a.createdAt, b.createdAt) || compareText(a.id, b.id));
      return limit === undefined ? matches : matches.slice(0, Math.max(0, Math.floor(limit)));
    },
    async markSynced(ids) {
      const done = new Set(ids);
      const all = read<StoredEvent[]>('events', []);
      if (all.some((e) => done.has(e.event.id) && !e.synced)) {
        write('events', all.map((e) => (done.has(e.event.id) ? { ...e, synced: true } : e)));
      }
    },
    async markAllUnsynced() {
      const all = read<StoredEvent[]>('events', []);
      if (all.some((e) => e.synced)) write('events', all.map((e) => (e.synced ? { ...e, synced: false } : e)));
      const state = readOrCreateSyncState(storage);
      write('sync_state', { ...state, cursor: null, lastSyncAt: null });
    },
    async countEvents() {
      return read<StoredEvent[]>('events', []).length;
    },
    async lastSessionFor(stepId, { since, until, minAccuracy, kind } = {}) {
      const after = since?.toISOString();
      const upTo = until?.toISOString();
      let best: { createdAt: string; id: string; accuracy: number } | undefined;
      for (const { event } of read<StoredEvent[]>('events', [])) {
        if (event.type !== 'session' || event.stepId !== stepId) continue;
        if (kind !== undefined && event.sessionKind !== kind) continue;
        if (after !== undefined && !(event.createdAt > after)) continue;
        if (upTo !== undefined && !(event.createdAt <= upTo)) continue;
        if (!Number.isFinite(event.accuracy)) continue;
        if (minAccuracy !== undefined && event.accuracy < minAccuracy - ACCURACY_EPSILON) continue;
        // Latest by (createdAt, id), like the SQL `ORDER BY created_at DESC, id DESC`.
        if (!best || compareText(best.createdAt, event.createdAt) < 0 || (best.createdAt === event.createdAt && compareText(best.id, event.id) < 0)) {
          best = { createdAt: event.createdAt, id: event.id, accuracy: event.accuracy };
        }
      }
      return best && { createdAt: best.createdAt, accuracy: best.accuracy };
    },
    async getKv(key) {
      return read<string | null>(`kv.${key}`, null);
    },
    async setKv(key, value) {
      write(`kv.${key}`, value);
    },
    async getCompletedSteps() {
      const all = read<Record<StepId, CompletedStep>>('completed_steps', {});
      return new Map(Object.keys(all).sort(compareText).map((stepId) => [stepId, all[stepId]!]));
    },
    async upsertCompletedStep(stepId, completedAt, accuracy) {
      const all = read<Record<StepId, CompletedStep>>('completed_steps', {});
      const at = canonicalIso(completedAt);
      const best = clamp01(accuracy);
      const prev = Object.hasOwn(all, stepId) ? all[stepId] : undefined;
      all[stepId] = prev
        ? { completedAt: prev.completedAt <= at ? prev.completedAt : at, bestAccuracy: Math.max(prev.bestAccuracy, best) }
        : { completedAt: at, bestAccuracy: best };
      write('completed_steps', all);
    },
    async getSyncState() {
      return readOrCreateSyncState(storage);
    },
    async renewDeviceId() {
      write('sync_state', { deviceId: newId(), cursor: null, lastSyncAt: null } satisfies SyncState);
    },
    async setSyncState(partial) {
      const state = readOrCreateSyncState(storage);
      write('sync_state', {
        ...state,
        ...(partial.cursor !== undefined ? { cursor: partial.cursor } : {}),
        ...(partial.lastSyncAt !== undefined ? { lastSyncAt: partial.lastSyncAt } : {}),
      });
    },
    async resetAll() {
      storage.clear();
      // A new device id with the emptied log: see `EventStore.clear` (the server tells devices apart by it).
      write('sync_state', { deviceId: newId(), cursor: null, lastSyncAt: null } satisfies SyncState);
    },
  };
}

/** The repo of an account store (`storeKey` as `storeKeyOf` makes it: lower-case letters, digits and hyphens). */
export function createAccountRepo(storeKey: string): ProgressRepo {
  if (!/^[0-9a-z-]+$/.test(storeKey)) throw new RangeError('not a store key');
  return createRepo(`${PRIMARY_PREFIX}${storeKey}.`);
}
