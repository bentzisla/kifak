import { describe, expect, it } from 'vitest';

import { createFriendsApi } from './api';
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
});
