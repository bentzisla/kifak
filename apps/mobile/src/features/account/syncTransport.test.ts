import { SYNC_SCHEMA_VERSION, type SyncRequest } from '@app/sync-protocol';
import { describe, expect, it, vi } from 'vitest';

import { SyncTransportError } from '@/data/sync/transport';

import { createApiClient } from './api';
import { KEYS } from './authStorage';
import { createSyncTransport, SYNC_TIMEOUT_MS, toTransportError } from './syncTransport';
import { apiError, authResponse, fakeFetch, memoryStorage, NOW, type FakeReply, type FakeRequest } from './testing/fakes';

const TOKENS = { accessToken: 'access-1', accessTokenExpiresAt: new Date(NOW + 3600_000).toISOString(), refreshToken: 'refresh-1', userId: 'user-1' };
const REQUEST: SyncRequest = { deviceId: 'device-1', schemaVersion: SYNC_SCHEMA_VERSION, cursor: null, push: [] };
const BODY = { accepted: [], rejected: [], pull: [], cursor: '0', hasMore: false, stats: { anything: 'the engine validates it' } };

async function transportFor(handler: (req: FakeRequest) => FakeReply | Promise<FakeReply>, signedIn = true) {
  const { kv, storage } = memoryStorage(signedIn ? { [KEYS.tokens]: JSON.stringify(TOKENS) } : {});
  const server = fakeFetch(handler);
  const lost: string[] = [];
  const api = createApiClient({ baseUrl: 'https://api.example.com', fetch: server.fetch, storage, now: () => NOW, onSessionLost: (r) => lost.push(r) });
  await api.init();
  return { transport: createSyncTransport(api), api, server, kv, lost };
}

const kindOf = async (p: Promise<unknown>) => {
  try {
    await p;
    return 'ok';
  } catch (e) {
    expect(e).toBeInstanceOf(SyncTransportError);
    return (e as SyncTransportError).kind;
  }
};

