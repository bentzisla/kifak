import { emptyStreak, type CardJson, type StepId, type StreakState, type SyncEvent, type XpLogEntry } from '@app/core';

import { createTransactionRunner } from './db/transaction';
import { newId } from './ids';
import { canonicalIso, clamp01 } from './normalize';
import { indexedDbBackend, type KvBackend } from './webKv';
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
 * The web repo. In a browser its data lives in IndexedDB (audit #30: localStorage stops at about 5 MB), read once into
 * memory when the store is first used and written through; where there is no IndexedDB (node, the tests) it is
 * localStorage, and memory when that is unavailable too. Data an older build left in localStorage moves to IndexedDB on
 * the first start.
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
  /** Resolves once the store's data is in memory; every repo method waits for it. */
  ready: Promise<void>;
  /** Resolves when every write so far has reached durable storage. */
  idle(): Promise<void>;
  /** True from the start on localStorage; on IndexedDB true once `ready` resolved. */
  readonly isReady: boolean;
  read<T>(key: string, fallback: T): T;
  write(key: string, value: unknown): void;
  clear(): void;
  runTransaction: ProgressRepo['transaction'];
};

/** Is the full key one this store wrote? (An account store owns everything under its prefix; the primary one only its names.) */
const ownsFor =
  (prefix: string) =>
  (fullKey: string): boolean => {
    if (!fullKey.startsWith(prefix)) return false;
    if (prefix !== PRIMARY_PREFIX) return true;
    const name = fullKey.slice(prefix.length);
    return PRIMARY_NAMES.has(name) || name.startsWith('kv.');
  };

/** The keys of this store that are in localStorage, with their raw values. */
function localEntries(owns: (fullKey: string) => boolean): Array<[string, string]> {
  try {
    const ls = globalThis.localStorage;
    if (!ls) return [];
    return Object.keys(ls)
      .filter(owns)
      .flatMap((k) => {
        const v = ls.getItem(k);
        return v === null ? [] : [[k, v] as [string, string]];
      });
  } catch {
    return [];
  }
}

function createLocalWebStorage(prefix: string): WebStorage {
  /** Writes of the open `transaction()`, applied together when it commits and dropped when it fails. */
  let pending: Map<string, string> | null = null;
  const owns = ownsFor(prefix);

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
    ready: Promise.resolve(),
    isReady: true,
    idle: () => Promise.resolve(),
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

/**
 * IndexedDB through a `KvBackend`, with every value of the store in memory. Reads are synchronous from memory; each
 * write (a whole transaction at once) is queued to the backend in order. When the backend refuses one, its values go to
 * localStorage instead, and the next start moves them back; once a key is safely in the backend its localStorage copy is
 * removed, so localStorage only ever holds values newer than the backend's.
 */
function createIdbWebStorage(prefix: string, backend: KvBackend): WebStorage {
  const owns = ownsFor(prefix);
  /** Raw values by key without the prefix. */
  const cache = new Map<string, string>();
  let pending: Map<string, string> | null = null;
  let queue: Promise<void> = Promise.resolve();

  const persist = (writes: ReadonlyMap<string, string | null>): void => {
    const entries = [...writes].map(([k, v]) => [prefix + k, v] as const);
    queue = queue.then(
      () =>
        backend.apply(entries).then(
          () => {
            try {
              for (const [full] of entries) globalThis.localStorage?.removeItem(full);
            } catch {
              /* nothing to tidy */
            }
          },
          () => {
            try {
              const ls = globalThis.localStorage;
              for (const [full, v] of entries) {
                if (v === null) ls?.removeItem(full);
                else ls?.setItem(full, v);
              }
            } catch {
              /* both stores refuse: the values stay in memory for this session */
            }
          },
        ),
    );
  };

  let isReady = false;
  const ready = (async () => {
    let stored: Array<[string, string]> = [];
    try {
      stored = await backend.loadAll(prefix);
    } catch {
      /* unreadable: start from what localStorage has */
    }
    for (const [full, v] of stored) if (owns(full)) cache.set(full.slice(prefix.length), v);
    // localStorage values of this store: an older build's data, or writes the backend refused. Both are newer.
    const moved = new Map<string, string>();
    for (const [full, v] of localEntries(owns)) moved.set(full.slice(prefix.length), v);
    for (const [k, v] of moved) cache.set(k, v);
    if (moved.size > 0) persist(moved);
    isReady = true;
  })();

  return {
    ready,
    get isReady() {
      return isReady;
    },
    idle: () => queue,
    read<T>(key: string, fallback: T): T {
      try {
        const raw = pending?.get(key) ?? cache.get(key) ?? null;
        return raw === null ? fallback : (JSON.parse(raw) as T);
      } catch {
        return fallback;
      }
    },
    write(key, value) {
      const raw = JSON.stringify(value);
      if (pending) pending.set(key, raw);
      else {
        cache.set(key, raw);
        persist(new Map([[key, raw]]));
      }
    },
    clear() {
      const gone = new Map<string, null>();
      for (const key of cache.keys()) if (owns(prefix + key)) gone.set(key, null);
      for (const key of gone.keys()) cache.delete(key);
      for (const [full] of localEntries(owns)) gone.set(full.slice(prefix.length), null);
      if (gone.size > 0) persist(gone);
    },
    // One backend transaction per repo transaction: a reload never sees half of one.
    runTransaction: createTransactionRunner({
      begin() {
        pending = new Map();
      },
      commit() {
        const writes = pending;
        pending = null;
        if (!writes || writes.size === 0) return;
        for (const [k, v] of writes) cache.set(k, v);
        persist(writes);
      },
      rollback() {
        pending = null;
      },
    }),
  };
}

/** The backend for new storages: IndexedDB when the browser has it (`undefined` = not looked up yet, `null` = none). */
let kvBackend: KvBackend | null | undefined;

/** One storage (and one transaction runner) per prefix, shared by every repo over it, like the storage itself. */
const storages = new Map<string, WebStorage>();
function webStorage(prefix: string): WebStorage {
  let found = storages.get(prefix);
  if (!found) {
    if (kvBackend === undefined) kvBackend = indexedDbBackend() ?? null;
    found = kvBackend ? createIdbWebStorage(prefix, kvBackend) : createLocalWebStorage(prefix);
    storages.set(prefix, found);
  }
  return found;
}

/**
 * Tests: the backend new storages use (`null` = localStorage only). Forgets the storages made so far, so the next repo
 * reads the backend again, as a reload does.
 */
export function configureWebKv(backend: KvBackend | null): void {
  kvBackend = backend;
  storages.clear();
}

/** Resolves when every write of every store so far has reached durable storage (tests; a page about to unload). */
export async function flushWebKv(): Promise<void> {
  await Promise.all([...storages.values()].map((st) => st.idle()));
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
  const repo = repoOver(storage);
  // Before the store's data is in memory every method waits for it; after, it runs at once, so a call made inside a
  // `transaction` without `await` still writes into that transaction (localStorage is ready at once).
  let loaded = storage.isReady;
  void storage.ready.then(() => (loaded = true));
  return Object.fromEntries(
    Object.entries(repo).map(([name, fn]) => {
      const call = fn as (...a: unknown[]) => Promise<unknown>;
      return [name, (...args: unknown[]) => (loaded ? call(...args) : storage.ready.then(() => call(...args)))];
    }),
  ) as unknown as ProgressRepo;
}

function repoOver(storage: WebStorage): ProgressRepo {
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
