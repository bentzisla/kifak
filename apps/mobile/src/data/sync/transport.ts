/*
 * What the sync engine needs from the network, and how a failure of it is told apart (ADR 0007 §3).
 *
 * The HTTP client with auth (token refresh, backoff, `fetch`) lives elsewhere and implements `SyncTransport`. To make
 * the engine react correctly it throws a `SyncTransportError` with the right `kind`; anything else it throws is an
 * 'error'. `failureKindOfHttp` is the one mapping from an HTTP answer, so the client and the engine agree.
 */
import type { SyncRequest, SyncResponse } from '@app/sync-protocol';

/**
 * POST /v1/sync, already authenticated. Resolves with the parsed body of a 200, and throws on anything else.
 * It must settle in bounded time (an abort timeout in the HTTP client): the engine runs one sync at a time per repo,
 * so a request that never settles would hold every later sync back.
 */
export interface SyncTransport {
  sync(req: SyncRequest): Promise<SyncResponse>;
}

/**
 * - `offline`: no answer at all (no network, DNS, timeout, aborted). Quiet, retried on the next trigger.
 * - `unauthorized`: 401. The caller refreshes the tokens and syncs again.
 * - `upgrade_required`: 409 `upgrade_required`. This app's `schemaVersion` is too old; syncing stays off until an update.
 * - `error`: the server answered, but not with a usable result (5xx, 429, 413, 400, a body that is not a sync response).
 */
export type TransportFailureKind = 'offline' | 'unauthorized' | 'upgrade_required' | 'error';

export class SyncTransportError extends Error {
  readonly kind: TransportFailureKind;
  constructor(kind: TransportFailureKind, message: string = kind) {
    super(message);
    this.name = 'SyncTransportError';
    this.kind = kind;
  }
}

/** The kind of failure for a non-2xx answer of POST /v1/sync; `code` is `error.code` of the `ApiError` body, if it had one. */
export function failureKindOfHttp(status: number, code?: string): Exclude<TransportFailureKind, 'offline'> {
  if (status === 401) return 'unauthorized';
  if (status === 409 && code === 'upgrade_required') return 'upgrade_required';
  return 'error';
}