describe('the sync transport', () => {
  it('POSTs the request to /v1/sync with the access token and hands over the body as it came', async () => {
    const t = await transportFor(() => ({ status: 200, json: BODY }));

    expect(await t.transport.sync(REQUEST)).toEqual(BODY);

    expect(t.server.calls).toEqual([{ method: 'POST', path: '/v1/sync', authorization: 'Bearer access-1', body: REQUEST }]);
  });

  it('does not validate the answer itself (the engine skips one bad event, it does not drop the whole answer)', async () => {
    const t = await transportFor(() => ({ status: 200, json: { pull: [{ not: 'an event' }], other: 1 } }));
    expect(await t.transport.sync(REQUEST)).toEqual({ pull: [{ not: 'an event' }], other: 1 });
  });

  it('no network is offline', async () => {
    expect(await kindOf((await transportFor(() => 'network-error')).transport.sync(REQUEST))).toBe('offline');
  });

  it('no answer within the timeout is offline too (30 s: a sync carries more than the default request)', async () => {
    vi.useFakeTimers();
    try {
      const t = await transportFor(() => 'hang');
      const result = kindOf(t.transport.sync(REQUEST));
      await vi.advanceTimersByTimeAsync(SYNC_TIMEOUT_MS - 1);
      expect(t.server.calls).toHaveLength(1); // still waiting
      await vi.advanceTimersByTimeAsync(2);
      expect(await result).toBe('offline');
    } finally {
      vi.useRealTimers();
    }
  });

  it('a 401 is refreshed once and sent again; a 401 that stays is unauthorized', async () => {
    let syncs = 0;
    const refreshed = await transportFor((req) => {
      if (req.path === '/v1/auth/refresh') return { status: 200, json: authResponse(2) };
      return ++syncs === 1 ? { status: 401, json: apiError('unauthorized') } : { status: 200, json: BODY };
    });
    expect(await refreshed.transport.sync(REQUEST)).toEqual(BODY);
    expect(refreshed.server.count('/v1/auth/refresh')).toBe(1);
    expect(refreshed.server.calls.filter((c) => c.path === '/v1/sync').map((c) => c.authorization)).toEqual(['Bearer access-1', 'Bearer access-2']);

    const stuck = await transportFor((req) => (req.path === '/v1/auth/refresh' ? { status: 200, json: authResponse(2) } : { status: 401, json: apiError('unauthorized') }));
    expect(await kindOf(stuck.transport.sync(REQUEST))).toBe('unauthorized');
    expect(stuck.server.count('/v1/sync')).toBe(2); // one retry, never a loop
  });

  it('a refused refresh ends the session (the client reports it) and the sync is unauthorized', async () => {
    const t = await transportFor((req) => (req.path === '/v1/auth/refresh' ? { status: 401, json: apiError('invalid_refresh') } : { status: 401, json: apiError('unauthorized') }));

    expect(await kindOf(t.transport.sync(REQUEST))).toBe('unauthorized');

    expect(t.lost).toEqual(['expired']);
    expect(await t.kv.get(KEYS.tokens)).toBeNull();
  });

  it('a refresh that merely fails (offline) is offline, and keeps the session', async () => {
    const t = await transportFor((req) => (req.path === '/v1/auth/refresh' ? 'network-error' : { status: 401, json: apiError('unauthorized') }));
    expect(await kindOf(t.transport.sync(REQUEST))).toBe('offline');
    expect(await t.kv.get(KEYS.tokens)).not.toBeNull();
    expect(t.lost).toEqual([]);
  });

  it('no session on this device is unauthorized, and nothing is sent', async () => {
    const t = await transportFor(() => ({ status: 200, json: BODY }), false);
    expect(await kindOf(t.transport.sync(REQUEST))).toBe('unauthorized');
    expect(t.server.calls).toHaveLength(0);
  });

  it('409 upgrade_required is told apart from other conflicts', async () => {
    expect(await kindOf((await transportFor(() => ({ status: 409, json: apiError('upgrade_required') }))).transport.sync(REQUEST))).toBe('upgrade_required');
    expect(await kindOf((await transportFor(() => ({ status: 409, json: apiError('conflict') }))).transport.sync(REQUEST))).toBe('error');
  });

  it('429 is rate_limited (not an error) and carries the Retry-After, in ms; without a usable header it says null', async () => {
    const limited = async (headers?: Record<string, string>) => {
      const t = await transportFor(() => ({ status: 429, json: apiError('rate_limited'), headers }));
      try {
        await t.transport.sync(REQUEST);
        return null;
      } catch (e) {
        expect(e).toBeInstanceOf(SyncTransportError);
        return e as SyncTransportError;
      }
    };
    expect(await limited({ 'Retry-After': '7' })).toMatchObject({ kind: 'rate_limited', retryAfterMs: 7000 });
    expect(await limited({ 'retry-after': '60' })).toMatchObject({ kind: 'rate_limited', retryAfterMs: 60_000 });
    const odd: (Record<string, string> | undefined)[] = [undefined, {}, { 'Retry-After': 'Wed, 21 Oct 2026 07:28:00 GMT' }, { 'Retry-After': '-5' }, { 'Retry-After': '' }, { 'Retry-After': '1e9' }];
    for (const headers of odd) {
      expect(await limited(headers)).toMatchObject({ kind: 'rate_limited', retryAfterMs: null });
    }
  });

  it('a 429 is neither refreshed nor retried (one request)', async () => {
    const t = await transportFor(() => ({ status: 429, json: apiError('rate_limited'), headers: { 'Retry-After': '3' } }));
    expect(await kindOf(t.transport.sync(REQUEST))).toBe('rate_limited');
    expect(t.server.calls).toHaveLength(1);
  });

  it.each<[string, { status: number; json?: unknown }]>([
    ['a server error', { status: 500, json: apiError('internal_error') }],
    ['a body that is too large', { status: 413, json: apiError('too_large') }],
    ['an invalid request', { status: 400, json: apiError('invalid_request') }],
    ['the daily quota', { status: 503, json: apiError('quota') }],
    ['an answer that is not JSON', { status: 200 }],
  ])('%s is an error', async (_name, reply) => {
    const t = await transportFor(() => reply);
    if (reply.status === 200) {
      // A 200 without a usable body reaches the engine as it is: its own check turns it into an error.
      expect(await t.transport.sync(REQUEST)).toBeNull();
    } else {
      expect(await kindOf(t.transport.sync(REQUEST))).toBe('error');
    }
  });

  describe('whose events these are (security review F15)', () => {
    const OTHER = authResponse(7, { id: 'user-2' });

    it('sends the events of the expected user with that user\'s token, refresh included', async () => {
      let syncs = 0;
      const t = await transportFor((req) => {
        if (req.path === '/v1/auth/refresh') return { status: 200, json: authResponse(2) };
        return ++syncs === 1 ? { status: 401, json: apiError('unauthorized') } : { status: 200, json: BODY };
      });
      expect(await t.transport.sync(REQUEST, { userId: 'user-1' })).toEqual(BODY);
      expect(t.server.calls.filter((c) => c.path === '/v1/sync').map((c) => c.authorization)).toEqual(['Bearer access-1', 'Bearer access-2']);
    });

    it('refuses (unauthorized, nothing on the wire) when the session on the device is another user\'s by the time of the request', async () => {
      const t = await transportFor(() => ({ status: 200, json: BODY }));
      // The old account's session ended and the learner signed in as someone else, but the data layer has not caught up yet.
      await t.api.adopt(OTHER);

      expect(await kindOf(t.transport.sync(REQUEST, { userId: 'user-1' }))).toBe('unauthorized');

      expect(t.server.calls).toHaveLength(0); // the old store's events never left, with anybody's token
      // The same request for the user who IS signed in goes through.
      expect(await t.transport.sync(REQUEST, { userId: 'user-2' })).toEqual(BODY);
      expect(t.server.calls.map((c) => c.authorization)).toEqual(['Bearer access-7']);
    });

    it('refuses to send again with the new user\'s token when the sign-in happened while the first request was in the air', async () => {
      const ref: { api?: Awaited<ReturnType<typeof transportFor>>['api'] } = {};
      const t = await transportFor(async (req) => {
        if (req.path !== '/v1/sync') return { status: 500 };
        // The first answer is a 401, and by the time it arrives the session was lost and another user signed in.
        await ref.api!.adopt(OTHER);
        return { status: 401, json: apiError('unauthorized') };
      });
      ref.api = t.api;

      expect(await kindOf(t.transport.sync(REQUEST, { userId: 'user-1' }))).toBe('unauthorized');

      // One request, with the old user's own token; the retry that would have carried the same events with `access-7` never happened.
      expect(t.server.calls.map((c) => [c.path, c.authorization])).toEqual([['/v1/sync', 'Bearer access-1']]);
    });

    it('a request that names no user is not checked (everything else the client sends)', async () => {
      const t = await transportFor(() => ({ status: 200, json: BODY }));
      await t.api.adopt(OTHER);
      expect(await t.transport.sync(REQUEST)).toEqual(BODY);
      expect(t.server.calls.map((c) => c.authorization)).toEqual(['Bearer access-7']);
    });
  });

  it('never puts a token, an email or a name in the error', () => {
    const e = toTransportError(new Error('Bearer access-1 dana@example.com'));
    expect(e).toBeInstanceOf(SyncTransportError);
    expect(e.kind).toBe('error');
    expect(e.message).toBe('error');
  });
});

