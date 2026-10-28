import { MeResponse } from '@app/sync-protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiRequestError, createApiClient, type SessionLoss } from './api';
import { KEYS } from './authStorage';
import { apiError, authResponse, deferred, fakeFetch, memoryStorage, NOW, type FakeReply, type FakeRequest } from './testing/fakes';

const ME = { user: { ...authResponse(1).user, email: 'dana@example.com', visibility: 'followers', searchable: true } };

/** A signed-in device: tokens 1 stored, a fake server, a client. */
async function setup(handler: (req: FakeRequest) => FakeReply | Promise<FakeReply>, over: { now?: () => number; storageFails?: number } = {}) {
  const { kv, storage } = memoryStorage();
  await storage.saveTokens({ accessToken: 'access-1', accessTokenExpiresAt: new Date(NOW + 3600_000).toISOString(), refreshToken: 'refresh-1', userId: 'user-1' });
  const server = fakeFetch(handler);
  const lost: SessionLoss[] = [];
  const api = createApiClient({ baseUrl: 'https://api.example.com', fetch: server.fetch, storage, now: over.now ?? (() => NOW), onSessionLost: (r) => lost.push(r) });
  await api.init();
  const stored = async () => JSON.parse((await kv.get(KEYS.tokens)) ?? 'null');
  return { api, server, kv, storage, lost, stored };
}

const bearer = (req: FakeRequest) => req.authorization;

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('authenticated requests', () => {
  it('sends the access token as a Bearer header to the configured origin and parses the answer', async () => {
    const t = await setup(() => ({ status: 200, json: ME }));
    const me = await t.api.me();
    expect(me.email).toBe('dana@example.com');
    expect(t.server.calls).toHaveLength(1);
    expect(t.server.calls[0]).toMatchObject({ method: 'GET', path: '/v1/me', authorization: 'Bearer access-1' });
    expect(MeResponse.safeParse({ user: me }).success).toBe(true);
  });

  it('refuses to call without a session, and does not touch the network', async () => {
    const { storage } = memoryStorage();
    const server = fakeFetch(() => ({ status: 200 }));
    const api = createApiClient({ baseUrl: '', fetch: server.fetch, storage });
    await api.init();
    await expect(api.me()).rejects.toMatchObject({ kind: 'signed-out' });
    expect(server.calls).toHaveLength(0);
  });

  it('treats a success body of the wrong shape as a bad response', async () => {
    const t = await setup(() => ({ status: 200, json: { user: { id: 1 } } }));
    await expect(t.api.me()).rejects.toMatchObject({ kind: 'bad-response' });
  });

  it('classifies failures: network, 5xx and 429 as server, other 4xx as client', async () => {
    const replies: [FakeReply, string][] = [
      ['network-error', 'network'],
      [{ status: 503, json: apiError('x') }, 'server'],
      [{ status: 429, json: apiError('rate_limited') }, 'server'],
      [{ status: 400, json: apiError('bad_request') }, 'client'],
      [{ status: 404 }, 'client'],
    ];
    for (const [reply, kind] of replies) {
      const t = await setup(() => reply);
      await expect(t.api.me()).rejects.toMatchObject({ kind });
    }
  });

  it('times out after 15 seconds', async () => {
    vi.useFakeTimers();
    const t = await setup(() => 'hang');
    const result = t.api.me().then(
      () => 'ok',
      (e: ApiRequestError) => e.kind,
    );
    await vi.advanceTimersByTimeAsync(14_999);
    await vi.advanceTimersByTimeAsync(2);
    expect(await result).toBe('timeout');
  });

  it('never puts a token, an email or a name into an error', async () => {
    const t = await setup(() => ({ status: 500, json: apiError('boom', 'dana@example.com access-1') }));
    const err = await t.api.me().catch((e: ApiRequestError) => e);
    expect(err).toBeInstanceOf(ApiRequestError);
    expect(`${(err as Error).message} ${JSON.stringify(err)}`).not.toMatch(/dana|example\.com|access-1|refresh-1/);
  });
});

