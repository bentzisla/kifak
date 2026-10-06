import { compareIso, compareText } from './order';
import type { AccountPrefs, SyncEvent } from './types';

/** The synced fields, as a whitelist: a remote event cannot smuggle other keys (or `__proto__`) into the prefs. */
export const ACCOUNT_PREF_KEYS = [
  'name',
  'addressGender',
  'includeSection0',
  'dailyGoalMinutes',
  'translit',
  'speechCheck',
  'challenge',
] as const satisfies readonly (keyof AccountPrefs)[];

/**
 * Account prefs after merging every `prefs` event onto `base` (the defaults).
 *
 * Last writer wins PER FIELD: the value with the latest event `updatedAt` wins; equal times are broken by the event
 * `id` (the lexicographically greatest wins), so every device picks the same writer. Fields no event sets keep their
 * `base` value. A field set to `undefined` is ignored (JSON drops it anyway); `null` is a real value (`translit`).
 */
export function mergePrefs(events: readonly SyncEvent[], base: AccountPrefs): AccountPrefs {
  const winners = new Map<string, { updatedAt: string; id: string; value: unknown }>();
  for (const e of events) {
    if (e.type !== 'prefs') continue;
    for (const key of ACCOUNT_PREF_KEYS) {
      if (!Object.hasOwn(e.values, key)) continue;
      const value = e.values[key];
      if (value === undefined) continue;
      const cur = winners.get(key);
      if (!cur || (compareIso(cur.updatedAt, e.updatedAt) || compareText(cur.id, e.id)) < 0) {
        winners.set(key, { updatedAt: e.updatedAt, id: e.id, value });
      }
    }
  }
  const merged: Record<string, unknown> = { ...base };
  for (const [key, w] of winners) merged[key] = w.value;
  return merged as AccountPrefs;
}
