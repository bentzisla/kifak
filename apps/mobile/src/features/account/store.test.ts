import type { AuthResponse } from '@app/sync-protocol';
import { describe, expect, it, vi } from 'vitest';

import { createApiClient } from './api';
import { KEYS } from './authStorage';
import { createAccount, type AccountDeps } from './store';
import { apiError, authResponse, fakeFetch, memoryStorage, NOW, type FakeReply, type FakeRequest } from './testing/fakes';

const meOf = (auth: AuthResponse, email = 'dana@example.com') => ({ user: { ...auth.user, email, visibility: 'followers', searchable: true } });

type Setup = {
  stored?: { tokens?: Record<string, unknown>; profile?: Record<string, unknown> };
  available?: boolean;
  handoff?: AuthResponse | null;
  handler?: (req: FakeRequest) => FakeReply | Promise<FakeReply>;
  afterSignOut?: () => Promise<void>;
};

function setup(o: Setup = {}) {
  const initial: Record<string, string> = {};
  if (o.stored?.tokens) initial[KEYS.tokens] = JSON.stringify(o.stored.tokens);
  if (o.stored?.profile) initial[KEYS.profile] = JSON.stringify(o.stored.profile);
  const { kv, storage } = memoryStorage(initial);
  const server = fakeFetch(
    o.handler ??
      ((req) => {
        if (req.path === '/v1/me' && req.method === 'GET') return { status: 200, json: meOf(authResponse(1)) };
        if (req.path === '/v1/auth/logout' || (req.path === '/v1/me' && req.method === 'DELETE')) return { status: 204 };
        return { status: 500 };
      }),
  );
  const deps: AccountDeps = {
    available: o.available ?? true,
    makeApi: (onSessionLost) => createApiClient({ baseUrl: 'https://api.example.com', fetch: server.fetch, storage, now: () => NOW, onSessionLost }),
    storage,
    deviceLabel: 'android',
    consumeHandoff: () => o.handoff ?? null,
    afterSignOut: o.afterSignOut,
  };
  const { useAccountStore, api } = createAccount(deps);
  return { store: useAccountStore, api, kv, server, state: () => useAccountStore.getState() };
}

const TOKENS = { accessToken: 'access-1', accessTokenExpiresAt: new Date(NOW + 3600_000).toISOString(), refreshToken: 'refresh-1', userId: 'user-1' };
const PROFILE = { user: authResponse(1).user, email: 'dana@example.com', expired: false };
const flush = () => new Promise((r) => setTimeout(r, 0));

describe('init', () => {
  it('is unavailable without a configured backend, and never touches the network', async () => {
    const t = setup({ available: false });
    await t.state().init();
    expect(t.state()).toMatchObject({ status: 'unavailable', initialized: true, user: null });
    expect(t.server.calls).toHaveLength(0);
    expect(await t.state().signInWithIdToken('x')).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('starts signed out when nothing is stored', async () => {
    const t = setup();
    await t.state().init();
    expect(t.state()).toMatchObject({ status: 'signed-out', initialized: true, user: null });
    expect(t.server.calls).toHaveLength(0);
  });

  it('shows the saved account at once (no waiting for the network) and refreshes the profile in the background', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: { ...PROFILE, email: null } } });
    await t.state().init();
    expect(t.state()).toMatchObject({ status: 'signed-in', initialized: true });
    expect(t.state().user?.displayName).toBe('Dana');
    await vi.waitFor(() => expect(t.state().user?.email).toBe('dana@example.com'));
    expect(JSON.parse((await t.kv.get(KEYS.profile))!)).toMatchObject({ email: 'dana@example.com', expired: false });
  });

  it('stays signed in, with the cached profile, when the profile cannot be refreshed (offline)', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE }, handler: () => 'network-error' });
    await t.state().init();
    await flush();
    expect(t.state()).toMatchObject({ status: 'signed-in' });
    expect(t.state().user?.email).toBe('dana@example.com');
  });

  it('comes back as expired when the last session was refused', async () => {
    const t = setup({ stored: { profile: { ...PROFILE, expired: true } } });
    await t.state().init();
    expect(t.state()).toMatchObject({ status: 'expired', user: { displayName: 'Dana' } });
  });

  it('adopts a sign-in handed over by the web redirect, stores it, and says so once', async () => {
    const t = setup({ handoff: authResponse(7) });
    await t.state().init();
    expect(t.state()).toMatchObject({ status: 'signed-in', justSignedIn: true, initialized: true });
    expect(JSON.parse((await t.kv.get(KEYS.tokens))!)).toMatchObject({ accessToken: 'access-7', refreshToken: 'refresh-7' });
    t.state().clearJustSignedIn();
    expect(t.state().justSignedIn).toBe(false);
  });

  it('runs once however often it is called', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE } });
    await Promise.all([t.state().init(), t.state().init()]);
    await t.state().init();
    await flush();
    expect(t.server.count('/v1/me')).toBe(1);
  });
});