describe('refreshing the access token', () => {
  it('on a 401 refreshes once, stores the new tokens, and retries once with the new access token', async () => {
    const t = await setup((req) => {
      if (req.path === '/v1/auth/refresh') return { status: 200, json: authResponse(2) };
      return bearer(req) === 'Bearer access-2' ? { status: 200, json: ME } : { status: 401, json: apiError('unauthorized') };
    });
    expect((await t.api.me()).id).toBe('user-1');
    expect(t.server.calls.map((c) => `${c.path}:${bearer(c) ?? '-'}`)).toEqual(['/v1/me:Bearer access-1', '/v1/auth/refresh:-', '/v1/me:Bearer access-2']);
    expect(t.server.calls[1]!.body).toEqual({ refreshToken: 'refresh-1' });
    expect(await t.stored()).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2', userId: 'user-1' });
  });

  it('is single-flight: two concurrent 401s cause exactly ONE refresh call, and both retry with the new token', async () => {
    const gate = deferred();
    const storedWhenRetried: unknown[] = [];
    const t = await setup(async (req) => {
      if (req.path === '/v1/auth/refresh') {
        await gate.promise; // both requests are now waiting on this one refresh
        return { status: 200, json: authResponse(2) };
      }
      if (bearer(req) === 'Bearer access-2') {
        storedWhenRetried.push(JSON.parse((await t.kv.get(KEYS.tokens)) ?? 'null'));
        return { status: 200, json: ME };
      }
      return { status: 401, json: apiError('unauthorized') };
    });
    const a = t.api.me();
    const b = t.api.me();
    // let both 401s arrive and both reach the refresh
    await vi.waitFor(() => expect(t.server.count('/v1/auth/refresh')).toBe(1));
    await new Promise((r) => setTimeout(r, 20));
    expect(t.server.count('/v1/auth/refresh')).toBe(1);
    gate.resolve();
    await Promise.all([a, b]);
    expect(t.server.count('/v1/auth/refresh')).toBe(1);
    expect(t.server.calls.filter((c) => bearer(c) === 'Bearer access-2')).toHaveLength(2);
    // The new tokens were on disk before either retry went out.
    expect(storedWhenRetried).toHaveLength(2);
    for (const s of storedWhenRetried) expect(s).toMatchObject({ accessToken: 'access-2', refreshToken: 'refresh-2' });
  });

  it('does not refresh again for a 401 that belongs to a token somebody else already replaced', async () => {
    const releaseSecond = deferred();
    let me = 0;
    const t = await setup(async (req) => {
      if (req.path === '/v1/auth/refresh') return { status: 200, json: authResponse(2) };
      if (bearer(req) === 'Bearer access-2') return { status: 200, json: ME };
      // the two requests that were sent with the old token: the second one's 401 is held back
      if (++me === 1) return { status: 401, json: apiError('unauthorized') };
      await releaseSecond.promise;
      return { status: 401, json: apiError('unauthorized') };
    });
    const a = t.api.me();
    const b = t.api.me();
    await a; // a refreshed and succeeded
    releaseSecond.resolve();
    await b;
    expect(t.server.count('/v1/auth/refresh')).toBe(1);
  });

  it('uses the NEW refresh token for the next refresh (rotation)', async () => {
    let n = 1;
    const t = await setup((req) => {
      if (req.path === '/v1/auth/refresh') {
        n++;
        return { status: 200, json: authResponse(n) };
      }
      return { status: 200, json: ME };
    });
    expect(await t.api.refreshTokens(null)).toBe('access-2');
    expect(await t.api.refreshTokens('access-2')).toBe('access-3'); // the access token expired again later
    const refreshBodies = t.server.calls.filter((c) => c.path === '/v1/auth/refresh').map((c) => c.body.refreshToken);
    expect(refreshBodies).toEqual(['refresh-1', 'refresh-2']);
  });

  it('retries only once: a second 401 is an error, not another refresh', async () => {
    const t = await setup((req) => (req.path === '/v1/auth/refresh' ? { status: 200, json: authResponse(2) } : { status: 401, json: apiError('unauthorized') }));
    await expect(t.api.me()).rejects.toMatchObject({ kind: 'unauthorized', status: 401 });
    expect(t.server.count('/v1/auth/refresh')).toBe(1);
    expect(t.server.count('/v1/me')).toBe(2);
    expect(t.lost).toEqual([]); // the session is still good, only this call was refused
  });

  it.each(['invalid_refresh', 'refresh_reused'])('ends the session when the server answers %s: tokens deleted, signed-out, reported once', async (code) => {
    const t = await setup((req) => (req.path === '/v1/auth/refresh' ? { status: 401, json: apiError(code) } : { status: 401, json: apiError('unauthorized') }));
    const results = await Promise.allSettled([t.api.me(), t.api.me()]);
    for (const r of results) expect(r).toMatchObject({ status: 'rejected', reason: { kind: 'session-lost', code } });
    expect(t.server.count('/v1/auth/refresh')).toBe(1);
    expect(t.lost).toEqual(['expired']);
    expect(await t.stored()).toBeNull();
    expect(t.api.hasSession()).toBe(false);
    // And it stays ended: no more requests go out.
    await expect(t.api.me()).rejects.toMatchObject({ kind: 'signed-out' });
    expect(t.server.count('/v1/auth/refresh')).toBe(1);
  });

  it('reports a deleted account', async () => {
    const t = await setup((req) => (req.path === '/v1/auth/refresh' ? { status: 401, json: apiError('account_deleted') } : { status: 401, json: apiError('unauthorized') }));
    await expect(t.api.me()).rejects.toMatchObject({ kind: 'session-lost' });
    expect(t.lost).toEqual(['deleted']);
  });

  it.each<[string, FakeReply]>([
    ['offline', 'network-error'],
    ['a server error', { status: 503, json: apiError('auth_unavailable') }],
    ['rate limiting', { status: 429, json: apiError('rate_limited') }],
    ['a 401 that is not from the API (a captive portal)', { status: 401 }],
  ])('keeps the session when the refresh merely fails (%s)', async (_name, reply) => {
    let refreshReply: FakeReply = reply;
    const t = await setup((req) => {
      if (req.path === '/v1/auth/refresh') return refreshReply;
      return bearer(req) === 'Bearer access-2' ? { status: 200, json: ME } : { status: 401, json: apiError('unauthorized') };
    });
    await expect(t.api.me()).rejects.toBeInstanceOf(ApiRequestError);
    expect(t.lost).toEqual([]);
    expect(await t.stored()).toMatchObject({ refreshToken: 'refresh-1' }); // untouched
    // Back online: the next call refreshes and works.
    refreshReply = { status: 200, json: authResponse(2) };
    expect((await t.api.me()).id).toBe('user-1');
    expect(await t.stored()).toMatchObject({ refreshToken: 'refresh-2' });
  });

  it('discards a refresh that finishes after the learner signed out: the session is not resurrected', async () => {
    const gate = deferred();
    const t = await setup(async (req) => {
      if (req.path === '/v1/auth/refresh') {
        await gate.promise;
        return { status: 200, json: authResponse(2) };
      }
      return { status: 401, json: apiError('unauthorized') };
    });
    const call = t.api.me().catch((e: ApiRequestError) => e);
    await vi.waitFor(() => expect(t.server.count('/v1/auth/refresh')).toBe(1));
    await t.api.forget(); // sign-out while the refresh is on the wire
    gate.resolve();
    expect(await call).toMatchObject({ kind: 'session-lost', code: 'superseded' });
    expect(await t.stored()).toBeNull();
    expect(t.api.hasSession()).toBe(false);
    expect(t.lost).toEqual([]);
  });

  it('keeps working in memory when the new tokens cannot be written (and retries the write once)', async () => {
    const t = await setup((req) => {
      if (req.path === '/v1/auth/refresh') return { status: 200, json: authResponse(2) };
      return bearer(req) === 'Bearer access-2' ? { status: 200, json: ME } : { status: 401, json: apiError('unauthorized') };
    });
    t.kv.failWrites = 1; // the first write fails, the retry succeeds
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    await t.api.me();
    expect(await t.stored()).toMatchObject({ refreshToken: 'refresh-2' });

    const t2 = await setup((req) => {
      if (req.path === '/v1/auth/refresh') return { status: 200, json: authResponse(2) };
      return bearer(req) === 'Bearer access-2' ? { status: 200, json: ME } : { status: 401, json: apiError('unauthorized') };
    });
    t2.kv.failWrites = 2; // both fail: the session lives in memory until the app closes
    await t2.api.me();
    expect(t2.api.hasSession()).toBe(true);
    expect(await t2.stored()).toMatchObject({ refreshToken: 'refresh-1' });
  });
});

