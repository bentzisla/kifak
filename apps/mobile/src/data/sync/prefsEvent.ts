/*
 * The `prefs` event of a settings change (ADR 0007 §3): account prefs are last-writer-wins per field on `updatedAt`.
 * PURE: the id and the clock come in as arguments.
 */
import { ACCOUNT_PREF_KEYS, type PrefsEvent } from '@app/core';
import { AccountPrefs as AccountPrefsSchema } from '@app/sync-protocol';

import type { UserPrefs } from '../types';

/** `name` is at most this long on the wire (UTF-16 units, as the schema counts). */
const MAX_NAME_LENGTH = 40;

/** At most `MAX_NAME_LENGTH` units, never cutting a surrogate pair in half. */
function clipName(name: string): string {
  let out = '';
  for (const ch of name) {
    if (out.length + ch.length > MAX_NAME_LENGTH) break;
    out += ch;
  }
  return out;
}

/**
 * A `PrefsEvent` carrying only the ACCOUNT fields of `partial` (name, addressGender, includeSection0,
 * dailyGoalMinutes, translit, speechCheck, challenge); device prefs (audio, theme, reminder, ...) never leave the
 * device. A key that is present counts as set, so pass what the learner just changed (the argument of `updatePrefs`),
 * not the whole prefs object. `undefined` values are ignored: the wire format cannot clear a field.
 *
 * A value the server would reject (a name over 40 units is cut; any other bad value is dropped) never makes it into
 * the event, because one rejected event stays unsynced for good. Returns `undefined` when no account field is left.
 */
export function prefsEventFor(partial: Partial<UserPrefs>, now: Date, id: string): PrefsEvent | undefined {
  const values: Record<string, unknown> = {};
  for (const key of ACCOUNT_PREF_KEYS) {
    if (!Object.hasOwn(partial, key)) continue;
    const raw = partial[key];
    if (raw === undefined) continue;
    const value = key === 'name' && typeof raw === 'string' ? clipName(raw) : raw;
    if (AccountPrefsSchema.shape[key].safeParse(value).success) values[key] = value;
  }
  if (Object.keys(values).length === 0) return undefined;
  const at = now.toISOString();
  return { id, type: 'prefs', createdAt: at, updatedAt: at, values: values as PrefsEvent['values'] };
}