describe('signInWithIdToken', () => {
  it('signs in, stores the session and the profile, and fills in the email', async () => {
    const t = setup({
      handler: (req) => {
        if (req.path === '/v1/auth/google') return { status: 200, json: authResponse(4) };
        if (req.path === '/v1/me') return { status: 200, json: meOf(authResponse(4)) };
        return { status: 500 };
      },
    });
    await t.state().init();
    expect(await t.state().signInWithIdToken('google-token')).toEqual({ ok: true });
    expect(t.state()).toMatchObject({ status: 'signed-in' });
    expect(t.server.calls[0]).toMatchObject({ path: '/v1/auth/google', body: { idToken: 'google-token', deviceLabel: 'android' } });
    expect(JSON.parse((await t.kv.get(KEYS.tokens))!)).toMatchObject({ accessToken: 'access-4' });
    await vi.waitFor(() => expect(t.state().user?.email).toBe('dana@example.com'));
  });

  it.each<[string, FakeReply, string]>([
    ['offline', 'network-error', 'network'],
    ['Google token refused', { status: 401, json: apiError('invalid_token') }, 'google'],
    ['not configured', { status: 503, json: apiError('auth_not_configured') }, 'server'],
    ['Google keys down', { status: 503, json: apiError('auth_unavailable') }, 'server'],
    ['rate limited', { status: 429, json: apiError('rate_limited') }, 'server'],
    ['garbage', { status: 200, json: { nope: true } }, 'server'],
  ])('fails cleanly when %s: back to signed out, nothing stored', async (_n, reply, reason) => {
    const t = setup({ handler: () => reply });
    await t.state().init();
    expect(await t.state().signInWithIdToken('t')).toEqual({ ok: false, reason });
    expect(t.state().status).toBe('signed-out');
    expect(await t.kv.get(KEYS.tokens)).toBeNull();
  });

  it('shows signing-in while it waits, and ignores a second tap', async () => {
    let release!: (r: FakeReply) => void;
    const t = setup({ handler: () => new Promise<FakeReply>((r) => (release = r)) });
    await t.state().init();
    const first = t.state().signInWithIdToken('t');
    expect(t.state().status).toBe('signing-in');
    expect(await t.state().signInWithIdToken('t')).toEqual({ ok: true });
    expect(t.server.calls).toHaveLength(1);
    release({ status: 200, json: authResponse(1) });
    await first;
  });

  it('can sign in again after the session expired, and a failed attempt leaves it expired', async () => {
    const t = setup({ stored: { profile: { ...PROFILE, expired: true } }, handler: () => 'network-error' });
    await t.state().init();
    expect((await t.state().signInWithIdToken('t')).ok).toBe(false);
    expect(t.state().status).toBe('expired');
  });
});