describe('several tabs of the web app', () => {
  it('takes the tokens another tab refreshed while this one waited for the lock, instead of refreshing with an old token', async () => {
    const { kv, storage } = memoryStorage();
    await storage.saveTokens({ accessToken: 'access-1', accessTokenExpiresAt: new Date(NOW + 3600_000).toISOString(), refreshToken: 'refresh-1', userId: 'user-1' });
    const server = fakeFetch((req) => (req.path === '/v1/auth/refresh' ? { status: 500 } : bearer(req) === 'Bearer access-2' ? { status: 200, json: ME } : { status: 401, json: apiError('unauthorized') }));
    const api = createApiClient({
      baseUrl: '',
      fetch: server.fetch,
      storage,
      // The lock is held by "another tab" for a moment, and that tab stores its refreshed tokens before releasing it.
      exclusive: async (run) => {
        await storage.saveTokens({ accessToken: 'access-2', accessTokenExpiresAt: new Date(NOW + 3602_000).toISOString(), refreshToken: 'refresh-2', userId: 'user-1' });
        return run();
      },
    });
    await api.init();
    expect((await api.me()).id).toBe('user-1');
    expect(server.count('/v1/auth/refresh')).toBe(0); // no second use of refresh-1
    expect(JSON.parse((await kv.get(KEYS.tokens))!)).toMatchObject({ refreshToken: 'refresh-2' });
  });

  it('does not mistake an older value left in storage (a failed write) for another tab\'s work', async () => {
    let n = 1;
    const t = await setup((req) => {
      if (req.path === '/v1/auth/refresh') {
        n++;
        return { status: 200, json: authResponse(n) };
      }
      return { status: 200, json: ME };
    });
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    t.kv.failWrites = 2;
    await t.api.refreshTokens(null); // refresh-2 lives in memory only; storage still has refresh-1
    await t.api.refreshTokens(null);
    expect(t.server.calls.filter((c) => c.path === '/v1/auth/refresh').map((c) => c.body.refreshToken)).toEqual(['refresh-1', 'refresh-2']);
  });
});

