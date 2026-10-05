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

/** localStorage-backed repo (web smoke tests). Falls back to memory when storage is unavailable. */
const PREFIX = 'arabic.';
const memory = new Map<string, string>();

/** Writes of the open `transaction()`, applied together when it commits and dropped when it fails. */
let pending: Map<string, string> | null = null;

function read<T>(key: string, fallback: T): T {
  try {
    const raw = pending?.get(key) ?? globalThis.localStorage?.getItem(PREFIX + key) ?? memory.get(key) ?? null;
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function store(key: string, raw: string): void {
  try {
    if (!globalThis.localStorage) throw new Error('no storage');
    globalThis.localStorage.setItem(PREFIX + key, raw);
  } catch {
    memory.set(key, raw);
  }
}

function write(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  if (pending) pending.set(key, raw);
  else store(key, raw);
}

function clear(): void {
  memory.clear();
  try {
    const ls = globalThis.localStorage;
    if (!ls) return;
    Object.keys(ls)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => ls.removeItem(k));
  } catch {
    /* ignore */
  }
}

/** localStorage has no transactions: buffer the writes and apply them at commit. Shared, like the storage itself. */
const runTransaction = createTransactionRunner({
  begin() {
    pending = new Map();
  },
  commit() {
    const writes = pending;
    pending = null;
    for (const [key, raw] of writes ?? []) store(key, raw);
  },
  rollback() {
    pending = null;
  },
});

/** An event as stored: the web has no `events` table, so the whole log is one JSON array. */
type StoredEvent = { event: SyncEvent; synced: boolean };

const compareText = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

/** Float slack for `minAccuracy`, as in the SQL event store. */
const ACCURACY_EPSILON = 1e-9;

/** The device id is created the first time the state is read and written back at once, so it never changes. */
function readOrCreateSyncState(): SyncState {
  const stored = read<Partial<SyncState> | null>('sync_state', null);
  if (stored?.deviceId) return { deviceId: stored.deviceId, cursor: stored.cursor ?? null, lastSyncAt: stored.lastSyncAt ?? null };
  const created: SyncState = { deviceId: newId(), cursor: null, lastSyncAt: null };
  write('sync_state', created);
  return created;
}

export function createRepo(): ProgressRepo {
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
    transaction: runTransaction,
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
    async countEvents() {
      return read<StoredEvent[]>('events', []).length;
    },
    async lastSessionFor(stepId, { since, until, minAccuracy } = {}) {
      const after = since?.toISOString();
      const upTo = until?.toISOString();
      let best: { createdAt: string; id: string; accuracy: number } | undefined;
      for (const { event } of read<StoredEvent[]>('events', [])) {
        if (event.type !== 'session' || event.stepId !== stepId) continue;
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
      return readOrCreateSyncState();
    },
    async setSyncState(partial) {
      const state = readOrCreateSyncState();
      write('sync_state', {
        ...state,
        ...(partial.cursor !== undefined ? { cursor: partial.cursor } : {}),
        ...(partial.lastSyncAt !== undefined ? { lastSyncAt: partial.lastSyncAt } : {}),
      });
    },
    async resetAll() {
      const deviceId = read<Partial<SyncState> | null>('sync_state', null)?.deviceId;
      clear();
      if (deviceId) write('sync_state', { deviceId, cursor: null, lastSyncAt: null } satisfies SyncState);
    },
  };
}
