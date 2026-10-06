/*
 * An invite link that arrived before the learner could use it (docs/screens/add-friend.md §2). Pure: the storage behind
 * it is the account's key-value store (`kv.native.ts`: the secure store, `kv.web.ts`: localStorage under `account.`), so
 * tests use a Map.
 *
 * The code is remembered when `/add/<code>` is opened while the learner has not finished onboarding or is signed out, and
 * opened ONCE after the learner is signed in (and onboarded): right after signing in, or on entering the Friends tab while
 * signed in. It is forgotten after it was opened, after "not now", and after 7 days.
 *
 * Why this store: it is about the device, not about the learner's progress. The progress stores are cleared by "reset
 * progress" and by "remove from this device", and a pending invite has nothing to do with either; the account kv is not
 * (its web prefix is `account.`, never `arabic.`). The value is an invite code and the time it was seen, nothing else, and
 * nothing here logs anything.
 */
import { InviteCode } from '@app/sync-protocol';

import type { KeyValueStore } from './authStorage';

/** Secure-store keys allow letters, digits, `.`, `-` and `_`. */
export const PENDING_INVITE_KEY = 'invite.pending';

/** A link that was not opened within a week is not what the learner wanted any more. */
export const PENDING_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** The code of a link as the route got it (trimmed, upper-cased, as the landing reads it), or null when it is not an invite code. */
export function normalizeInviteCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return InviteCode.safeParse(code).success ? code : null;
}

/** Is a link that was just opened to be kept for later? Yes while the learner cannot follow yet: not onboarded, or not signed in. */
export const shouldRememberInvite = (f: { onboarded: boolean; signedIn: boolean }): boolean => !f.onboarded || !f.signedIn;

/**
 * Where the learner goes to open the remembered invite now, or null. Only for a signed-in learner who finished
 * onboarding and only while the account state has been read (`initialized`), so nothing is opened on a guess.
 */
export function pendingInviteRoute(f: { code: string | null; onboarded: boolean; status: string; initialized: boolean }): string | null {
  if (!f.code || !f.initialized || !f.onboarded || f.status !== 'signed-in') return null;
  return `/add/${f.code}`;
}

export type PendingInvite = ReturnType<typeof createPendingInvite>;

export function createPendingInvite(kv: KeyValueStore, now: () => number = Date.now) {
  /** The stored code if it is valid and fresh; anything else is removed, so a damaged value cannot stay for ever. */
  async function read(): Promise<string | null> {
    let text: string | null;
    try {
      text = await kv.get(PENDING_INVITE_KEY);
    } catch {
      return null; // unreadable now: behave as if there was none, leave it for later
    }
    if (text === null) return null;
    let code: string | null = null;
    try {
      const raw = JSON.parse(text) as { code?: unknown; at?: unknown } | null;
      const at = raw && typeof raw.at === 'number' && Number.isFinite(raw.at) ? raw.at : null;
      // A time a little in the future (the clock was set back since) still counts; one far ahead is not a time we wrote.
      if (at !== null && Math.abs(now() - at) < PENDING_INVITE_TTL_MS) code = normalizeInviteCode(raw?.code);
    } catch {
      code = null;
    }
    if (code === null) await clear();
    return code;
  }

  async function clear(): Promise<void> {
    try {
      await kv.remove(PENDING_INVITE_KEY);
    } catch {
      /* nothing to remove, or the store is unavailable: the 7 days end it anyway */
    }
  }

  return {
    /** Keeps `raw` (a code from a link) for later, replacing an older one. False when it is not an invite code or could not be stored. Never throws. */
    async remember(raw: unknown): Promise<boolean> {
      const code = normalizeInviteCode(raw);
      if (code === null) return false;
      try {
        await kv.set(PENDING_INVITE_KEY, JSON.stringify({ code, at: now() }));
        return true;
      } catch {
        return false; // the link is still on screen; only the later reminder is lost
      }
    },
    /** The remembered code, or null (none, expired, damaged). Does not forget it. */
    peek: read,
    /** The remembered code, forgotten at the same time: it is opened once. */
    async take(): Promise<string | null> {
      const code = await read();
      if (code !== null) await clear();
      return code;
    },
    clear,
    /** Forgets the remembered code only if it is `raw`: the learner is looking at that very link now. */
    async clearIf(raw: unknown): Promise<void> {
      const code = normalizeInviteCode(raw);
      if (code !== null && (await read()) === code) await clear();
    },
  };
}
