/*
 * The web sign-in handoff. Google Identity Services redirects the browser to POST /v1/auth/google/web-callback; the
 * page the backend answers with writes the sign-in result (an `AuthResponse`) into sessionStorage under this key and
 * moves on to /account. Tokens never travel in a URL. The web app takes the value out of sessionStorage as soon as it
 * starts, and deletes it before it even reads it, so a copy never lingers (a reload does not sign in twice).
 */
import { AuthResponse } from '@app/sync-protocol';

import { parseAccountEntry, type AccountEntry } from './navigation';

export const HANDOFF_KEY = 'auth.handoff';
/** Where the account screen of the web app remembers where to go after the redirect came back (`from`, `returnTo`). */
export const AFTER_SIGN_IN_KEY = 'auth.after';

type SessionReader = Pick<Storage, 'getItem' | 'removeItem'>;
type SessionWriter = Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>;

/** The pending sign-in result, or null. Always removes the stored value; never throws; nothing is logged. */
export function consumeAuthHandoff(storage: SessionReader | undefined | null): AuthResponse | null {
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(HANDOFF_KEY);
    if (raw !== null) storage.removeItem(HANDOFF_KEY);
  } catch {
    return null;
  }
  if (!raw) return null;
  try {
    const parsed = AuthResponse.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/**
 * The web redirect leaves the page and comes back to a fresh /account URL, so where the learner came from (`from`,
 * `returnTo`) is written down before they tap Google's button and read back, once, when the sign-in lands.
 */
export function rememberAfterSignIn(storage: Pick<Storage, 'setItem'> | undefined | null, entry: AccountEntry): void {
  try {
    storage?.setItem(AFTER_SIGN_IN_KEY, JSON.stringify({ from: entry.from, ...(entry.returnTo ? { returnTo: entry.returnTo } : {}) }));
  } catch {
    /* the learner then lands on /account itself, which is fine */
  }
}

/** The remembered entry (validated again: `returnTo` must still be on the closed list), or null. Removes it. */
export function takeAfterSignIn(storage: SessionWriter | undefined | null): AccountEntry | null {
  if (!storage) return null;
  try {
    const raw = storage.getItem(AFTER_SIGN_IN_KEY);
    if (raw === null) return null;
    storage.removeItem(AFTER_SIGN_IN_KEY);
    const parsed: unknown = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parseAccountEntry(parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
