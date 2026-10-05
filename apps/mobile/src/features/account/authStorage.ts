/*
 * What the app keeps about the signed-in account on the device, behind a tiny async key-value interface
 * (`expo-secure-store` on native, `localStorage` on web: see kv.native.ts / kv.web.ts). Pure, so tests can use a Map.
 *
 * Three keys, and the split matters:
 * - `auth.tokens`: the session's tokens, ONE value so the access and refresh token are always written together.
 *   Written only by sign-in, refresh and sign-out (plain overwrites, never read-modify-write), so a slow profile
 *   update can never put an older refresh token back (the backend revokes a session that presents an old one).
 * - `auth.profile`: the cached profile (name, email) and whether the sign-in expired, for showing the account
 *   offline. Not secret, but personal data, so it lives in the same store as the tokens.
 * - `auth.promptSeen`: the one-time "save your progress" offer after the first lesson. A device flag: signing out
 *   or deleting the account never clears it, so the offer does not come back.
 *
 * Nothing in here logs anything: tokens, emails and names must not reach a log line.
 */
import type { PublicUser } from '@app/sync-protocol';

export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

export type StoredTokens = {
  accessToken: string;
  /** ISO time the access token stops being valid (server clock; only a hint, a 401 is what counts). */
  accessTokenExpiresAt: string;
  refreshToken: string;
  userId: string;
};

export type StoredProfile = {
  user: PublicUser;
  /** From GET /v1/me; null until the first successful fetch. */
  email: string | null;
  /** The tokens were refused (revoked, expired or reused): the account card asks the learner to sign in again. */
  expired: boolean;
};

export const KEYS = {
  tokens: 'auth.tokens',
  profile: 'auth.profile',
  promptSeen: 'auth.promptSeen',
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function parseTokens(raw: unknown): StoredTokens | null {
  if (!isObject(raw)) return null;
  const { accessToken, accessTokenExpiresAt, refreshToken, userId } = raw;
  if (!isNonEmptyString(accessToken) || !isNonEmptyString(accessTokenExpiresAt)) return null;
  if (!isNonEmptyString(refreshToken) || !isNonEmptyString(userId)) return null;
  return { accessToken, accessTokenExpiresAt, refreshToken, userId };
}

function parseProfile(raw: unknown): StoredProfile | null {
  if (!isObject(raw) || !isObject(raw['user'])) return null;
  const u = raw['user'];
  if (!isNonEmptyString(u['id']) || typeof u['displayName'] !== 'string') return null;
  const user: PublicUser = {
    id: u['id'],
    displayName: u['displayName'],
    handle: typeof u['handle'] === 'string' ? u['handle'] : null,
    avatarUrl: typeof u['avatarUrl'] === 'string' ? u['avatarUrl'] : null,
    createdAt: typeof u['createdAt'] === 'string' ? u['createdAt'] : '',
  };
  return { user, email: typeof raw['email'] === 'string' ? raw['email'] : null, expired: raw['expired'] === true };
}

export type AuthStorage = ReturnType<typeof createAuthStorage>;

export function createAuthStorage(kv: KeyValueStore) {
  const readJson = async (key: string): Promise<unknown> => {
    try {
      const raw = await kv.get(key);
      return raw === null ? null : JSON.parse(raw);
    } catch {
      return null; // unreadable or corrupt: behave as if it was never stored
    }
  };

  return {
    /** The stored tokens, or null (never signed in, signed out, or the value is unreadable). */
    async loadTokens(): Promise<StoredTokens | null> {
      return parseTokens(await readJson(KEYS.tokens));
    },
    /** Throws when the store refuses the write (the caller decides whether that matters). */
    async saveTokens(tokens: StoredTokens): Promise<void> {
      await kv.set(KEYS.tokens, JSON.stringify(tokens));
    },
    async clearTokens(): Promise<void> {
      await kv.remove(KEYS.tokens);
    },

    async loadProfile(): Promise<StoredProfile | null> {
      return parseProfile(await readJson(KEYS.profile));
    },
    async saveProfile(profile: StoredProfile): Promise<void> {
      await kv.set(KEYS.profile, JSON.stringify(profile));
    },
    async clearProfile(): Promise<void> {
      await kv.remove(KEYS.profile);
    },

    /** True once the first-lesson "save your progress" offer has been shown on this device. */
    async promptSeen(): Promise<boolean> {
      try {
        return (await kv.get(KEYS.promptSeen)) === '1';
      } catch {
        return false;
      }
    },
    async markPromptSeen(): Promise<void> {
      try {
        await kv.set(KEYS.promptSeen, '1');
      } catch {
        /* the offer may come back once more; that is better than failing the screen */
      }
    },
  };
}
