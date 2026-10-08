import { describe, expect, it } from 'vitest';

import { createFriendsApi } from './api';
import { failureOf } from './errors';
import { friendRow, fullSummary, harness, lockedSummaryOf, meResponse, uid } from './testing/harness';

/** Every wrapper: the method, the path, the body, and that the answer is parsed with the protocol's schema. */
async function api(reply: unknown, status = 200) {
  const t = await harness({ handler: () => ({ status, json: reply }) });
  return { friends: createFriendsApi(t.client.request), calls: t.server.calls };
}

describe('friends api', () => {
  it('GET /v1/following parses the list, the requests and the count', async () => {
    const { friends, calls } = await api({ following: [friendRow(1)], requests: [{ id: uid(7), displayName: 'A', handle: null }], followersCount: 4 });
    const res = await friends.following();
    expect(res.followersCount).toBe(4);
    expect(res.following[0]!.id).toBe(uid(1));
    expect(calls[0]).toMatchObject({ method: 'GET', path: '/v1/following', authorization: 'Bearer access-1' });
  });

  it('refuses rows that are not the wire format (an XP field is simply not part of the type)', async () => {
    const { friends } = await api({ following: [{ ...friendRow(1), weekDaysMask: 300 }], requests: [], followersCount: 0 });
    await expect(friends.following()).rejects.toMatchObject({ kind: 'bad-response' });
  });

  it('follows, unfollows, approves and removes with the other person only in the path', async () => {
    const t = await harness({ handler: (req) => (req.method === 'POST' && req.path.startsWith('/v1/follows/') ? { status: 200, json: { relation: 'following' } } : { status: 204 }) });
    const friends = createFriendsApi(t.client.request);
    expect(await friends.follow(uid(2))).toEqual({ relation: 'following' });
    await friends.unfollow(uid(2));
    await friends.approve(uid(3));
    await friends.removeFollower(uid(4));
    await friends.block(uid(5));
    await friends.unblock(uid(5));
    expect(t.server.calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      `POST /v1/follows/${uid(2)}`,
      `DELETE /v1/follows/${uid(2)}`,
      `POST /v1/followers/${uid(3)}/approve`,
      `DELETE /v1/followers/${uid(4)}`,
      `POST /v1/blocks/${uid(5)}`,
      `DELETE /v1/blocks/${uid(5)}`,
    ]);
    expect(t.server.calls.every((c) => c.body === undefined)).toBe(true);
  });

  it('encodes ids so a path can not grow a segment', async () => {
    const t = await harness({ handler: () => ({ status: 204 }) });
    await createFriendsApi(t.client.request).unfollow('../v1/me');
    expect(t.server.calls[0]!.path).toBe('/v1/follows/..%2Fv1%2Fme');
  });

  it('parses followers, blocks and search', async () => {
    const person = { id: uid(2), displayName: 'D', handle: 'd_k', avatarUrl: null };
    expect(await (await api({ followers: [person] })).friends.followers()).toEqual([person]);
    expect(await (await api({ blocked: [person] })).friends.blocked()).toEqual([person]);
    const search = await api({ users: [{ id: uid(2), displayName: 'D', handle: 'd_k', relation: 'follows_you', private: true }] });
    expect((await search.friends.search('d_k'))[0]).toMatchObject({ relation: 'follows_you', private: true });
    expect(search.calls[0]!.path).toBe('/v1/users/search?handle=d_k');
  });

  it('parses a full and a locked summary', async () => {
    const full = await api(fullSummary(2));
    expect(await full.friends.summary(uid(2))).toMatchObject({ locked: false, totalXp: 1234, streakLongest: 9 });
    const locked = await api(lockedSummaryOf(3, { relation: 'requested', private: true }));
    expect(await locked.friends.summary(uid(3))).toEqual({ id: uid(3), displayName: 'Friend 3', handle: 'friend3', private: true, relation: 'requested', locked: true });
  });

  it('creates, looks up and accepts invites', async () => {
    const t = await harness({
      handler: (req) =>
        req.path === '/v1/invites'
          ? { status: 200, json: { code: 'ABCDEFGHJK', url: 'https://x.example/i/ABCDEFGHJK' } }
          : req.path.endsWith('/accept')
            ? { status: 200, json: { userId: uid(2), relation: 'requested' } }
            : { status: 200, json: { inviter: { id: uid(2), displayName: 'D', handle: null }, relation: 'self' } },
    });
    const friends = createFriendsApi(t.client.request);
    expect((await friends.createInvite()).code).toBe('ABCDEFGHJK');
    expect((await friends.invite('ABCDEFGHJK')).relation).toBe('self');
    expect(await friends.acceptInvite('ABCDEFGHJK')).toEqual({ userId: uid(2), relation: 'requested' });
    expect(t.server.calls.map((c) => `${c.method} ${c.path}`)).toEqual(['POST /v1/invites', 'GET /v1/invites/ABCDEFGHJK', 'POST /v1/invites/ABCDEFGHJK/accept']);
  });

  it('reports with the wire reasons, and reads and patches /v1/me', async () => {
    const t = await harness({ handler: (req) => (req.path === '/v1/reports' ? { status: 204 } : { status: 200, json: meResponse() }) });
    const friends = createFriendsApi(t.client.request);
    await friends.report(uid(2), 'handle');
    expect(t.server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/reports', body: { userId: uid(2), reason: 'handle' } });
    expect((await friends.me()).visibility).toBe('followers');
    await friends.updateMe({ handle: 'dana_k', visibility: 'private', searchable: false });
    expect(t.server.calls.at(-1)).toMatchObject({ method: 'PATCH', path: '/v1/me', body: { handle: 'dana_k', visibility: 'private', searchable: false } });
  });

  describe('nudges (ADR 0010)', () => {
    const nudgeRow = (n: number, over: Record<string, unknown> = {}) => ({
      id: `nudge-${n}`,
      from: { id: uid(n), displayName: `Friend ${n}`, handle: null, avatarUrl: null },
      template: 'wake_up',
      text: null,
      createdAt: '2026-10-14T08:00:00.000Z',
      ...over,
    });

    it("POST /v1/nudges sends the template and the sender's day, and the text only for custom", async () => {
      const t = await harness({ handler: () => ({ status: 201, json: { id: 'n1' } }) });
      const friends = createFriendsApi(t.client.request);
      expect(await friends.sendNudge(uid(2), 'coffee', undefined, '2026-10-14')).toEqual({ id: 'n1' });
      await friends.sendNudge(uid(2), 'custom', 'בוא נלמד', '2026-10-14');
      expect(t.server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/nudges', authorization: 'Bearer access-1', body: { userId: uid(2), template: 'coffee', today: '2026-10-14' } });
      expect(t.server.calls[0]!.body).not.toHaveProperty('text');
      expect(t.server.calls[1]!.body).toMatchObject({ template: 'custom', text: 'בוא נלמד' });
    });

    it('GET /v1/nudges parses the unseen ones, and refuses a row that is not the wire format', async () => {
      const ok = await api({ nudges: [nudgeRow(2), nudgeRow(3, { template: 'custom', text: 'היי' })] });
      expect((await ok.friends.listNudges()).map((n) => n.id)).toEqual(['nudge-2', 'nudge-3']);
      expect(ok.calls[0]).toMatchObject({ method: 'GET', path: '/v1/nudges' });
      const bad = await api({ nudges: [nudgeRow(2, { template: 'nope' })] });
      await expect(bad.friends.listNudges()).rejects.toMatchObject({ kind: 'bad-response' });
    });

    it('POST /v1/nudges/seen sends the ids', async () => {
      const t = await harness({ handler: () => ({ status: 204 }) });
      await createFriendsApi(t.client.request).markNudgesSeen(['a', 'b']);
      expect(t.server.calls[0]).toMatchObject({ method: 'POST', path: '/v1/nudges/seen', body: { ids: ['a', 'b'] } });
    });

    it("maps the server's answers to typed failures", async () => {
      const failure = async (status: number, code: string) => {
        const t = await harness({ handler: () => ({ status, json: { error: { code, message: 'x' } } }) });
        return failureOf(await createFriendsApi(t.client.request).sendNudge(uid(2), 'coffee', undefined, '2026-10-14').catch((e: unknown) => e));
      };
      expect(await failure(409, 'already_active')).toBe('already_active');
      expect(await failure(409, 'already_nudged')).toBe('already_nudged');
      expect(await failure(429, 'nudge_limit')).toBe('nudge_limit');
      expect(await failure(429, 'rate_limited')).toBe('rate');
      expect(await failure(404, 'not_found')).toBe('not_found');
      expect(await failure(400, 'bad_local_day')).toBe('other');
    });
  });
});
