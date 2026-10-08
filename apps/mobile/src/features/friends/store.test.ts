import type { FakeReply, FakeRequest } from '../account/testing/fakes';
import { describe, expect, it, vi } from 'vitest';

import { serializeCache } from './cache';
import { STALE_MS } from './store';
import { flush, friendRow, fullSummary, harness, lockedSummaryOf, meResponse, memoryCacheStorage, requestRow, uid } from './testing/harness';

type Handler = (req: FakeRequest) => FakeReply | Promise<FakeReply>;

const following = (rows = [friendRow(1), friendRow(2)], requests = [requestRow(7)], followersCount = 3) => ({ following: rows, requests, followersCount });

/** A server that answers the friends list and 404s everything else, so a surprise request fails the test loudly. */
const listHandler = (body: () => unknown = () => following()): Handler => (req) =>
  req.method === 'GET' && req.path === '/v1/following' ? { status: 200, json: body() } : { status: 404, json: { error: { code: 'not_found', message: 'x' } } };

const stored = (userId: string, fetchedAt: number, rows = [friendRow(5)]) => serializeCache({ fetchedAt, following: rows, requests: [], followersCount: 1, summaries: {}, invite: null, handlePromptSeen: false, nudgedToday: {} });

describe('refresh', () => {
  it('fetches the list with the token, sorts it by recent activity and keeps the offline copy', async () => {
    const t = await harness({
      handler: listHandler(() =>
        following([friendRow(1, { displayName: 'Old', lastActiveDay: '2026-10-01' }), friendRow(2, { displayName: 'New', lastActiveDay: '2026-10-14' }), friendRow(3, { displayName: 'None', lastActiveDay: null })]),
      ),
    });
    await t.state().enter(uid(1));
    expect(await t.state().refresh()).toBe(true);

    expect(t.server.calls).toHaveLength(1);
    expect(t.server.calls[0]).toMatchObject({ method: 'GET', path: '/v1/following', authorization: 'Bearer access-1' });
    expect(t.state()).toMatchObject({ status: 'ready', followersCount: 3, offline: false, refreshFailed: false, error: null, lastFetchedAt: t.clock.now });
    expect(t.state().following.map((r) => r.displayName)).toEqual(['New', 'Old', 'None']);
    expect(t.state().requests.map((r) => r.id)).toEqual([uid(7)]);

    await flush();
    const saved = JSON.parse(t.cache.map.get(uid(1))!);
    expect(saved).toMatchObject({ v: 1, fetchedAt: t.clock.now, followersCount: 3 });
    expect(saved.following).toHaveLength(3);
  });

  it('is one request at a time, and fresh data is not fetched again within 5 minutes', async () => {
    const t = await harness({ handler: listHandler() });
    await t.state().enter(uid(1));
    await Promise.all([t.state().refresh(), t.state().refresh(), t.state().refresh({ force: true })]);
    expect(t.server.count('/v1/following')).toBe(1);

    t.clock.now += STALE_MS - 1;
    expect(await t.state().refresh()).toBe(true);
    expect(t.server.count('/v1/following')).toBe(1);

    t.clock.now += 2;
    await t.state().refresh();
    expect(t.server.count('/v1/following')).toBe(2);

    await t.state().refresh({ force: true });
    expect(t.server.count('/v1/following')).toBe(3);
  });

  it('shows the cached list at once on entering, and with a fresh copy makes no request', async () => {
    const cache = memoryCacheStorage();
    const t = await harness({ handler: listHandler(), cache });
    cache.map.set(uid(1), stored(uid(1), t.clock.now - 60_000));
    await t.state().enter(uid(1));
    expect(t.state()).toMatchObject({ hydrated: true, status: 'ready', lastFetchedAt: t.clock.now - 60_000, followersCount: 1 });
    expect(t.state().following.map((r) => r.id)).toEqual([uid(5)]);
    await t.state().refresh();
    expect(t.server.calls).toHaveLength(0);
  });

  it('refreshes in the background when the cached copy is older than 5 minutes, keeping it on screen meanwhile', async () => {
    const cache = memoryCacheStorage();
    const t = await harness({ handler: listHandler(() => following([friendRow(1)])), cache });
    cache.map.set(uid(1), stored(uid(1), t.clock.now - STALE_MS - 1));
    await t.state().enter(uid(1));
    const pending = t.state().refresh();
    expect(t.state().following.map((r) => r.id)).toEqual([uid(5)]);
    expect(t.state().status).toBe('ready');
    await pending;
    expect(t.state().following.map((r) => r.id)).toEqual([uid(1)]);
  });

  it('keeps one offline copy per signed-in user id: another account never sees it', async () => {
    const cache = memoryCacheStorage();
    const t = await harness({ handler: listHandler(), cache });
    cache.map.set(uid(1), stored(uid(1), t.clock.now, [friendRow(5)]));
    cache.map.set(uid(2), stored(uid(2), t.clock.now, [friendRow(6)]));

    await t.state().enter(uid(1));
    expect(t.state().following.map((r) => r.id)).toEqual([uid(5)]);
    await t.state().enter(uid(2));
    expect(t.state().following.map((r) => r.id)).toEqual([uid(6)]);
    expect(t.state().userId).toBe(uid(2));

    await t.state().enter(uid(3)); // no copy for this one
    expect(t.state()).toMatchObject({ following: [], status: 'idle', lastFetchedAt: null, hydrated: true });
  });

  it('ignores a damaged copy', async () => {
    const cache = memoryCacheStorage({ [uid(1)]: '{not json' });
    const t = await harness({ handler: listHandler(), cache });
    await t.state().enter(uid(1));
    expect(t.state()).toMatchObject({ hydrated: true, status: 'idle', following: [] });
  });
});

