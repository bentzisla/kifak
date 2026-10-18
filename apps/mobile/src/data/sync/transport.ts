/*
 * What the sync engine needs from the network, and how a failure of it is told apart (ADR 0007 §3).
 *
 * The HTTP client with auth (token refresh, backoff, `fetch`) lives elsewhere and implements `SyncTransport`. To make
 * the engine react correctly it throws a `SyncTransportError` with the right `kind`; anything else it throws is an
 * 'error'. `failureKindOfHttp` is the one mapping from an HTTP answer, so the client and the engine agree.
 */
import type { SyncRequest, SyncResponse } from '@app/sync-protocol';

/** What a request is for. */
export type SyncContext = {
  /**
   * The account whose events `req` carries. The HTTP client refuses (`unauthorized`) to send it when the session on the
   * device is anyone else's by then, so one account's events can never go out with another account's token
   * (security review F15). Optional so a stand-in transport (tests) may ignore it.
   */
  userId?: string;
};

/**
 * POST /v1/sync, already authenticated. Resolves with the parsed body of a 200, and throws on anything else.
 * It must settle in bounded time (an abort timeout in the HTTP client): the engine runs one sync at a time per repo,
 * so a request that never settles would hold every later sync back.
 */
export interface SyncTransport {
  sync(req: SyncRequest, ctx?: SyncContext): Promise<SyncResponse>;
  /**
   * POST /v1/me/previous-account: was the account `owner` of a store on this device, whose log used `deviceId`, deleted
   * (on another device, while this store's refresh token was already dead)? Throws when there is no answer; then nothing
   * is decided. Optional: a stand-in transport (tests, older wiring) without it never adopts a store.
   */
  previousAccountDeleted?(q: { owner: string; deviceId: string }, ctx?: SyncContext): Promise<boolean>;
}

/**
 * - `offline`: no answer at all (no network, DNS, timeout, aborted). Quiet, retried on the next trigger.
 * - `unauthorized`: 401. The caller refreshes the tokens and syncs again.
 * - `upgrade_required`: 409 `upgrade_required`. This app's `schemaVersion` is too old; syncing stays off until an update.
 * - `rate_limited`: 429 (the Worker allows 10 syncs a minute per account). Not a failure: the run stops, and the runtime
 *   continues after `retryAfterMs` (the `Retry-After` of the answer).
 * - `error`: the server answered, but not with a usable result (5xx, 413, 400, a body that is not a sync response).
 */
export type TransportFailureKind = 'offline' | 'unauthorized' | 'upgrade_required' | 'rate_limited' | 'error';

export class SyncTransportError extends Error {
  readonly kind: TransportFailureKind;
  /** `rate_limited` only: how long the server asked to wait, when it said. */
  readonly retryAfterMs: number | null;
  constructor(kind: TransportFailureKind, message: string = kind, retryAfterMs: number | null = null) {
    super(message);
    this.name = 'SyncTransportError';
    this.kind = kind;
    this.retryAfterMs = retryAfterMs;
  }
}

/** The kind of failure for a non-2xx answer of POST /v1/sync; `code` is `error.code` of the `ApiError` body, if it had one. */
export function failureKindOfHttp(status: number, code?: string): Exclude<TransportFailureKind, 'offline'> {
  if (status === 401) return 'unauthorized';
  if (status === 409 && code === 'upgrade_required') return 'upgrade_required';
  if (status === 429) return 'rate_limited';
  return 'error';
}
