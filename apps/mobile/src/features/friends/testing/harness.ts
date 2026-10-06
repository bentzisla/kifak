/*
 * Test doubles for the friends code: the REAL API client over a scriptable fake `fetch` (so errors map exactly as in the
 * app), an in-memory offline cache and fixtures. Used only by `*.test.ts` files (no React Native, no Expo).
 */
import type { FriendRow, MeResponse, RequestRow, UserSummary } from '@app/sync-protocol';

import { createApiClient } from '../../account/api';
import { KEYS } from '../../account/authStorage';
import { fakeFetch, memoryStorage, NOW, type FakeReply, type FakeRequest } from '../../account/testing/fakes';
import { createFriendsApi } from '../api';
import type { CacheStorage } from '../cache';
import { createFriendsStore } from '../store';

export { NOW };

/** A user id (UUID shape) from a small number. */
export const uid = (n: number): string => `${n.toString(16).padStart(8, '0')}-0000-4000-8000-000000000000`;

/** 2026-10-14 is a Wednesday; its Sunday is 2026-10-11. */
export const TODAY = '2026-10-14';
export const SUNDAY = '2026-10-11';

export const friendRow = (n: number, over: Partial<FriendRow> = {}): FriendRow => ({
  id: uid(n),
  displayName: `Friend ${n}`,
  handle: `friend${n}`,
  avatarUrl: null,
  streakCurrent: 3,
  lastActiveDay: TODAY,
  weekDaysMask: 0b0001011,
  weekStart: SUNDAY,
  strengthenedWeek: 5,
  currentStepId: 'lesson:u07.l3',
  completedLessons: 30,
  ...over,
});

export const requestRow = (n: number, over: Partial<RequestRow> = {}): RequestRow => ({ id: uid(n), displayName: `Asker ${n}`, handle: `asker${n}`, ...over });

export const fullSummary = (n: number, over: Record<string, unknown> = {}): UserSummary =>
  ({ ...friendRow(n), relation: 'following', locked: false, private: false, streakLongest: 9, totalXp: 1234, ...over }) as UserSummary;

export const lockedSummaryOf = (n: number, over: Record<string, unknown> = {}): UserSummary =>
  ({ id: uid(n), displayName: `Friend ${n}`, handle: `friend${n}`, private: false, relation: 'none', locked: true, ...over }) as UserSummary;

export const meResponse = (over: Record<string, unknown> = {}): MeResponse => ({
  user: { id: uid(1), displayName: 'Me', handle: 'me_h', avatarUrl: null, createdAt: '2026-10-01T00:00:00.000Z', email: 'me@example.com', visibility: 'followers', searchable: true, ...over },
});

export function memoryCacheStorage(initial: Record<string, string> = {}) {
  const map = new Map(Object.entries(initial));
  const cache: CacheStorage & { map: Map<string, string>; removed: string[]; writes: number } = {
    map,
    removed: [],
    writes: 0,
    async read(userId) {
      return map.get(userId) ?? null;
    },
    async write(userId, text) {
      cache.writes += 1;
      map.set(userId, text);
    },
    async remove(userId) {
      cache.removed.push(userId);
      map.delete(userId);
    },
  };
  return cache;
}

export const flush = () => new Promise((r) => setTimeout(r, 0));

export type Setup = {
  handler: (req: FakeRequest) => FakeReply | Promise<FakeReply>;
  cache?: ReturnType<typeof memoryCacheStorage>;
  onMe?: Parameters<typeof createFriendsStore>[0]['onMe'];
};

/** A signed-in client for `user-1`, the friends store over it, and a clock the test moves by hand. */
export async function harness(o: Setup) {
  const { storage } = memoryStorage({
    [KEYS.tokens]: JSON.stringify({ accessToken: 'access-1', accessTokenExpiresAt: new Date(NOW + 3_600_000).toISOString(), refreshToken: 'refresh-1', userId: uid(1) }),
  });
  const server = fakeFetch(o.handler);
  const client = createApiClient({ baseUrl: 'https://api.example.com', fetch: server.fetch, storage, now: () => NOW });
  await client.init();
  const cache = o.cache ?? memoryCacheStorage();
  const clock = { now: NOW };
  const useStore = createFriendsStore({ api: createFriendsApi(client.request), cache, now: () => clock.now, onMe: o.onMe });
  return { store: useStore, state: () => useStore.getState(), server, cache, clock, client };
}