describe('failures', () => {
  it('offline with a copy: the list stays, the state says offline, not an error', async () => {
    const cache = memoryCacheStorage();
    let down = true;
    const t = await harness({ handler: (req) => (down ? 'network-error' : listHandler()(req)), cache });
    cache.map.set(uid(1), stored(uid(1), t.clock.now - 10 * 60_000));
    await t.state().enter(uid(1));

    expect(await t.state().refresh()).toBe(false);
    expect(t.state()).toMatchObject({ status: 'ready', offline: true, refreshFailed: false, error: null, refreshing: false });
    expect(t.state().following).toHaveLength(1);

    // Back online: a forced refresh recovers and clears both flags.
    down = false;
    expect(await t.state().refresh({ force: true })).toBe(true);
    expect(t.state()).toMatchObject({ offline: false, refreshFailed: false });
  });

  it('a server error with a copy is a quiet "could not refresh", not offline', async () => {
    const cache = memoryCacheStorage();
    const t = await harness({ handler: () => ({ status: 500 }), cache });
    cache.map.set(uid(1), stored(uid(1), t.clock.now - 10 * 60_000));
    await t.state().enter(uid(1));
    await t.state().refresh();
    expect(t.state()).toMatchObject({ status: 'ready', offline: false, refreshFailed: true });
    expect(t.state().following).toHaveLength(1);
  });

  it('with no copy it is an error state that names the reason', async () => {
    const offline = await harness({ handler: () => 'network-error' });
    await offline.state().enter(uid(1));
    await offline.state().refresh();
    expect(offline.state()).toMatchObject({ status: 'error', error: 'offline', offline: true, lastFetchedAt: null });

    const broken = await harness({ handler: () => ({ status: 503 }) });
    await broken.state().enter(uid(1));
    await broken.state().refresh();
    expect(broken.state()).toMatchObject({ status: 'error', error: 'server' });
  });

  it('does not retry on its own for a minute after a failure, then 2, 4 minutes; a forced refresh always goes', async () => {
    const t = await harness({ handler: () => 'network-error' });
    await t.state().enter(uid(1));
    await t.state().refresh();
    expect(t.server.calls).toHaveLength(1);

    t.clock.now += 59_000;
    expect(await t.state().refresh()).toBe(false);
    expect(t.server.calls).toHaveLength(1);

    t.clock.now += 2_000; // 61 s
    await t.state().refresh();
    expect(t.server.calls).toHaveLength(2);

    t.clock.now += 61_000; // the second failure waits 2 minutes
    await t.state().refresh();
    expect(t.server.calls).toHaveLength(2);
    t.clock.now += 60_000;
    await t.state().refresh();
    expect(t.server.calls).toHaveLength(3);

    await t.state().refresh({ force: true });
    expect(t.server.calls).toHaveLength(4);
  });

  it('a malformed answer is a server failure, never half-applied', async () => {
    const t = await harness({ handler: () => ({ status: 200, json: { following: [{ id: 'x' }], requests: [], followersCount: 0 } }) });
    await t.state().enter(uid(1));
    await t.state().refresh();
    expect(t.state()).toMatchObject({ status: 'error', error: 'server', following: [] });
  });
});

describe('leaving', () => {
  it('drops everything in memory, and the offline copy only when asked (sign-out)', async () => {
    const t = await harness({ handler: listHandler() });
    await t.state().enter(uid(1));
    await t.state().refresh();
    await flush();
    expect(t.cache.map.has(uid(1))).toBe(true);

    await t.state().leave();
    expect(t.state()).toMatchObject({ userId: null, following: [], requests: [], followersCount: 0, lastFetchedAt: null, status: 'idle', summaries: {} });
    expect(t.cache.map.has(uid(1))).toBe(true);

    await t.state().enter(uid(1));
    expect(t.state().following).toHaveLength(2); // read back from the copy

    await t.state().leave({ clearCache: true });
    expect(t.cache.removed).toEqual([uid(1)]);
    expect(t.cache.map.has(uid(1))).toBe(false);
    await t.state().enter(uid(1));
    expect(t.state()).toMatchObject({ following: [], lastFetchedAt: null });
  });

  it('a late answer after leaving does not bring the data back or rewrite the removed copy', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const t = await harness({
      handler: async () => {
        await gate;
        return { status: 200, json: following() };
      },
    });
    await t.state().enter(uid(1));
    const pending = t.state().refresh();
    await flush();
    await t.state().leave({ clearCache: true });
    release();
    expect(await pending).toBe(false);
    await flush();
    expect(t.state()).toMatchObject({ userId: null, following: [], status: 'idle' });
    expect(t.cache.map.has(uid(1))).toBe(false);
  });

  it('a refresh that was in flight for one user does not fill the next user', async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const t = await harness({
      handler: async () => {
        await gate;
        return { status: 200, json: following([friendRow(9)]) };
      },
    });
    await t.state().enter(uid(1));
    const pending = t.state().refresh();
    await flush();
    await t.state().enter(uid(2));
    release();
    await pending;
    expect(t.state()).toMatchObject({ userId: uid(2), following: [] });
    expect(t.cache.map.has(uid(1))).toBe(false);
  });
});