describe('sign-in', () => {
  it('stores the tokens before it resolves and makes them the session', async () => {
    const { kv, storage } = memoryStorage();
    const server = fakeFetch(() => ({ status: 200, json: authResponse(5) }));
    const api = createApiClient({ baseUrl: 'https://api.example.com', fetch: server.fetch, storage });
    await api.init();
    expect(api.hasSession()).toBe(false);
    const auth = await api.signInWithGoogle('google-id-token', 'android');
    expect(auth.user.id).toBe('user-1');
    expect(server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/auth/google', authorization: null, body: { idToken: 'google-id-token', deviceLabel: 'android' } });
    expect(JSON.parse((await kv.get(KEYS.tokens))!)).toMatchObject({ accessToken: 'access-5', refreshToken: 'refresh-5', userId: 'user-1' });
    expect(api.currentUserId()).toBe('user-1');
  });

  it('maps a refused Google token to unauthorized and stores nothing', async () => {
    const { kv, storage } = memoryStorage();
    const server = fakeFetch(() => ({ status: 401, json: apiError('invalid_token') }));
    const api = createApiClient({ baseUrl: '', fetch: server.fetch, storage });
    await expect(api.signInWithGoogle('x')).rejects.toMatchObject({ kind: 'unauthorized', code: 'invalid_token' });
    expect(await kv.get(KEYS.tokens)).toBeNull();
  });

  it('rejects an AuthResponse of the wrong shape', async () => {
    const { storage } = memoryStorage();
    const api = createApiClient({ baseUrl: '', fetch: fakeFetch(() => ({ status: 200, json: { accessToken: 'a' } })).fetch, storage });
    await expect(api.signInWithGoogle('x')).rejects.toMatchObject({ kind: 'bad-response' });
    expect(api.hasSession()).toBe(false);
  });
});

describe('getAccessToken (for the sync engine)', () => {
  it('returns the stored token while it is good, without a network call', async () => {
    const t = await setup(() => ({ status: 500 }));
    expect(await t.api.getAccessToken()).toBe('access-1');
    expect(t.server.calls).toHaveLength(0);
  });

  it('refreshes (single-flight) a token that is about to expire', async () => {
    const gate = deferred();
    const t = await setup(
      async (req) => {
        await gate.promise;
        return req.path === '/v1/auth/refresh' ? { status: 200, json: authResponse(2) } : { status: 500 };
      },
      { now: () => NOW + 3600_000 - 30_000 }, // 30 s left: inside the 60 s window
    );
    const a = t.api.getAccessToken();
    const b = t.api.getAccessToken();
    gate.resolve();
    expect(await Promise.all([a, b])).toEqual(['access-2', 'access-2']);
    expect(t.server.count('/v1/auth/refresh')).toBe(1);
  });

  it('is null when signed out or when the refresh fails', async () => {
    const t = await setup(() => 'network-error', { now: () => NOW + 7200_000 });
    expect(await t.api.getAccessToken()).toBeNull();
    await t.api.forget();
    expect(await t.api.getAccessToken()).toBeNull();
  });
});

describe('logout', () => {
  it('is best effort and never throws', async () => {
    const t = await setup(() => 'network-error');
    await expect(t.api.logout()).resolves.toBeUndefined();
    const ok = await setup(() => ({ status: 204 }));
    await ok.api.logout();
    expect(ok.server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/auth/logout', authorization: 'Bearer access-1' });
  });
});
