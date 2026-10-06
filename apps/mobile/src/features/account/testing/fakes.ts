/*
 * Test doubles for the account code: an in-memory key-value store and a scriptable fake `fetch`. Used only by
 * `*.test.ts` files (they import nothing from React Native or Expo).
 */
import type { AuthResponse } from '@app/sync-protocol';

import type { FetchLike } from '../api';
import { createAuthStorage, type KeyValueStore } from '../authStorage';

export function memoryKv(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  const kv: KeyValueStore & { map: Map<string, string>; failWrites: number } = {
    map,
    /** Number of upcoming `set` calls that should throw. */
    failWrites: 0,
    async get(key) {
      return map.get(key) ?? null;
    },
    async set(key, value) {
      if (kv.failWrites > 0) {
        kv.failWrites--;
        throw new Error('disk full');
      }
      map.set(key, value);
    },
    async remove(key) {
      map.delete(key);
    },
  };
  return kv;
}

export function memoryStorage(initial: Record<string, string> = {}) {
  const kv = memoryKv(initial);
  return { kv, storage: createAuthStorage(kv) };
}

export type FakeRequest = {
  method: string;
  path: string;
  authorization: string | null;
  body: any;
};
export type FakeReply = { status: number; json?: unknown; headers?: Record<string, string> } | 'network-error' | 'hang';

/** A `fetch` that answers from `handler` and records every call. `hang` never answers until the request is aborted. */
export function fakeFetch(handler: (req: FakeRequest) => FakeReply | Promise<FakeReply>) {
  const calls: FakeRequest[] = [];
  const fetch: FetchLike = async (url, init) => {
    const req: FakeRequest = {
      method: init.method,
      path: url.replace(/^https?:\/\/[^/]+/, ''),
      authorization: init.headers['Authorization'] ?? null,
      body: init.body === undefined ? undefined : JSON.parse(init.body),
    };
    calls.push(req);
    const reply = await handler(req);
    if (reply === 'network-error') throw new TypeError('Network request failed');
    if (reply === 'hang') {
      await new Promise<never>((_, reject) => {
        init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
      });
    }
    const r = reply as { status: number; json?: unknown; headers?: Record<string, string> };
    const headers = Object.fromEntries(Object.entries(r.headers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));
    return {
      status: r.status,
      ok: r.status >= 200 && r.status < 300,
      text: async () => (r.json === undefined ? '' : JSON.stringify(r.json)),
      headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
    };
  };
  return { fetch, calls, count: (path: string) => calls.filter((c) => c.path === path).length };
}

export function deferred<T = void>() {
  let resolve!: (v: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

export const NOW = Date.parse('2026-10-14T09:00:00.000Z');

export function authResponse(n: number, over: Partial<AuthResponse['user']> = {}): AuthResponse {
  return {
    accessToken: `access-${n}`,
    /** Every later token expires later, like the server's (one hour after it was issued). */
    accessTokenExpiresAt: new Date(NOW + 3600_000 + n * 1000).toISOString(),
    refreshToken: `refresh-${n}`,
    user: { id: 'user-1', displayName: 'Dana', handle: null, avatarUrl: null, createdAt: '2026-10-01T00:00:00.000Z', ...over },
  };
}

export const apiError = (code: string, message = 'x') => ({ error: { code, message } });