describe('requests and followers', () => {
  const loaded = async (extra: Handler) => {
    const t = await harness({
      handler: (req) => (req.path === '/v1/following' ? { status: 200, json: following([friendRow(1)], [requestRow(7), requestRow(8)], 2) } : extra(req)),
    });
    await t.state().enter(uid(1));
    await t.state().refresh();
    return t;
  };

  it('approving shows the change at once, calls the server and refreshes', async () => {
    let answer!: (r: FakeReply) => void;
    const t = await loaded((req) => (req.path === `/v1/followers/${uid(7)}/approve` ? new Promise<FakeReply>((r) => (answer = r)) : { status: 404 }));
    const pending = t.state().approve(uid(7));
    expect(t.state().requests.map((r) => r.id)).toEqual([uid(8)]);
    expect(t.state().followersCount).toBe(3);
    await flush();
    answer({ status: 204 });
    expect(await pending).toEqual({ ok: true, value: undefined });
    expect(t.server.calls.filter((c) => c.method === 'POST').map((c) => c.path)).toEqual([`/v1/followers/${uid(7)}/approve`]);
    await flush();
    expect(t.server.count('/v1/following')).toBe(2); // refreshed after
  });

  it('puts a request back, and undoes the count, when approving fails', async () => {
    const t = await loaded(() => ({ status: 500 }));
    const res = await t.state().approve(uid(7));
    expect(res).toEqual({ ok: false, reason: 'server' });
    expect(t.state().requests.map((r) => r.id)).toEqual([uid(7), uid(8)]);
    expect(t.state().followersCount).toBe(2);
  });

  it('does not put back a request the server no longer knows', async () => {
    const t = await loaded(() => ({ status: 404, json: { error: { code: 'not_found', message: 'x' } } }));
    const res = await t.state().approve(uid(7));
    expect(res).toEqual({ ok: false, reason: 'not_found' });
    expect(t.state().requests.map((r) => r.id)).toEqual([uid(8)]);
    expect(t.state().followersCount).toBe(2);
  });

  it('declining removes the row, with no change to the count, and undoes it on failure', async () => {
    const ok = await loaded(() => ({ status: 204 }));
    expect(await ok.state().decline(uid(7))).toMatchObject({ ok: true });
    expect(ok.state().requests.map((r) => r.id)).toEqual([uid(8)]);
    expect(ok.state().followersCount).toBe(2);
    expect(ok.server.calls.filter((c) => c.method === 'DELETE').map((c) => c.path)).toEqual([`/v1/followers/${uid(7)}`]);

    const bad = await loaded(() => 'network-error');
    expect(await bad.state().decline(uid(8))).toEqual({ ok: false, reason: 'offline' });
    expect(bad.state().requests.map((r) => r.id)).toEqual([uid(7), uid(8)]);
  });

  it('removing a follower lowers the count and drops them from the loaded list', async () => {
    const t = await loaded((req) => (req.path === '/v1/followers' ? { status: 200, json: { followers: [{ id: uid(20), displayName: 'F', handle: 'f', avatarUrl: null }] } } : { status: 204 }));
    expect((await t.state().loadFollowers()).ok).toBe(true);
    expect(t.state().followers).toHaveLength(1);
    expect(await t.state().removeFollower(uid(20))).toMatchObject({ ok: true });
    expect(t.state().followers).toEqual([]);
    expect(t.state().followersCount).toBe(1);
  });

  it('blocking removes the person everywhere and lists them as blocked', async () => {
    const t = await loaded((req) => (req.path === '/v1/blocks' ? { status: 200, json: { blocked: [] } } : { status: 204 }));
    await t.state().loadBlocked();
    expect(await t.state().block(uid(1), { displayName: 'Friend 1', handle: 'friend1' })).toMatchObject({ ok: true });
    expect(t.state().following).toEqual([]);
    expect(t.state().blocked).toEqual([{ id: uid(1), displayName: 'Friend 1', handle: 'friend1', avatarUrl: null }]);
    expect(await t.state().unblock(uid(1))).toMatchObject({ ok: true });
    expect(t.state().blocked).toEqual([]);
  });
});

