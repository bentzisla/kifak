/*
 * The error reporter (fire and forget). Pure: the endpoint, fetch, clock and the dev switch are passed in by `report.ts`,
 * so the rules below are unit-tested with a fake fetch. The Worker side is backend/api/src/routes/clientErrors.ts.
 *
 * What is sent is exactly `ClientErrorReport` (packages/sync-protocol/src/clientError.ts): the app version, the
 * platform, what kind of failure, the error's name, message and first stack lines, the route with ids removed, and the
 * time. There is no user id, device id, email, name, token or typed answer in it, by construction:
 * - the type has no field for any of them and the Worker's schema is strict;
 * - the text fields are the exception's own text, passed through `scrubClientError` (emails, tokens, UUIDs, long
 *   base64/hex runs, 6+ digit runs, URL queries and invite codes removed), and the route through `scrubRoute`;
 * - nothing else is read: no store, no storage, no account, no request or response body.
 *
 * Rules: at most 5 reports per app run, each distinct name + message once; one POST with a 5 s timeout, no retry, no
 * queue, every failure swallowed. Without an endpoint (no backend in this build) nothing happens. In a dev build or a
 * test the scrubbed report is logged to the console instead of sent.
 */
import { ClientErrorReport, scrubClientError, type ClientErrorKind, type ClientErrorPlatform } from '@app/sync-protocol';

export const MAX_REPORTS_PER_RUN = 5;
export const REPORT_TIMEOUT_MS = 5_000;

type FetchInit = { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal; credentials?: 'omit' };
export type ReportFetch = (url: string, init: FetchInit) => Promise<unknown>;

export type ReporterOptions = {
  /** Full URL (or same-origin path on web) to POST to; null = no backend, do nothing. */
  endpoint: string | null;
  appVersion: string;
  platform: ClientErrorPlatform;
  /** True in dev builds and tests: log instead of sending. */
  dev: boolean;
  fetch: ReportFetch;
  now: () => Date;
  /** The current route when the caller does not give one (web: the location's pathname). Scrubbed like any route. */
  defaultRoute?: () => string | undefined;
  /** Where dev reports go. Default: console.warn. */
  log?: (message: string, report: ClientErrorReport) => void;
};

export type ReportOptions = { route?: string };

/** The three fields of whatever was thrown: an Error, a string, an object with a message, or anything else. */
export function describeError(error: unknown): { name: string; message: string; stack?: string } {
  try {
    if (typeof error === 'string') return { name: 'Error', message: error };
    if (typeof error === 'object' && error !== null) {
      const e = error as { name?: unknown; message?: unknown; stack?: unknown };
      const name = typeof e.name === 'string' && e.name !== '' ? e.name : 'Error';
      if (typeof e.message === 'string') {
        return { name, message: e.message, ...(typeof e.stack === 'string' && e.stack !== '' ? { stack: e.stack } : {}) };
      }
      return { name: name === 'Error' ? 'NonError' : name, message: Object.prototype.toString.call(error) };
    }
    return { name: 'NonError', message: String(error) };
  } catch {
    return { name: 'NonError', message: 'unreadable error value' };
  }
}

export function createReporter(options: ReporterOptions) {
  const seen = new Set<string>();
  let accepted = 0;

  /** Resolves when the report was sent or dropped; never rejects. */
  async function report(kind: ClientErrorKind, error: unknown, opts: ReportOptions = {}): Promise<void> {
    try {
      if (!options.dev && options.endpoint === null) return;
      if (accepted >= MAX_REPORTS_PER_RUN) return;

      const { name, message, stack } = describeError(error);
      const route = opts.route ?? options.defaultRoute?.();
      const scrubbed = scrubClientError({
        appVersion: options.appVersion,
        platform: options.platform,
        kind,
        name,
        message,
        ...(stack === undefined ? {} : { stack }),
        ...(route === undefined ? {} : { route }),
        at: options.now().toISOString(),
      });
      const parsed = ClientErrorReport.safeParse(scrubbed);
      if (!parsed.success) return; // the Worker would answer 400: not worth a request

      // The same failure often repeats (a render loop, a failing timer): once is enough. Compared after scrubbing.
      const key = `${parsed.data.name}\n${parsed.data.message}`;
      if (seen.has(key)) return;
      seen.add(key);
      accepted++;

      if (options.dev) {
        (options.log ?? ((m, r) => console.warn(m, r)))(`[error-report] not sent in a dev build or test: ${kind} ${parsed.data.name}`, parsed.data);
        return;
      }
      await send(options.endpoint as string, parsed.data);
    } catch {
      // Reporting must never be the thing that fails.
    }
  }

  async function send(url: string, body: ClientErrorReport): Promise<void> {
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // The abort ends a real fetch; the race also ends the wait for a fetch that ignores the signal.
    const timedOut = new Promise<void>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve();
      }, REPORT_TIMEOUT_MS);
    });
    // Offline, refused, timed out: dropped on purpose (no retry, no queue). The catch also keeps a late rejection from going unhandled.
    const sent = Promise.resolve()
      .then(() =>
        options.fetch(url, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify(body),
          signal: controller?.signal,
          credentials: 'omit',
        }),
      )
      .then(
        () => undefined,
        () => undefined,
      );
    await Promise.race([sent, timedOut]);
    clearTimeout(timer);
  }

  return { report };
}
