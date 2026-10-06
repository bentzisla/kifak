/*
 * The Friends store (docs/screens/friends.md §8, friend-profile.md §8, add-friend.md §8): the people the account follows,
 * incoming requests, the followers count, the profiles that were opened, and every action on them. A zustand store of
 * its own. Pure: the API, the offline cache and the clock come in as `deps`, so it runs in unit tests with a fake `request`.
 *
 * Rules:
 * - The state belongs to ONE signed-in user id (`enter`). `leave` drops it all (and the offline copy, on sign-out). Every
 *   result that arrives after the user changed is thrown away (`epoch`), so one account never sees another's friends.
 * - The list refreshes at most every 5 minutes on its own, at most one request at a time, and not at all for a minute
 *   after a failure (then 2, 4, ... up to 15 minutes). A forced refresh (pull-to-refresh, after an action) skips both.
 * - A failed refresh keeps what is on screen: the cached list stays, with "offline" or "could not refresh" beside it.
 * - Optimistic only where it is safe and undoable: approving or declining a request and the switches of privacy. Following,
 *   unfollowing, blocking and the handle wait for the server.
 * - Nothing here ranks by XP: rows have none, and `sortFriends` orders by recent activity.
 */
import {
  validateHandle,
  type FriendRow,
  type InviteInfoResponse,
  type PersonRow,
  type ReportReason,
  type RequestRow,
  type SearchRow,
  type UserSummary,
  type Visibility,
} from '@app/sync-protocol';
import { create } from 'zustand';

import type { FriendsApi, MeUser } from './api';
import { MAX_SUMMARIES, parseCache, serializeCache, type CacheStorage, type InviteInfo, type SummaryEntry } from './cache';
import { sortFriends } from './display';
import { failureOf, type FailureKind } from './errors';

/** How long the list and a profile count as fresh. */
export const STALE_MS = 5 * 60_000;
const BACKOFF_BASE_MS = 60_000;
const BACKOFF_MAX_MS = 15 * 60_000;

export type Res<T = void> = { ok: true; value: T } | { ok: false; reason: FailureKind };
const ok = <T,>(value: T): Res<T> => ({ ok: true, value });
const fail = (reason: FailureKind): { ok: false; reason: FailureKind } => ({ ok: false, reason });

export type MeInfo = { handle: string | null; visibility: Visibility; searchable: boolean };
export type FollowRelation = 'following' | 'requested';
export type InviteLookup = InviteInfoResponse;

export type SummaryLoad =
  | { ok: true; data: UserSummary; fetchedAt: number; /** Shown from the cache because the refresh failed. */ stale: FailureKind | null }
  | { ok: false; reason: FailureKind };

export type FriendsStatus = 'idle' | 'loading' | 'ready' | 'error';