describe('summaries', () => {
  it('caches a profile and serves it without a request for 5 minutes', async () => {
    const t = await harness({ handler: (req) => (req.path === `/v1/users/${uid(2)}/summary` ? { status: 200, json: fullSummary(2) } : { status: 404 }) });
    await t.state().enter(uid(1));
    const first = await t.state().loadSummary(uid(2));
    expect(first).toMatchObject({ ok: true, stale: null, data: { id: uid(2), locked: false, totalXp: 1234 } });
    await t.state().loadSummary(uid(2));
    expect(t.server.calls).toHaveLength(1);
    t.clock.now += STALE_MS + 1;
    await t.state().loadSummary(uid(2));
    expect(t.server.calls).toHaveLength(2);
    await flush();
    expect(Object.keys(JSON.parse(t.cache.map.get(uid(1))!).summaries)).toEqual([uid(2)]);
  });

  it('offline: a viewed profile is served from the copy, with the reason; one never viewed is an error', async () => {
    let down = false;
    const t = await harness({ handler: (req) => (down ? 'network-error' : { status: 200, json: fullSummary(2) }) });
    await t.state().enter(uid(1));
    await t.state().loadSummary(uid(2));
    down = true;
    const again = await t.state().loadSummary(uid(2), { force: true });
    expect(again).toMatchObject({ ok: true, stale: 'offline', data: { id: uid(2) } });
    expect(await t.state().loadSummary(uid(3))).toEqual({ ok: false, reason: 'offline' });
  });

  it('a 404 (gone, or blocked either way) forgets the copy', async () => {
    let gone = false;
    const t = await harness({ handler: () => (gone ? { status: 404, json: { error: { code: 'not_found', message: 'x' } } } : { status: 200, json: fullSummary(2) }) });
    await t.state().enter(uid(1));
    await t.state().loadSummary(uid(2));
    gone = true;
    expect(await t.state().loadSummary(uid(2), { force: true })).toEqual({ ok: false, reason: 'not_found' });
    expect(t.state().summaries).toEqual({});
  });

  it('survives a restart: the cached profile is there before any request', async () => {
    const cache = memoryCacheStorage();
    const first = await harness({ handler: () => ({ status: 200, json: fullSummary(2) }), cache });
    await first.state().enter(uid(1));
    await first.state().loadSummary(uid(2));
    await flush();

    const second = await harness({ handler: () => 'network-error', cache });
    await second.state().enter(uid(1));
    expect(second.state().summaries[uid(2)]?.data).toMatchObject({ id: uid(2), totalXp: 1234 });
  });
});

describe('following', () => {
  const NO_HANDLE = { status: 409, json: { error: { code: 'handle_required', message: 'x' } } };

  it('follows, patches the cached profile and refreshes the list', async () => {
    const t = await harness({
      handler: (req) => {
        if (req.path === `/v1/follows/${uid(2)}`) return { status: 200, json: { relation: 'requested' } };
        if (req.path === `/v1/users/${uid(2)}/summary`) return { status: 200, json: lockedSummaryOf(2, { private: true }) };
        return { status: 200, json: following() };
      },
    });
    await t.state().enter(uid(1));
    await t.state().loadSummary(uid(2));
    expect(await t.state().follow(uid(2))).toEqual({ ok: true, value: 'requested' });
    expect(t.state().summaries[uid(2)]?.data).toMatchObject({ relation: 'requested', locked: true });
    await flush();
    expect(t.server.count('/v1/following')).toBe(1);
  });

  it('after following, the cached stats are due for a reload', async () => {
    const t = await harness({
      handler: (req) => (req.path === `/v1/follows/${uid(2)}` ? { status: 200, json: { relation: 'following' } } : req.path === `/v1/users/${uid(2)}/summary` ? { status: 200, json: lockedSummaryOf(2) } : { status: 200, json: following() }),
    });
    await t.state().enter(uid(1));
    await t.state().loadSummary(uid(2));
    await t.state().follow(uid(2));
    expect(t.state().summaries[uid(2)]?.data.relation).toBe('following');
    await t.state().loadSummary(uid(2)); // stale now: asks the server again
    expect(t.server.count(`/v1/users/${uid(2)}/summary`)).toBe(2);
  });

  it('opens the handle sheet when the server answers handle_required, then follows with the new handle', async () => {
    const calls: string[] = [];
    let hasHandle = false;
    const t = await harness({
      handler: (req) => {
        calls.push(`${req.method} ${req.path}`);
        if (req.method === 'POST' && req.path === `/v1/follows/${uid(2)}`) return hasHandle ? { status: 200, json: { relation: 'following' } } : NO_HANDLE;
        if (req.method === 'PATCH' && req.path === '/v1/me') {
          hasHandle = true;
          return { status: 200, json: meResponse({ handle: req.body.handle }) };
        }
        return { status: 200, json: following() };
      },
    });
    await t.state().enter(uid(1));
    const askHandle = vi.fn(async () => (await t.state().saveHandle('Dana_K')).ok);

    const res = await t.state().followFlow(uid(2), askHandle);
    expect(res).toEqual({ ok: true, value: 'following' });
    expect(askHandle).toHaveBeenCalledTimes(1);
    expect(calls.filter((c) => c.startsWith('POST /v1/follows') || c.startsWith('PATCH'))).toEqual([`POST /v1/follows/${uid(2)}`, 'PATCH /v1/me', `POST /v1/follows/${uid(2)}`]);
    expect(t.server.calls.find((c) => c.method === 'PATCH')?.body).toEqual({ handle: 'dana_k' }); // normalised by validateHandle
    expect(t.state().me?.handle).toBe('dana_k');
  });

  it('asks for a handle before any request when the account is known to have none', async () => {
    const t = await harness({
      handler: (req) => (req.path === '/v1/me' ? { status: 200, json: meResponse({ handle: null }) } : req.method === 'POST' ? { status: 200, json: { relation: 'following' } } : { status: 200, json: following() }),
    });
    await t.state().enter(uid(1));
    await t.state().loadMe();
    expect(t.state().me).toEqual({ handle: null, visibility: 'followers', searchable: true });

    const declined = await t.state().followFlow(uid(2), async () => false);
    expect(declined).toEqual({ ok: false, reason: 'cancelled' });
    expect(t.server.calls.some((c) => c.method === 'POST')).toBe(false);
  });

  it('gives up cleanly when the handle sheet is dismissed after handle_required', async () => {
    const t = await harness({ handler: () => NO_HANDLE });
    await t.state().enter(uid(1));
    const res = await t.state().followFlow(uid(2), async () => false);
    expect(res).toEqual({ ok: false, reason: 'cancelled' });
    expect(t.server.calls).toHaveLength(1);
  });

  it('accepting an invite goes through the same handle flow', async () => {
    let hasHandle = false;
    const t = await harness({
      handler: (req) => {
        if (req.path === '/v1/invites/ABCDEFGHJK/accept') return hasHandle ? { status: 200, json: { userId: uid(2), relation: 'following' } } : NO_HANDLE;
        if (req.path === '/v1/me') {
          hasHandle = true;
          return { status: 200, json: meResponse({ handle: 'dana_k' }) };
        }
        return { status: 200, json: following() };
      },
    });
    await t.state().enter(uid(1));
    const res = await t.state().acceptInviteFlow('ABCDEFGHJK', async () => (await t.state().saveHandle('dana_k')).ok);
    expect(res).toEqual({ ok: true, value: { userId: uid(2), relation: 'following' } });
  });

  it('maps the answers a follow can get', async () => {
    const cases: [number, string, string][] = [
      [409, 'following_limit', 'following_limit'],
      [404, 'not_found', 'not_found'],
      [400, 'self_follow', 'self'],
      [429, 'rate_limited', 'rate'],
      [500, 'boom', 'server'],
    ];
    for (const [status, code, reason] of cases) {
      const t = await harness({ handler: () => ({ status, json: { error: { code, message: 'x' } } }) });
      await t.state().enter(uid(1));
      expect(await t.state().follow(uid(2))).toEqual({ ok: false, reason });
    }
  });
});

