/*
 * The queue of problem reports (ADR 0011 §6). A report made without a connection waits here and is sent on the next
 * sync (and right after it is made, when there is a connection). Pure: the key/value store and the transport come in,
 * so the rules below run in unit tests with a Map and a fake transport.
 *
 *   storage   one JSON value in the kv of the ACTIVE local store (`kv()` is asked on every call, so a switch of store is
 *             followed); `{ userId, reports }`. Reports belong to the account that made them: another account never
 *             reads or sends them, and `clear()` (sign-out, deleted account) drops them
 *   size      at most 20; the oldest is dropped
 *   flush     oldest first, one at a time, per the rules of `ReportFailure` below; never throws
 *
 * Nothing here logs the content of a report (it is the learner's text): only that one was dropped, and why.
 */
import { ProblemReport } from '@app/sync-protocol';

export const REPORT_QUEUE_KEY = 'problem_report_queue';
export const MAX_QUEUED_REPORTS = 20;
/** After a 429 without a usable `Retry-After`: the Worker's per-minute window. */
export const REPORT_DEFAULT_WAIT_MS = 60_000;
/** A `Retry-After` is clamped into this range (a daily cap says "tomorrow", but a trigger costs nothing). */
export const REPORT_MIN_WAIT_MS = 1_000;
export const REPORT_MAX_WAIT_MS = 10 * 60_000;

/**
 * What the server (or the network) said, as the queue needs it:
 * - `rejected` 400 / 413: it will never be accepted: removed;
 * - `rate_limited` 429 (`rate_limited` or `report_limit`): kept, nothing more is sent until the `Retry-After` has passed;
 * - `offline`, `unauthorized` 401, `not_found` 404 (a Worker without the route yet), `error` (5xx and the rest): kept for later.
 */
export type ReportFailure = 'offline' | 'unauthorized' | 'rate_limited' | 'rejected' | 'not_found' | 'error';

export class ReportTransportError extends Error {
  constructor(
    readonly kind: ReportFailure,
    readonly retryAfterMs: number | null = null,
  ) {
    super(`report:${kind}`);
    this.name = 'ReportTransportError';
  }
}

/** POST /v1/problem-reports, already authenticated. Resolves on a 200 (also a duplicate), throws a `ReportTransportError` otherwise. */
export interface ReportTransport {
  /** `userId`: the account the report belongs to; the HTTP client refuses to send it with another account's session. */
  send(report: ProblemReport, ctx: { userId: string }): Promise<void>;
}

export type ReportKv = {
  getKv(key: string): Promise<string | null>;
  setKv(key: string, value: string): Promise<void>;
};

export type FlushResult = {
  /** Ids the server accepted. */
  sent: string[];
  /** Ids removed because the server will never accept them. */
  dropped: string[];
  /** Reports of this account still waiting. */
  kept: number;
  /** Why the run stopped early, if it did. */
  stoppedBy?: ReportFailure;
};

type Stored = { userId: string; reports: ProblemReport[] };

export function createReportQueue(kv: () => ReportKv) {
  /** Reads and writes of the stored value, one after the other. A network call never happens inside it. */
  let lock: Promise<unknown> = Promise.resolve();
  const exclusively = <T>(task: () => Promise<T>): Promise<T> => {
    const run = lock.then(task, task);
    lock = run.catch(() => undefined);
    return run;
  };
  let flushTail: Promise<unknown> = Promise.resolve();
  /** The server said "not yet" (429): no request before this time (ms). */
  let blockedUntil = 0;

  async function read(): Promise<Stored | null> {
    let raw: string | null;
    try {
      raw = await kv().getKv(REPORT_QUEUE_KEY);
    } catch {
      return null;
    }
    if (!raw) return null;
    try {
      const value = JSON.parse(raw) as { userId?: unknown; reports?: unknown };
      if (typeof value.userId !== 'string' || value.userId === '' || !Array.isArray(value.reports)) return null;
      const reports: ProblemReport[] = [];
      for (const item of value.reports) {
        const parsed = ProblemReport.safeParse(item);
        if (parsed.success) reports.push(parsed.data);
      }
      return { userId: value.userId, reports };
    } catch {
      return null;
    }
  }

  const write = async (stored: Stored | null): Promise<void> => kv().setKv(REPORT_QUEUE_KEY, stored === null ? '' : JSON.stringify(stored));

  /** The reports of `userId`, oldest first. */
  const list = (userId: string): Promise<ProblemReport[]> =>
    exclusively(async () => {
      const stored = await read();
      return stored !== null && stored.userId === userId ? stored.reports : [];
    });

  const enqueue = (userId: string, report: ProblemReport): Promise<void> =>
    exclusively(async () => {
      const stored = await read();
      const reports = stored !== null && stored.userId === userId ? stored.reports : [];
      if (reports.some((r) => r.id === report.id)) return;
      await write({ userId, reports: [...reports, report].slice(-MAX_QUEUED_REPORTS) });
    });

  const remove = (userId: string, ids: readonly string[]): Promise<void> =>
    exclusively(async () => {
      const stored = await read();
      if (stored === null || stored.userId !== userId) return;
      const gone = new Set(ids);
      await write({ userId, reports: stored.reports.filter((r) => !gone.has(r.id)) });
    });

  const clear = (): Promise<void> => exclusively(() => write(null).catch(() => undefined));

  async function flushOnce(userId: string, transport: ReportTransport, now: number, log: (message: string) => void): Promise<FlushResult> {
    const result: FlushResult = { sent: [], dropped: [], kept: 0 };
    const pending = await list(userId);
    result.kept = pending.length;
    if (pending.length === 0 || now < blockedUntil) return result;
    for (const report of pending) {
      try {
        await transport.send(report, { userId });
        result.sent.push(report.id);
        result.kept -= 1;
        await remove(userId, [report.id]);
      } catch (e) {
        const failure = e instanceof ReportTransportError ? e : new ReportTransportError('error');
        if (failure.kind === 'rejected') {
          log(`[reports] a report was refused by the server and dropped (${report.source}, ${report.reason})`);
          result.dropped.push(report.id);
          result.kept -= 1;
          await remove(userId, [report.id]);
          continue;
        }
        if (failure.kind === 'rate_limited') {
          const wait = failure.retryAfterMs ?? REPORT_DEFAULT_WAIT_MS;
          blockedUntil = now + Math.min(REPORT_MAX_WAIT_MS, Math.max(REPORT_MIN_WAIT_MS, wait));
        }
        result.stoppedBy = failure.kind;
        break; // the next ones would meet the same answer
      }
    }
    return result;
  }

  /**
   * Sends the reports of `userId`, oldest first. Calls are served one after the other, so a report is never sent twice
   * by two flushes. Reports of another account are dropped, they can never be sent from here. Never rejects.
   */
  function flush(
    userId: string,
    transport: ReportTransport,
    now: number,
    log: (message: string) => void = (m) => console.warn(m),
  ): Promise<FlushResult> {
    const run = flushTail.then(async () => {
      try {
        const stored = await exclusively(read);
        if (stored !== null && stored.userId !== userId) await clear();
        return await flushOnce(userId, transport, now, log);
      } catch (e) {
        return { sent: [], dropped: [], kept: 0, stoppedBy: 'error' } satisfies FlushResult;
      }
    });
    flushTail = run;
    return run;
  }

  return { list, enqueue, flush, clear };
}