describe('an expired session', () => {
  const refreshRefused = (code: string) => (req: FakeRequest): FakeReply => {
    if (req.path === '/v1/auth/refresh') return { status: 401, json: apiError(code) };
    return { status: 401, json: apiError('unauthorized') };
  };

  it('becomes "expired" (not signed out), keeps the profile for the card, and survives a restart', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE }, handler: refreshRefused('refresh_reused') });
    await t.state().init();
    await vi.waitFor(() => expect(t.state().status).toBe('expired'));
    expect(t.state().user?.displayName).toBe('Dana');
    expect(await t.kv.get(KEYS.tokens)).toBeNull();
    expect(JSON.parse((await t.kv.get(KEYS.profile))!)).toMatchObject({ expired: true });

    // "Restart": a new store over the same storage.
    const again = setup({ stored: { profile: JSON.parse((await t.kv.get(KEYS.profile))!) } });
    await again.state().init();
    expect(again.state().status).toBe('expired');
  });

  it('says the account was deleted elsewhere, and goes back to a guest', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE }, handler: refreshRefused('account_deleted') });
    await t.state().init();
    await vi.waitFor(() => expect(t.state().status).toBe('signed-out'));
    expect(t.state()).toMatchObject({ deletedElsewhere: true, user: null });
    expect(await t.kv.get(KEYS.profile)).toBeNull();
    t.state().clearDeletedElsewhere();
    expect(t.state().deletedElsewhere).toBe(false);
  });
});

describe('signOut', () => {
  it('ends the session on the server, forgets tokens and profile, and signs out of Google', async () => {
    const afterSignOut = vi.fn(async () => undefined);
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE }, afterSignOut });
    await t.state().init();
    await t.state().signOut();
    expect(t.server.calls.find((c) => c.path === '/v1/auth/logout')).toMatchObject({ method: 'POST', authorization: 'Bearer access-1' });
    expect(t.state()).toMatchObject({ status: 'signed-out', user: null });
    expect(await t.kv.get(KEYS.tokens)).toBeNull();
    expect(await t.kv.get(KEYS.profile)).toBeNull();
    expect(afterSignOut).toHaveBeenCalledTimes(1);
  });

  it('signs out even when the server cannot be reached', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE }, handler: () => 'network-error' });
    await t.state().init();
    await t.state().signOut();
    expect(t.state().status).toBe('signed-out');
    expect(await t.kv.get(KEYS.tokens)).toBeNull();
  });

  it('is not reported as "expired" when the server ends the session during the sign-out itself', async () => {
    const t = setup({
      stored: { tokens: TOKENS, profile: PROFILE },
      handler: (req) => (req.path === '/v1/auth/refresh' ? { status: 401, json: apiError('invalid_refresh') } : { status: 401, json: apiError('unauthorized') }),
    });
    await t.state().init();
    await t.state().signOut();
    expect(t.state().status).toBe('signed-out');
    expect(await t.kv.get(KEYS.profile)).toBeNull();
  });

  it('does not touch the learning data: it only knows about the account', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE } });
    await t.kv.set('arabic.progress', 'keep me');
    await t.state().init();
    await t.state().signOut();
    expect(await t.kv.get('arabic.progress')).toBe('keep me');
  });

  it('keeps the one-time offer flag, so the first-lesson offer does not come back', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE } });
    await t.kv.set(KEYS.promptSeen, '1');
    await t.state().init();
    await t.state().signOut();
    expect(await t.kv.get(KEYS.promptSeen)).toBe('1');
  });
});