describe('handle and privacy', () => {
  it('saves a handle (normalised), and tells the account store', async () => {
    const onMe = vi.fn();
    const t = await harness({
      onMe,
      handler: (req) => (req.method === 'PATCH' ? { status: 200, json: meResponse({ handle: req.body.handle }) } : { status: 404 }),
    });
    await t.state().enter(uid(1));
    expect(await t.state().saveHandle('  Dana_K ')).toEqual({ ok: true, value: 'dana_k' });
    expect(onMe).toHaveBeenCalledWith(expect.objectContaining({ handle: 'dana_k' }));
  });

  it('refuses a bad handle without a request and reports the server\'s taken / invalid answers', async () => {
    const t = await harness({ handler: () => ({ status: 409, json: { error: { code: 'handle_taken', message: 'x' } } }) });
    await t.state().enter(uid(1));
    expect(await t.state().saveHandle('ab')).toEqual({ ok: false, reason: 'handle_invalid' });
    expect(await t.state().saveHandle('דנהdana')).toEqual({ ok: false, reason: 'handle_invalid' });
    expect(t.server.calls).toHaveLength(0);
    expect(await t.state().saveHandle('dana_k')).toEqual({ ok: false, reason: 'handle_taken' });

    const bad = await harness({ handler: () => ({ status: 400, json: { error: { code: 'handle_invalid', message: 'x' } } }) });
    await bad.state().enter(uid(1));
    expect(await bad.state().saveHandle('admin_x')).toEqual({ ok: false, reason: 'handle_invalid' });
  });

  it('a switch shows at once and goes back when the server refuses', async () => {
    let fail = false;
    const t = await harness({
      handler: (req) => (req.method === 'GET' ? { status: 200, json: meResponse() } : fail ? { status: 500 } : { status: 200, json: meResponse({ visibility: req.body.visibility ?? 'followers', searchable: req.body.searchable ?? true }) }),
    });
    await t.state().enter(uid(1));
    await t.state().loadMe();

    expect(await t.state().setPrivate(true)).toMatchObject({ ok: true });
    expect(t.state().me?.visibility).toBe('private');
    expect(t.server.calls.at(-1)).toMatchObject({ method: 'PATCH', path: '/v1/me', body: { visibility: 'private' } });

    fail = true;
    expect(await t.state().setSearchable(false)).toEqual({ ok: false, reason: 'server' });
    expect(t.state().me?.searchable).toBe(true);
    expect(await t.state().setPrivate(false)).toEqual({ ok: false, reason: 'server' });
    expect(t.state().me?.visibility).toBe('private');
  });
});