export type FriendsState = {
  /** The account this state belongs to. */
  userId: string | null;
  /** The offline copy has been read. */
  hydrated: boolean;
  status: FriendsStatus;
  following: FriendRow[];
  requests: RequestRow[];
  followersCount: number;
  /** ms; null until the list has been fetched or read from the cache. */
  lastFetchedAt: number | null;
  refreshing: boolean;
  /** The last refresh failed for lack of network. */
  offline: boolean;
  /** The last refresh failed on the server (shown quietly, next to the cached list). */
  refreshFailed: boolean;
  /** Why there is nothing to show (status 'error'). */
  error: FailureKind | null;
  followers: PersonRow[] | null;
  blocked: PersonRow[] | null;
  summaries: Record<string, SummaryEntry>;
  invite: InviteInfo | null;
  me: MeInfo | null;
  handlePromptSeen: boolean;

  enter(userId: string): Promise<void>;
  /**
   * Forgets everything in memory; `clearCache` also deletes the offline copy (sign-out, deleted account) of `userId`,
   * or of the entered user when none is given (the store may never have been entered in this app run).
   */
  leave(opts?: { clearCache?: boolean; userId?: string | null }): Promise<void>;
  /** Resolves true when the data is fresh (fetched now, or still fresh), false when it could not be refreshed. */
  refresh(opts?: { force?: boolean }): Promise<boolean>;

  loadSummary(userId: string, opts?: { force?: boolean }): Promise<SummaryLoad>;
  loadFollowers(): Promise<Res<PersonRow[]>>;
  loadBlocked(): Promise<Res<PersonRow[]>>;
  search(handle: string): Promise<Res<SearchRow[]>>;

  follow(userId: string): Promise<Res<FollowRelation>>;
  /** `follow`, opening the handle sheet first when the account has no handle (known, or answered by the server). */
  followFlow(userId: string, askHandle: () => Promise<boolean>): Promise<Res<FollowRelation>>;
  unfollow(userId: string): Promise<Res>;
  approve(userId: string): Promise<Res>;
  decline(userId: string): Promise<Res>;
  removeFollower(userId: string): Promise<Res>;
  block(userId: string, person?: { displayName: string; handle: string | null }): Promise<Res>;
  unblock(userId: string): Promise<Res>;
  report(userId: string, reason: ReportReason): Promise<Res>;

  lookupInvite(code: string): Promise<Res<InviteLookup>>;
  acceptInvite(code: string): Promise<Res<{ userId: string; relation: FollowRelation }>>;
  acceptInviteFlow(code: string, askHandle: () => Promise<boolean>): Promise<Res<{ userId: string; relation: FollowRelation }>>;
  /** The caller's invite link: the saved one (so sharing works offline), else created once. */
  createInvite(): Promise<Res<InviteInfo>>;
  /**
   * A new invite link (security review F10): DELETE /v1/invites drops the code (the old link stops working, people who
   * already follow stay), then POST /v1/invites mints another. The saved link is forgotten as soon as the server dropped
   * the old one, so a failure of the second call never leaves a dead link to be shared: `invite` is then null and the
   * next share creates one. Needs the network.
   */
  rotateInvite(): Promise<Res<InviteInfo>>;

  loadMe(): Promise<Res<MeInfo>>;
  saveHandle(raw: string): Promise<Res<string>>;
  setPrivate(value: boolean): Promise<Res>;
  setSearchable(value: boolean): Promise<Res>;
  markHandlePromptSeen(): void;
};

export type FriendsDeps = {
  api: FriendsApi;
  cache: CacheStorage;
  /** ms since the epoch. */
  now: () => number;
  /** The profile of the account changed (a new handle): keep the account store in step. */
  onMe?: (me: MeUser) => void;
};

const BLANK = {
  userId: null,
  hydrated: false,
  status: 'idle',
  following: [],
  requests: [],
  followersCount: 0,
  lastFetchedAt: null,
  refreshing: false,
  offline: false,
  refreshFailed: false,
  error: null,
  followers: null,
  blocked: null,
  summaries: {},
  invite: null,
  me: null,
  handlePromptSeen: false,
} satisfies Partial<FriendsState>;

const meInfoOf = (u: MeUser): MeInfo => ({ handle: u.handle, visibility: u.visibility, searchable: u.searchable });

/** A profile reduced to what a stranger sees (after unfollowing, or when the follow is only requested). */
function lockedSummary(s: UserSummary, relation: 'none' | 'requested' | 'follows_you'): UserSummary {
  return { id: s.id, displayName: s.displayName, handle: s.handle, private: s.private, relation, locked: true };
}

