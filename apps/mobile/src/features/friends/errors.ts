/*
 * What went wrong with a friends request, as the screens need to tell it (docs/screens/friends.md §4). Pure.
 * The API client's errors carry a kind, a status and a code only: nothing personal can leak through here.
 */
import { ApiRequestError } from '../account/api';

export type FailureKind =
  /** No network, or no answer in time. */
  | 'offline'
  /** 5xx or an answer we cannot use. */
  | 'server'
  /** 429: too many requests in a short time. */
  | 'rate'
  /** The session is over (or the token was refused): the account store says "expired". */
  | 'expired'
  /** 404: unknown, deleted, or blocked either way (the server does not say which). */
  | 'not_found'
  /** 409 `handle_required`: following needs a handle first. */
  | 'handle_required'
  | 'handle_taken'
  /** 400 `handle_invalid` (also the blocklist, `handle_blocked`). */
  | 'handle_invalid'
  | 'following_limit'
  | 'block_limit'
  /** 400 `invalid_name`: a display name with no letter or digit in it (PATCH /v1/me). */
  | 'name_invalid'
  /** Following, inviting or blocking oneself. */
  | 'self'
  /** The person closed a handle sheet instead of choosing a handle. */
  | 'cancelled'
  /** POST /v1/nudges 409: the friend has studied today already. */
  | 'already_active'
  /** POST /v1/nudges 409: the learner already nudged this friend today. */
  | 'already_nudged'
  /** POST /v1/nudges 429 `nudge_limit`: the daily cap over all friends. */
  | 'nudge_limit'
  | 'other';

const BY_CODE: Record<string, FailureKind> = {
  handle_required: 'handle_required',
  handle_taken: 'handle_taken',
  handle_invalid: 'handle_invalid',
  handle_blocked: 'handle_invalid',
  invalid_name: 'name_invalid',
  following_limit: 'following_limit',
  block_limit: 'block_limit',
  self_follow: 'self',
  self_invite: 'self',
  self_block: 'self',
  already_active: 'already_active',
  already_nudged: 'already_nudged',
};

export function failureOf(e: unknown): FailureKind {
  if (!(e instanceof ApiRequestError)) return 'other';
  switch (e.kind) {
    case 'network':
    case 'timeout':
      return 'offline';
    case 'server':
      if (e.status === 429 && e.code === 'nudge_limit') return 'nudge_limit';
      return e.status === 429 ? 'rate' : 'server';
    case 'bad-response':
      return 'server';
    case 'unauthorized':
    case 'signed-out':
    case 'session-lost':
      return 'expired';
    case 'client': {
      const byCode = e.code ? BY_CODE[e.code] : undefined;
      if (byCode) return byCode;
      return e.status === 404 ? 'not_found' : 'other';
    }
  }
}