describe('invites and search', () => {
  it('creates the invite once and keeps it for offline sharing', async () => {
    const t = await harness({ handler: () => ({ status: 200, json: { code: 'ABCDEFGHJK', url: 'https://x.example/i/ABCDEFGHJK' } }) });
    await t.state().enter(uid(1));
    expect(await t.state().createInvite()).toEqual({ ok: true, value: { code: 'ABCDEFGHJK', url: 'https://x.example/i/ABCDEFGHJK' } });
    expect(await t.state().createInvite()).toMatchObject({ ok: true });
    expect(t.server.calls).toHaveLength(1);

    await flush();
    const offline = await harness({ handler: () => 'network-error', cache: t.cache });
    await offline.state().enter(uid(1));
    expect(await offline.state().createInvite()).toMatchObject({ ok: true, value: { code: 'ABCDEFGHJK' } });
    expect(offline.server.calls).toHaveLength(0);
  });

  describe('a new invite link (F10)', () => {
    /** A server that mints a different code after every DELETE, like the Worker. */
    function mint(opts: { failCreateAfterDrop?: boolean; failDrop?: boolean } = {}) {
      let n = 0;
      let dropped = false;
      return (req: FakeRequest): FakeReply => {
        if (req.method === 'DELETE' && req.path === '/v1/invites') {
          if (opts.failDrop) return { status: 500, json: { error: { code: 'internal_error', message: 'x' } } };
          dropped = true;
          return { status: 204 };
        }
        if (req.method === 'POST' && req.path === '/v1/invites') {
          if (dropped && opts.failCreateAfterDrop) return 'network-error';
          if (dropped) n += 1;
          dropped = false;
          const code = `ABCDEFGHJK`.slice(0, 9) + 'ABCDEFGHJK'[n]!;
          return { status: 200, json: { code, url: `https://x.example/i/${code}` } };
        }
        return { status: 404, json: { error: { code: 'not_found', message: 'x' } } };
      };
    }

    it('drops the old code, then mints and saves another, and sharing offline uses the new one', async () => {
      const t = await harness({ handler: mint() });
      await t.state().enter(uid(1));
      const first = await t.state().createInvite();
      expect(first).toMatchObject({ ok: true, value: { code: 'ABCDEFGHJA' } });

      const res = await t.state().rotateInvite();

      expect(res).toEqual({ ok: true, value: { code: 'ABCDEFGHJB', url: 'https://x.example/i/ABCDEFGHJB' } });
      expect(t.state().invite).toEqual({ code: 'ABCDEFGHJB', url: 'https://x.example/i/ABCDEFGHJB' });
      expect(t.server.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /v1/invites', 'DELETE /v1/invites', 'POST /v1/invites']);
      expect(t.server.calls[1]).toMatchObject({ authorization: 'Bearer access-1' });
      // The offline copy holds the new link, not the old one.
      await flush();
      const offline = await harness({ handler: () => 'network-error', cache: t.cache });
      await offline.state().enter(uid(1));
      expect(await offline.state().createInvite()).toMatchObject({ ok: true, value: { code: 'ABCDEFGHJB' } });
    });

    it('forgets the old link as soon as the server dropped it, so a failure of the new one never leaves a dead link to share', async () => {
      const t = await harness({ handler: mint({ failCreateAfterDrop: true }) });
      await t.state().enter(uid(1));
      await t.state().createInvite();

      const res = await t.state().rotateInvite();

      expect(res).toEqual({ ok: false, reason: 'offline' });
      expect(t.state().invite).toBeNull();
      await flush();
      const later = await harness({ handler: mint(), cache: t.cache });
      await later.state().enter(uid(1));
      expect(later.state().invite).toBeNull(); // the saved copy is gone too: the next share creates a link
    });

    it('keeps the old link when the server could not drop it', async () => {
      const t = await harness({ handler: mint({ failDrop: true }) });
      await t.state().enter(uid(1));
      await t.state().createInvite();

      expect(await t.state().rotateInvite()).toEqual({ ok: false, reason: 'server' });

      expect(t.state().invite).toMatchObject({ code: 'ABCDEFGHJA' });
      expect(t.server.calls.map((c) => c.method)).toEqual(['POST', 'DELETE']); // no second POST
    });

    it('is dropped when the account changes meanwhile (an answer for another user is never applied)', async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const handler = mint();
      const t = await harness({ handler: async (req) => (req.method === 'DELETE' ? (await gate, handler(req)) : handler(req)) });
      await t.state().enter(uid(1));
      await t.state().createInvite();
      const pending = t.state().rotateInvite();
      await t.state().leave();
      release();
      expect(await pending).toMatchObject({ ok: false });
      expect(t.state().invite).toBeNull();
    });
  });

  it('searches by handle with the text encoded', async () => {
    const t = await harness({ handler: () => ({ status: 200, json: { users: [{ id: uid(2), displayName: 'D', handle: 'dana_k', relation: 'none', private: false }] } }) });
    await t.state().enter(uid(1));
    const res = await t.state().search('dana k&x');
    expect(res).toMatchObject({ ok: true, value: [{ handle: 'dana_k' }] });
    expect(t.server.calls[0]!.path).toBe('/v1/users/search?handle=dana%20k%26x');
  });

  it('looks an invite up and reports an unknown code as not found', async () => {
    const t = await harness({
      handler: (req) => (req.path === '/v1/invites/ABCDEFGHJK' ? { status: 200, json: { inviter: { id: uid(2), displayName: 'Dana', handle: null }, relation: 'none' } } : { status: 404, json: { error: { code: 'not_found', message: 'x' } } }),
    });
    await t.state().enter(uid(1));
    expect(await t.state().lookupInvite('ABCDEFGHJK')).toMatchObject({ ok: true, value: { inviter: { displayName: 'Dana' }, relation: 'none' } });
    expect(await t.state().lookupInvite('ZZZZZZZZZZ')).toEqual({ ok: false, reason: 'not_found' });
  });
});