describe('deleteAccount', () => {
  it('deletes on the server, then forgets the session; the device keeps its learning data', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE } });
    await t.state().init();
    expect(await t.state().deleteAccount()).toBe('ok');
    expect(t.server.calls.find((c) => c.method === 'DELETE')).toMatchObject({ path: '/v1/me', authorization: 'Bearer access-1' });
    expect(t.state()).toMatchObject({ status: 'signed-out', user: null });
    expect(await t.kv.get(KEYS.tokens)).toBeNull();
    expect(await t.kv.get(KEYS.profile)).toBeNull();
  });

  it('stays signed in and says why when the server cannot be reached or fails', async () => {
    const replies: [FakeReply, string][] = [
      ['network-error', 'network'],
      [{ status: 500, json: apiError('internal_error') }, 'server'],
      [{ status: 503, json: apiError('x') }, 'server'],
    ];
    for (const [reply, expected] of replies) {
      const t = setup({ stored: { tokens: TOKENS, profile: PROFILE }, handler: (req) => (req.method === 'DELETE' ? reply : { status: 200, json: meOf(authResponse(1)) }) });
      await t.state().init();
      expect(await t.state().deleteAccount()).toBe(expected);
      expect(t.state().status).toBe('signed-in');
      expect(await t.kv.get(KEYS.tokens)).not.toBeNull();
    }
  });

  it('does NOT claim success when the session was already refused: nothing is known to be deleted', async () => {
    const t = setup({
      stored: { tokens: TOKENS, profile: PROFILE },
      handler: (req) => (req.path === '/v1/auth/refresh' ? { status: 401, json: apiError('invalid_refresh') } : { status: 401, json: apiError('unauthorized') }),
    });
    await t.state().init();
    await vi.waitFor(() => expect(t.state().status).toBe('expired'));
    expect(await t.state().deleteAccount()).toBe('expired');
    expect(t.state().status).toBe('expired');
  });

  it('treats a vanished session as success only after its own earlier attempt had no answer', async () => {
    let attempt = 0;
    const t = setup({
      stored: { tokens: TOKENS, profile: PROFILE },
      handler: (req) => {
        if (req.method === 'GET') return { status: 200, json: meOf(authResponse(1)) };
        if (req.path === '/v1/me' && req.method === 'DELETE') {
          attempt++;
          // First try: the server deletes the account but the answer is lost. Second try: the session is gone.
          return attempt === 1 ? 'hang' : { status: 401, json: apiError('unauthorized') };
        }
        if (req.path === '/v1/auth/refresh') return { status: 401, json: apiError('invalid_refresh') };
        return { status: 500 };
      },
    });
    await t.state().init();
    vi.useFakeTimers();
    const first = t.state().deleteAccount();
    await vi.advanceTimersByTimeAsync(15_001);
    expect(await first).toBe('unknown');
    vi.useRealTimers();
    expect(t.state().status).toBe('signed-in');
    expect(await t.state().deleteAccount()).toBe('ok');
    expect(t.state().status).toBe('signed-out');
    expect(await t.kv.get(KEYS.tokens)).toBeNull();
  });

  it('refuses when not signed in', async () => {
    const t = setup();
    await t.state().init();
    expect(await t.state().deleteAccount()).toBe('expired');
    expect(t.server.calls).toHaveLength(0);
  });
});

describe('updateDisplayName', () => {
  it('trims, validates, and updates the shown profile', async () => {
    const t = setup({
      stored: { tokens: TOKENS, profile: PROFILE },
      handler: (req) => {
        if (req.method === 'PATCH') return { status: 200, json: meOf(authResponse(1, { displayName: req.body.displayName })) };
        return { status: 200, json: meOf(authResponse(1)) };
      },
    });
    await t.state().init();
    await flush();
    expect(await t.state().updateDisplayName('   ')).toBe('invalid');
    expect(await t.state().updateDisplayName('x'.repeat(41))).toBe('invalid');
    expect(await t.state().updateDisplayName('  Dana Levi ')).toBe('ok');
    expect(t.server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ displayName: 'Dana Levi' });
    expect(t.state().user?.displayName).toBe('Dana Levi');
  });

  it('reports network and server problems', async () => {
    const t = setup({ stored: { tokens: TOKENS, profile: PROFILE }, handler: (req) => (req.method === 'PATCH' ? 'network-error' : { status: 200, json: meOf(authResponse(1)) }) });
    await t.state().init();
    expect(await t.state().updateDisplayName('Dana')).toBe('network');
  });
});
