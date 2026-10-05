import { emptyStreak, type CardJson, type StreakState, type XpLogEntry } from '@app/core';

import { defaultPath, defaultPrefs, type LessonProgress, type ProgressRepo, type StoredPath, type UserPrefs } from './types';

export * from './types';

/** localStorage-backed repo (web smoke tests). Falls back to memory when storage is unavailable. */
const PREFIX = 'arabic.';
const memory = new Map<string, string>();

function read<T>(key: string, fallback: T): T {
  try {
    const raw = globalThis.localStorage?.getItem(PREFIX + key) ?? memory.get(key) ?? null;
    return raw === null ? fallback : (JSON.parse(raw) as T);
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  const raw = JSON.stringify(value);
  try {
    if (!globalThis.localStorage) throw new Error('no storage');
    globalThis.localStorage.setItem(PREFIX + key, raw);
  } catch {
    memory.set(key, raw);
  }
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

export function createRepo(): ProgressRepo {
  return {
    async loadPrefs() {
      return { ...defaultPrefs, ...read<Partial<UserPrefs>>('prefs', {}) };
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
    async resetAll() {
      clear();
    },
  };
}