describe('nudges (ADR 0010)', () => {
  const nudge = (n: number, from: number, over: Record<string, unknown> = {}) => ({
    id: `nudge-${n}`,
    from: { id: uid(from), displayName: `Friend ${from}`, handle: null, avatarUrl: null },
    template: 'wake_up',
    text: null,
    createdAt: '2026-10-14T08:00:00.000Z',
    ...over,
  });
  const json = (body: unknown) => ({ status: 200, json: body });
  const error = (status: number, code: string) => ({ status, json: { error: { code, message: 'x' } } });

  /** A server that answers the nudge endpoints (and the friends list), with the given overrides. */
  function server(over: { list?: () => unknown; send?: Handler; seen?: Handler } = {}): Handler {
    return (req) => {
      if (req.method === 'GET' && req.path === '/v1/nudges') return json({ nudges: over.list ? over.list() : [nudge(1, 2), nudge(2, 3)] });
      if (req.method === 'POST' && req.path === '/v1/nudges') return over.send ? over.send(req) : { status: 201, json: { id: 'n1' } };
      if (req.method === 'POST' && req.path === '/v1/nudges/seen') return over.seen ? over.seen(req) : { status: 204 };
      if (req.path === '/v1/following') return json(following());
      return error(404, 'not_found');
    };
  }

  describe('fetching', () => {
    it('keeps the unseen ones newest first in memory only (the offline copy has none)', async () => {
      const t = await harness({ handler: server() });
      await t.state().enter(uid(1));
      await t.state().fetchNudges();
      expect(t.state().incoming.map((n) => n.id)).toEqual(['nudge-1', 'nudge-2']);
      expect(t.server.calls[0]).toMatchObject({ method: 'GET', path: '/v1/nudges', authorization: 'Bearer access-1' });
      await flush();
      expect(t.cache.map.get(uid(1)) ?? '').not.toContain('nudge-1');
    });

    it('is throttled by the gap it is given, counted from the last fetch, and one request at a time', async () => {
      const t = await harness({ handler: server() });
      await t.state().enter(uid(1));
      const gap = 10 * 60_000;
      await Promise.all([t.state().fetchNudges({ minGapMs: gap }), t.state().fetchNudges({ minGapMs: gap }), t.state().fetchNudges()]);
      expect(t.server.count('/v1/nudges')).toBe(1);

      t.clock.now += gap - 1;
      await t.state().fetchNudges({ minGapMs: gap });
      expect(t.server.count('/v1/nudges')).toBe(1);

      t.clock.now += 2;
      await t.state().fetchNudges({ minGapMs: gap });
      expect(t.server.count('/v1/nudges')).toBe(2);

      await t.state().fetchNudges(); // a fetch with no gap (after a sync) always goes
      expect(t.server.count('/v1/nudges')).toBe(3);
    });

    it('does nothing before the store is entered, and is quiet when the network is down', async () => {
      const t = await harness({ handler: server() });
      await t.state().fetchNudges();
      expect(t.server.calls).toHaveLength(0);

      const down = await harness({ handler: () => 'network-error' });
      await down.state().enter(uid(1));
      await expect(down.state().fetchNudges()).resolves.toBeUndefined();
      expect(down.state().incoming).toEqual([]);
    });

    it('forgets everything when the account leaves, and drops an answer that arrives after it', async () => {
      let release!: () => void;
      const gate = new Promise<void>((r) => (release = r));
      const t = await harness({ handler: async (req) => (req.path === '/v1/nudges' ? (await gate, json({ nudges: [nudge(1, 2)] })) : error(404, 'not_found')) });
      await t.state().enter(uid(1));
      const pending = t.state().fetchNudges();
      await t.state().leave();
      release();
      await pending;
      expect(t.state().incoming).toEqual([]);
    });
  });

  describe('dismissing', () => {
    it('clears the card at once and tells the server which ones', async () => {
      const t = await harness({ handler: server() });
      await t.state().enter(uid(1));
      await t.state().fetchNudges();
      const done = t.state().dismissNudges();
      expect(t.state().incoming).toEqual([]);
      await done;
      expect(t.server.calls.at(-1)).toMatchObject({ method: 'POST', path: '/v1/nudges/seen', body: { ids: ['nudge-1', 'nudge-2'] } });
      await t.state().dismissNudges(); // nothing left: no request
      expect(t.server.count('/v1/nudges/seen')).toBe(1);
    });

    it('sends at the next fetch what the server did not hear about, and hides it from the list meanwhile', async () => {
      let down = true;
      const t = await harness({ handler: server({ seen: () => (down ? { status: 503, json: { error: { code: 'unavailable', message: 'x' } } } : { status: 204 }) }) });
      await t.state().enter(uid(1));
      await t.state().fetchNudges();
      await t.state().dismissNudges();
      expect(t.server.count('/v1/nudges/seen')).toBe(1);

      await t.state().fetchNudges(); // still down: the server lists them again, the app keeps them hidden
      expect(t.state().incoming).toEqual([]);

      down = false;
      await t.state().fetchNudges();
      const seen = t.server.calls.filter((c) => c.path === '/v1/nudges/seen');
      expect(seen.at(-1)!.body).toEqual({ ids: ['nudge-1', 'nudge-2'] });
      expect(t.state().incoming).toHaveLength(2); // the fake server keeps listing them; a real one has marked them seen
    });
  });

  describe('sending', () => {
    it("posts the template and the learner's day, marks the friend nudged today and keeps the mark in the offline copy", async () => {
      const t = await harness({ handler: server() });
      await t.state().enter(uid(1));
      expect(await t.state().nudge(uid(2), 'coffee')).toEqual({ ok: true, value: undefined });
      expect(t.server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/nudges', body: { userId: uid(2), template: 'coffee', today: '2026-10-14' } });
      expect(t.state().nudgedToday).toEqual({ [uid(2)]: '2026-10-14' });

      await flush();
      expect(JSON.parse(t.cache.map.get(uid(1))!).nudgedToday).toEqual({ [uid(2)]: '2026-10-14' });

      // After a restart the button still reads "sent".
      const again = await harness({ handler: server(), cache: t.cache });
      await again.state().enter(uid(1));
      expect(again.state().nudgedToday).toEqual({ [uid(2)]: '2026-10-14' });
    });

    it('sends the text of a custom nudge', async () => {
      const t = await harness({ handler: server() });
      await t.state().enter(uid(1));
      await t.state().nudge(uid(2), 'custom', 'יאללה לשיעור');
      expect(t.server.calls[0]!.body).toEqual({ userId: uid(2), template: 'custom', text: 'יאללה לשיעור', today: '2026-10-14' });
    });

    it('drops the marks of earlier days when a new one is stored', async () => {
      const old = serializeCache({ fetchedAt: null, following: [], requests: [], followersCount: 0, summaries: {}, invite: null, handlePromptSeen: false, nudgedToday: { [uid(5)]: '2026-10-13' } });
      const t = await harness({ handler: server(), cache: memoryCacheStorage({ [uid(1)]: old }) });
      await t.state().enter(uid(1));
      expect(t.state().nudgedToday).toEqual({ [uid(5)]: '2026-10-13' });
      await t.state().nudge(uid(2), 'streak');
      expect(t.state().nudgedToday).toEqual({ [uid(2)]: '2026-10-14' });
    });

    it('says already_nudged and marks the friend (another device sent it)', async () => {
      const t = await harness({ handler: server({ send: () => error(409, 'already_nudged') }) });
      await t.state().enter(uid(1));
      expect(await t.state().nudge(uid(2), 'streak')).toEqual({ ok: false, reason: 'already_nudged' });
      expect(t.state().nudgedToday).toEqual({ [uid(2)]: '2026-10-14' });
    });

    it('says already_active and refreshes the list, so the button goes', async () => {
      const t = await harness({ handler: server({ send: () => error(409, 'already_active') }) });
      await t.state().enter(uid(1));
      expect(await t.state().nudge(uid(2), 'streak')).toEqual({ ok: false, reason: 'already_active' });
      await flush();
      expect(t.server.count('/v1/following')).toBe(1);
      expect(t.state().nudgedToday).toEqual({});
    });

    it('says nudge_limit without marking anyone, and offline without a mark', async () => {
      const limit = await harness({ handler: server({ send: () => error(429, 'nudge_limit') }) });
      await limit.state().enter(uid(1));
      expect(await limit.state().nudge(uid(2), 'streak')).toEqual({ ok: false, reason: 'nudge_limit' });
      expect(limit.state().nudgedToday).toEqual({});

      const off = await harness({ handler: server({ send: () => 'network-error' as never }) });
      await off.state().enter(uid(1));
      expect(await off.state().nudge(uid(2), 'streak')).toEqual({ ok: false, reason: 'offline' });
      expect(off.state().nudgedToday).toEqual({});
    });

    it('a not-mutual or unknown friend (404) refreshes the list', async () => {
      const t = await harness({ handler: server({ send: () => error(404, 'not_found') }) });
      await t.state().enter(uid(1));
      expect(await t.state().nudge(uid(2), 'streak')).toEqual({ ok: false, reason: 'not_found' });
      await flush();
      expect(t.server.count('/v1/following')).toBe(1);
    });
  });
});
