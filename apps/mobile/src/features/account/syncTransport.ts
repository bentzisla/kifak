/*
 * The sync engine's transport (`src/data/sync/transport.ts`) over the account's API client: POST /v1/sync, with the
 * access token, the single-flight refresh on a 401 and one retry (all of that is `api.request`). Pure: the API client
 * is passed in, so the rules below are unit-tested with a fake one, and `src/data` never imports this feature (the app
 * hands the transport to the data layer with `setSyncTransport`, see app/_layout.tsx).
 *
 * How an answer is told to the engine (`SyncTransportError.kind`):
 *   no answer in time, no network          offline            quiet, tried again on the next trigger
 *   401 after the client's own refresh,    unauthorized      nothing more to try from here (the client already ended
 *   or the session is gone, or the session                   the session if the server refused the refresh)
 *   is another user's than `ctx.userId`
 *   409 `upgrade_required`                 upgrade_required  syncing stays off until the app is updated
 *   429 (with `Retry-After`)               rate_limited      not a failure: the engine stops, the runtime continues later
 *   anything else (5xx, 413, 400)          error
 *
 * Whose events these are (`ctx.userId`, the account the data layer syncs as) goes to the API client with the request:
 * the client refuses a request when the session on the device belongs to someone else by the time it is sent, also after
 * a refresh. Without that, a session loss followed at once by a sign-in as another user could send the old account's
 * events with the new account's token (security review F15).
 *
 * The body of a 200 is handed over as it came: the engine validates the response and every pulled event itself, and one
 * event it cannot read must not make the whole answer unusable. No token, email or name is ever put in an error.
 */
import { PreviousAccountResponse } from '@app/sync-protocol';

import { failureKindOfHttp, SyncTransportError, type SyncTransport } from '@/data/sync/transport';

import { ApiRequestError, type ApiClient } from './api';

/** A sync request can carry 600 kB and its answer 500 events: longer than the client's default 15 s. */
export const SYNC_TIMEOUT_MS = 30_000;

/** Takes the body as it is: the engine does the validating. */
const rawBody = { safeParse: (value: unknown) => ({ success: true as const, data: value }) };

export function toTransportError(e: unknown): SyncTransportError {
  if (e instanceof SyncTransportError) return e;
  if (e instanceof ApiRequestError) {
    switch (e.kind) {
      case 'network':
      case 'timeout':
        return new SyncTransportError('offline');
      case 'unauthorized':
      case 'session-lost':
      case 'signed-out':
        return new SyncTransportError('unauthorized');
      default: {
        if (e.status === null) return new SyncTransportError('error');
        const kind = failureKindOfHttp(e.status, e.code ?? undefined);
        return kind === 'rate_limited' ? new SyncTransportError(kind, kind, e.retryAfterMs) : new SyncTransportError(kind);
      }
    }
  }
  return new SyncTransportError('error');
}

export function createSyncTransport(api: Pick<ApiClient, 'request'>): SyncTransport {
  return {
    async sync(req, ctx) {
      try {
        return (await api.request<unknown>('POST', '/v1/sync', {
          body: req,
          schema: rawBody,
          timeoutMs: SYNC_TIMEOUT_MS,
          userId: ctx?.userId,
        })) as Awaited<ReturnType<SyncTransport['sync']>>;
      } catch (e) {
        throw toTransportError(e);
      }
    },
    async previousAccountDeleted({ owner, deviceId }, ctx) {
      try {
        const res = await api.request('POST', '/v1/me/previous-account', {
          body: { userId: owner, deviceId },
          schema: PreviousAccountResponse,
          userId: ctx?.userId,
        });
        return res.deleted;
      } catch (e) {
        throw toTransportError(e);
      }
    },
  };
}