export function createFriendsStore(deps: FriendsDeps) {
  /** Bumped by every `enter` and `leave`: a result of an older epoch belongs to someone else and is dropped. */
  let epoch = 0;
  let hydrating: Promise<void> = Promise.resolve();
  let inflight: Promise<boolean> | null = null;
  let failures = 0;
  let nextAutoAt = 0;
  /** Cache writes and removals run in order, so a late write can never bring back a removed copy. */
  let writes: Promise<void> = Promise.resolve();

  const useFriendsStore = create<FriendsState>()((set, get) => {
    const persist = () => {
      const s = get();
      const uid = s.userId;
      if (!uid) return;
      const text = serializeCache({
        fetchedAt: s.lastFetchedAt,
        following: s.following,
        requests: s.requests,
        followersCount: s.followersCount,
        summaries: s.summaries,
        invite: s.invite,
        handlePromptSeen: s.handlePromptSeen,
      });
      writes = writes.then(() => deps.cache.write(uid, text)).catch(() => undefined);
    };

    /** Replaces one profile of the cache (and drops the oldest ones beyond the cap). */
    const putSummary = (data: UserSummary) => {
      const summaries = { ...get().summaries, [data.id]: { data, fetchedAt: deps.now() } };
      const keys = Object.keys(summaries);
      if (keys.length > MAX_SUMMARIES) {
        keys.sort((a, b) => summaries[a]!.fetchedAt - summaries[b]!.fetchedAt);
        for (const k of keys.slice(0, keys.length - MAX_SUMMARIES)) delete summaries[k];
      }
      set({ summaries });
    };
    const dropSummary = (id: string) => {
      if (!(id in get().summaries)) return;
      const { [id]: _gone, ...rest } = get().summaries;
      set({ summaries: rest });
    };
    /** The relation of a cached profile changed; a stale `fetchedAt` makes the next view load it again. */
    const patchRelation = (id: string, relation: FollowRelation | 'none') => {
      const entry = get().summaries[id];
      if (!entry) return;
      const cur = entry.data;
      const data: UserSummary = relation === 'none' ? lockedSummary(cur, 'none') : cur.locked ? { ...cur, relation } : { ...cur, relation };
      set({ summaries: { ...get().summaries, [id]: { data, fetchedAt: relation === 'following' ? 0 : entry.fetchedAt } } });
    };

    /** Runs `call` for the current user; the result of an older epoch is dropped. */
    async function guarded<T>(call: () => Promise<T>, apply: (value: T) => void): Promise<Res<T>> {
      const mine = epoch;
      try {
        const value = await call();
        if (epoch !== mine) return fail('other');
        apply(value);
        return ok(value);
      } catch (e) {
        return fail(epoch !== mine ? 'other' : failureOf(e));
      }
    }

    async function withHandle<T>(run: () => Promise<Res<T>>, askHandle: () => Promise<boolean>): Promise<Res<T>> {
      const known = get().me;
      if (known && known.handle === null && !(await askHandle())) return fail('cancelled');
      let result = await run();
      if (!result.ok && result.reason === 'handle_required') {
        if (!(await askHandle())) return fail('cancelled');
        result = await run();
      }
      return result;
    }

    /** A privacy switch: shown at once, undone when the server refuses. */
    async function changeMe(patch: Partial<MeInfo>, send: { visibility?: Visibility; searchable?: boolean }): Promise<Res> {
      const mine = epoch;
      const before = get().me;
      if (!before) return fail('other');
      set({ me: { ...before, ...patch } });
      const res = await guarded(() => deps.api.updateMe(send), (user) => set({ me: meInfoOf(user) }));
      if (!res.ok) {
        if (epoch === mine) set({ me: before });
        return res;
      }
      return ok(undefined);
    }

    return {
      ...BLANK,

      enter(userId) {
        if (get().userId === userId) return hydrating;
        epoch += 1;
        const mine = epoch;
        inflight = null;
        failures = 0;
        nextAutoAt = 0;
        set({ ...BLANK, userId });
        hydrating = (async () => {
          const cached = parseCache(await deps.cache.read(userId).catch(() => null));
          if (epoch !== mine) return;
          if (cached) {
            set({
              following: sortFriends(cached.following),
              requests: cached.requests,
              followersCount: cached.followersCount,
              lastFetchedAt: cached.fetchedAt,
              status: cached.fetchedAt === null ? 'idle' : 'ready',
              summaries: cached.summaries,
              invite: cached.invite,
              handlePromptSeen: cached.handlePromptSeen,
            });
          }
          set({ hydrated: true });
        })();
        return hydrating;
      },

      async leave(opts) {
        const uid = opts?.userId ?? get().userId;
        epoch += 1;
        inflight = null;
        failures = 0;
        nextAutoAt = 0;
        hydrating = Promise.resolve();
        set({ ...BLANK });
        if (opts?.clearCache && uid) {
          writes = writes.then(() => deps.cache.remove(uid)).catch(() => undefined);
          await writes;
        }
      },

      refresh(opts) {
        if (!get().userId) return Promise.resolve(false);
        if (inflight) return inflight;
        const force = opts?.force === true;
        const mine = epoch;
        const run = (async (): Promise<boolean> => {
          await hydrating;
          if (epoch !== mine) return false;
          if (!force) {
            const last = get().lastFetchedAt;
            if (last !== null && deps.now() - last < STALE_MS) return true;
            if (deps.now() < nextAutoAt) return false;
          }
          set({ refreshing: true, status: get().lastFetchedAt === null ? 'loading' : get().status });
          try {
            const res = await deps.api.following();
            if (epoch !== mine) return false;
            failures = 0;
            nextAutoAt = 0;
            set({
              following: sortFriends(res.following),
              requests: res.requests,
              followersCount: res.followersCount,
              lastFetchedAt: deps.now(),
              status: 'ready',
              refreshing: false,
              offline: false,
              refreshFailed: false,
              error: null,
            });
            persist();
            return true;
          } catch (e) {
            if (epoch !== mine) return false;
            const reason = failureOf(e);
            failures += 1;
            nextAutoAt = deps.now() + Math.min(BACKOFF_MAX_MS, BACKOFF_BASE_MS * 2 ** (failures - 1));
            const hasData = get().lastFetchedAt !== null;
            set({
              refreshing: false,
              status: hasData ? 'ready' : 'error',
              error: hasData ? null : reason,
              offline: reason === 'offline',
              refreshFailed: hasData && reason !== 'offline',
            });
            return false;
          }
        })();
        inflight = run;
        const clear = () => {
          if (inflight === run) inflight = null;
        };
        void run.then(clear, clear);
        return run;
      },

      async loadSummary(userId, opts) {
        const mine = epoch;
        const entry = get().summaries[userId];
        if (entry && opts?.force !== true && deps.now() - entry.fetchedAt < STALE_MS) {
          return { ok: true, data: entry.data, fetchedAt: entry.fetchedAt, stale: null };
        }
        try {
          const data = await deps.api.summary(userId);
          if (epoch !== mine) return { ok: false, reason: 'other' };
          putSummary(data);
          persist();
          return { ok: true, data, fetchedAt: get().summaries[userId]?.fetchedAt ?? deps.now(), stale: null };
        } catch (e) {
          if (epoch !== mine) return { ok: false, reason: 'other' };
          const reason = failureOf(e);
          if (reason === 'not_found') {
            dropSummary(userId);
            persist();
            return { ok: false, reason };
          }
          const kept = get().summaries[userId];
          if (kept) return { ok: true, data: kept.data, fetchedAt: kept.fetchedAt, stale: reason };
          return { ok: false, reason };
        }
      },

      loadFollowers: () => guarded(() => deps.api.followers(), (followers) => set({ followers })),
      loadBlocked: () => guarded(() => deps.api.blocked(), (blocked) => set({ blocked })),
      search: (handle) => guarded(() => deps.api.search(handle), () => undefined),

      async follow(userId) {
        const res = await guarded(() => deps.api.follow(userId), (r) => {
          patchRelation(userId, r.relation);
          persist();
        });
        if (!res.ok) return res;
        void get().refresh({ force: true });
        return ok(res.value.relation);
      },
      followFlow: (userId, askHandle) => withHandle(() => get().follow(userId), askHandle),

      async unfollow(userId) {
        const res = await guarded(() => deps.api.unfollow(userId), () => {
          patchRelation(userId, 'none');
          set({ following: get().following.filter((r) => r.id !== userId) });
          persist();
        });
        if (!res.ok) return res;
        void get().refresh({ force: true });
        return ok(undefined);
      },

      async approve(userId) {
        const mine = epoch;
        const before = get();
        const index = before.requests.findIndex((r) => r.id === userId);
        const row = before.requests[index];
        set({ requests: before.requests.filter((r) => r.id !== userId), followersCount: before.followersCount + 1 });
        const res = await guarded(() => deps.api.approve(userId), () => undefined);
        if (!res.ok) {
          if (epoch !== mine) return res;
          // Undo: the row comes back, unless the server says the request is gone already.
          const s = get();
          const requests = [...s.requests];
          if (row && res.reason !== 'not_found' && !requests.some((r) => r.id === userId)) requests.splice(Math.min(index, requests.length), 0, row);
          set({ requests, followersCount: Math.max(0, s.followersCount - 1) });
          return res;
        }
        void get().refresh({ force: true });
        return res;
      },

      async decline(userId) {
        const mine = epoch;
        const before = get();
        const index = before.requests.findIndex((r) => r.id === userId);
        const row = before.requests[index];
        set({ requests: before.requests.filter((r) => r.id !== userId) });
        const res = await guarded(() => deps.api.removeFollower(userId), () => undefined);
        if (!res.ok) {
          if (epoch !== mine) return res;
          const requests = [...get().requests];
          if (row && !requests.some((r) => r.id === userId)) {
            requests.splice(Math.min(index, requests.length), 0, row);
            set({ requests });
          }
          return res;
        }
        void get().refresh({ force: true });
        return res;
      },

      async removeFollower(userId) {
        const res = await guarded(() => deps.api.removeFollower(userId), () => {
          const s = get();
          const wasFollower = s.followers?.some((p) => p.id === userId) ?? true;
          set({
            followers: s.followers ? s.followers.filter((p) => p.id !== userId) : s.followers,
            followersCount: wasFollower ? Math.max(0, s.followersCount - 1) : s.followersCount,
          });
          const entry = s.summaries[userId];
          if (entry && entry.data.relation === 'follows_you') patchRelation(userId, 'none');
          persist();
        });
        if (!res.ok) return res;
        void get().refresh({ force: true });
        return ok(undefined);
      },

      async block(userId, person) {
        const res = await guarded(() => deps.api.block(userId), () => {
          const s = get();
          const known = person ?? s.summaries[userId]?.data ?? s.following.find((r) => r.id === userId) ?? s.followers?.find((p) => p.id === userId);
          const blockedRow: PersonRow | null = known ? { id: userId, displayName: known.displayName, handle: known.handle ?? null, avatarUrl: null } : null;
          const { [userId]: _gone, ...summaries } = s.summaries;
          set({
            following: s.following.filter((r) => r.id !== userId),
            requests: s.requests.filter((r) => r.id !== userId),
            followers: s.followers ? s.followers.filter((p) => p.id !== userId) : s.followers,
            blocked: s.blocked && blockedRow ? [blockedRow, ...s.blocked.filter((p) => p.id !== userId)] : s.blocked,
            summaries,
          });
          persist();
        });
        if (!res.ok) return res;
        void get().refresh({ force: true });
        return ok(undefined);
      },

      unblock: (userId) =>
        guarded(() => deps.api.unblock(userId), () => {
          const s = get();
          if (s.blocked) set({ blocked: s.blocked.filter((p) => p.id !== userId) });
        }),

      report: (userId, reason) => guarded(() => deps.api.report(userId, reason), () => undefined),

      lookupInvite: (code) => guarded(() => deps.api.invite(code), () => undefined),
      async acceptInvite(code) {
        const res = await guarded(() => deps.api.acceptInvite(code), (r) => {
          dropSummary(r.userId);
          persist();
        });
        if (!res.ok) return res;
        void get().refresh({ force: true });
        return ok({ userId: res.value.userId, relation: res.value.relation });
      },
      acceptInviteFlow: (code, askHandle) => withHandle(() => get().acceptInvite(code), askHandle),

      async createInvite() {
        const saved = get().invite;
        if (saved) return ok(saved);
        const res = await guarded(() => deps.api.createInvite(), (r) => {
          set({ invite: { code: r.code, url: r.url } });
          persist();
        });
        return res.ok ? ok({ code: res.value.code, url: res.value.url }) : res;
      },

      async rotateInvite() {
        const dropped = await guarded(() => deps.api.deleteInvite(), () => {
          set({ invite: null });
          persist();
        });
        if (!dropped.ok) return dropped;
        return get().createInvite();
      },

      async loadMe() {
        const res = await guarded(() => deps.api.me(), (user) => {
          set({ me: meInfoOf(user) });
          deps.onMe?.(user);
        });
        return res.ok ? ok(meInfoOf(res.value)) : res;
      },

      async saveHandle(raw) {
        const checked = validateHandle(raw);
        if (!checked.ok) return fail('handle_invalid');
        const res = await guarded(() => deps.api.updateMe({ handle: checked.handle }), (user) => {
          set({ me: meInfoOf(user) });
          deps.onMe?.(user);
        });
        return res.ok ? ok(res.value.handle ?? checked.handle) : res;
      },

      setPrivate: (value) => changeMe({ visibility: value ? 'private' : 'followers' }, { visibility: value ? 'private' : 'followers' }),
      setSearchable: (value) => changeMe({ searchable: value }, { searchable: value }),

      markHandlePromptSeen() {
        if (get().handlePromptSeen) return;
        set({ handlePromptSeen: true });
        persist();
      },
    };
  });

  return useFriendsStore;
}
