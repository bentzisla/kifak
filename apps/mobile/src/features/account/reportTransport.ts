/*
 * The problem report transport (`src/data/reports/queue.ts`) over the account's API client: POST /v1/problem-reports with
 * the access token, the single-flight refresh on a 401 and one retry (all of that is `api.request`). Pure: the API client
 * is passed in, so the rules below are unit-tested with a fake one, and `src/data` never imports this feature (the app
 * hands the transport to the data layer with `setReportTransport`, see app/_layout.tsx).
 *
 * How an answer is told to the queue (`ReportTransportError.kind`):
 *   200 (also `duplicate`)                    resolves: the server has the report
 *   400, 413                                  rejected: it will never be accepted, the queue drops it
 *   404                                       not_found: a Worker without the route yet, kept
 *   429 (`rate_limited`, `report_limit`)      rate_limited: kept; the queue waits for the `Retry-After`
 *   401 after the client's own refresh, or the session is gone / is another user's
 *                                             unauthorized: kept
 *   no answer in time, no network             offline: kept
 *   anything else (5xx, a body that is not the documented one, e.g. the web app's own page from a Worker that has no route)
 *                                             error: kept
 *
 * `ctx.userId` (the account the report was made as) goes to the API client with the request, which refuses it when the
 * session on the device is someone else's by then (as for sync, security review F15). No token, email or name is put in an error.
 */
import { ProblemReportResponse, type ProblemReport } from '@app/sync-protocol';

import { ReportTransportError, type ReportTransport } from '@/data/reports/queue';

import { ApiRequestError, type ApiClient } from './api';

export const PROBLEM_REPORTS_PATH = '/v1/problem-reports';
const REPORT_TIMEOUT_MS = 15_000;

export function toReportError(e: unknown): ReportTransportError {
  if (e instanceof ReportTransportError) return e;
  if (e instanceof ApiRequestError) {
    switch (e.kind) {
      case 'network':
      case 'timeout':
        return new ReportTransportError('offline');
      case 'unauthorized':
      case 'session-lost':
      case 'signed-out':
        return new ReportTransportError('unauthorized');
      default:
        if (e.status === 400 || e.status === 413) return new ReportTransportError('rejected');
        if (e.status === 404) return new ReportTransportError('not_found');
        if (e.status === 429) return new ReportTransportError('rate_limited', e.retryAfterMs);
        return new ReportTransportError('error');
    }
  }
  return new ReportTransportError('error');
}

export function createReportTransport(api: Pick<ApiClient, 'request'>): ReportTransport {
  return {
    async send(report: ProblemReport, ctx) {
      try {
        await api.request('POST', PROBLEM_REPORTS_PATH, {
          body: report,
          schema: ProblemReportResponse,
          timeoutMs: REPORT_TIMEOUT_MS,
          userId: ctx.userId,
        });
      } catch (e) {
        throw toReportError(e);
      }
    },
  };
}
