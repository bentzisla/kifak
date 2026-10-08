/*
 * Typed wrappers over the account API client's `request` for every friends endpoint (backend/api/README.md "Friends").
 * Pure: `request` is passed in (the real one adds the bearer token and the single-flight refresh), and every response
 * is parsed with the schemas of `packages/sync-protocol`, which are the wire format. A malformed answer is an error.
 *
 * Path ids are encoded, so an id from a link can never add a path segment.
 */
import {
  AcceptInviteResponse,
  BlocksResponse,
  CreateInviteResponse,
  FollowersResponse,
  FollowingResponse,
  FollowResponse,
  InviteInfoResponse,
  MeResponse,
  CreateNudgeResponse,
  NudgesResponse,
  SearchResponse,
  UserSummary,
  type NudgeRequest,
  type NudgeTemplate,
  type ReportReason,
  type UpdateMeRequest,
} from '@app/sync-protocol';

import type { ApiClient } from '../account/api';

export type RequestFn = ApiClient['request'];

export type MeUser = MeResponse['user'];

const id = encodeURIComponent;

export function createFriendsApi(request: RequestFn) {
  return {
    /** GET /v1/following: the list, the incoming requests and the followers count in one call. */
    following: () => request('GET', '/v1/following', { schema: FollowingResponse }),
    /** GET /v1/followers. */
    followers: async () => (await request('GET', '/v1/followers', { schema: FollowersResponse })).followers,

    /** POST /v1/follows/:userId. 409 `handle_required` when the caller has no handle. */
    follow: (userId: string) => request('POST', `/v1/follows/${id(userId)}`, { schema: FollowResponse }),
    /** DELETE /v1/follows/:userId: unfollows or cancels a request (204 always). */
    unfollow: (userId: string) => request('DELETE', `/v1/follows/${id(userId)}`),
    /** POST /v1/followers/:userId/approve. */
    approve: (userId: string) => request('POST', `/v1/followers/${id(userId)}/approve`),
    /** DELETE /v1/followers/:userId: removes a follower or declines a request, silently. */
    removeFollower: (userId: string) => request('DELETE', `/v1/followers/${id(userId)}`),

    /** GET /v1/users/search?handle=. The caller trims; a leading `@` is ignored by the server too. */
    search: async (handle: string) => (await request('GET', `/v1/users/search?handle=${encodeURIComponent(handle)}`, { schema: SearchResponse })).users,
    /** GET /v1/users/:userId/summary: full for oneself and active followed people, locked for everyone else. */
    summary: (userId: string) => request('GET', `/v1/users/${id(userId)}/summary`, { schema: UserSummary }),

    /** GET /v1/blocks. */
    blocked: async () => (await request('GET', '/v1/blocks', { schema: BlocksResponse })).blocked,
    block: (userId: string) => request('POST', `/v1/blocks/${id(userId)}`),
    unblock: (userId: string) => request('DELETE', `/v1/blocks/${id(userId)}`),

    /** POST /v1/invites: the caller's code and link (created on the first call, the same until it is dropped). */
    createInvite: () => request('POST', '/v1/invites', { schema: CreateInviteResponse }),
    /** DELETE /v1/invites (204 always): drops the code, so the old link stops working; follows made through it stay. The next POST mints a new one. */
    deleteInvite: () => request('DELETE', '/v1/invites'),
    /** GET /v1/invites/:code: who the code belongs to. 404 for an unknown, malformed or blocked code. */
    invite: (code: string) => request('GET', `/v1/invites/${id(code)}`, { schema: InviteInfoResponse }),
    /** POST /v1/invites/:code/accept: follows the inviter. */
    acceptInvite: (code: string) => request('POST', `/v1/invites/${id(code)}/accept`, { schema: AcceptInviteResponse }),

    /** POST /v1/reports (204). */
    report: (userId: string, reason: ReportReason) => request('POST', '/v1/reports', { body: { userId, reason } }),

    /**
     * POST /v1/nudges (ADR 0010 §2): one of the six messages (or `custom` with `text`) to a friend who follows back and has not
     * studied today. `today` is the sender's local day. 409 `already_active` / `already_nudged`, 429 `nudge_limit`, 404 for
     * anyone who is not a mutual friend (or is blocked), 400 `bad_local_day`.
     */
    sendNudge: (userId: string, template: NudgeTemplate, text: string | undefined, today: string) => {
      const body: NudgeRequest = text === undefined ? { userId, template, today } : { userId, template, text, today };
      return request('POST', '/v1/nudges', { body, schema: CreateNudgeResponse });
    },
    /** GET /v1/nudges: the unseen nudges, newest first. */
    listNudges: async () => (await request('GET', '/v1/nudges', { schema: NudgesResponse })).nudges,
    /** POST /v1/nudges/seen (204): marks the caller's own nudges seen. */
    markNudgesSeen: (ids: string[]) => request('POST', '/v1/nudges/seen', { body: { ids } }),

    /** GET /v1/me, for the handle and the two privacy switches. */
    me: async (): Promise<MeUser> => (await request('GET', '/v1/me', { schema: MeResponse })).user,
    /** PATCH /v1/me: handle, visibility, searchable (only the fields present change). */
    updateMe: async (patch: UpdateMeRequest): Promise<MeUser> => (await request('PATCH', '/v1/me', { body: patch, schema: MeResponse })).user,
  };
}

export type FriendsApi = ReturnType<typeof createFriendsApi>;
