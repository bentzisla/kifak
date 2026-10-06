/*
 * The sync engine's transport (`src/data/sync/transport.ts`) over the account's API client: POST /v1/sync, with the
 * access token, the single-flight refresh on a 401 and one retry (all of that is `api.request`). Pure: the API client
 * is passed in, so the rules below are unit-tested with a fake one, and `src/data` never imports this feature (the app
 * hands the transport to the data layer with `setSyncTransport`, see app/_layout.tsx).
 *
 * How an answer is told to the engine (`SyncTransportError.kind`):
 *   no answer in time, no network          offline            quiet, tried again on the next trigger
 *   401 after the client's own refresh,    unauthorized      nothing more to try from here (the client already ended
 *   or the session is gone                                   the session if the server refused the refresh)
 *   409 `upgrade_required`                 upgrade_required  syncing stays off until the app is updated
 *   anything else (5xx, 429, 413, 400)     error
 *
 * The body of a 200 is handed over as it came: the engine validates the response and every pulled event itself, and one
 * event it cannot read must not make the whole answer unusable. No token, email or name is ever put in an error.
 */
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
      default:
        return new SyncTransportError(e.status === null ? 'error' : failureKindOfHttp(e.status, e.code ?? undefined));
    }
  }
  return new SyncTransportError('error');
}

export function createSyncTransport(api: Pick<ApiClient, 'request'>): SyncTransport {
  return {
    async sync(req) {
      try {
        return (await api.request<unknown>('POST', '/v1/sync', { body: req, schema: rawBody, timeoutMs: SYNC_TIMEOUT_MS })) as Awaited<ReturnType<SyncTransport['sync']>>;
      } catch (e) {
        throw toTransportError(e);
      }
    },
  };
}