describe('previousAccountDeleted', () => {
  it('POSTs the owner and device id to /v1/me/previous-account and returns the answer', async () => {
    const t = await transportFor(() => ({ status: 200, json: { deleted: true } }));
    expect(await t.transport.previousAccountDeleted!({ owner: 'old-user', deviceId: 'device-1' }, { userId: 'user-1' })).toBe(true);
    expect(t.server.calls).toEqual([
      { method: 'POST', path: '/v1/me/previous-account', authorization: 'Bearer access-1', body: { userId: 'old-user', deviceId: 'device-1' } },
    ]);
  });

  it('throws a transport error on no answer, a refusal or a body it cannot read', async () => {
    expect(await kindOf((await transportFor(() => ({ status: 500, json: apiError('internal') }))).transport.previousAccountDeleted!({ owner: 'o', deviceId: 'd' })))
      .toBe('error');
    expect(await kindOf((await transportFor(() => ({ status: 200, json: { deleted: 'yes' } }))).transport.previousAccountDeleted!({ owner: 'o', deviceId: 'd' })))
      .toBe('error');
    expect(await kindOf((await transportFor(() => ({ status: 200, json: { deleted: true } }))).transport.previousAccountDeleted!({ owner: 'o', deviceId: 'd' }, { userId: 'someone-else' })))
      .toBe('unauthorized');
  });
});
