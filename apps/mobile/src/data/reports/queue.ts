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
 *   shots     a report's screenshot (ADR 0011 §4a) is not in the kv value: it is kept by `ReportShots` (files on the
 *             phone, memory on the web) under the report's id, attached when the report is sent, and deleted with the
 *             entry (sent, refused, dropped as the oldest, cleared). Screenshots the queue no longer names are pruned at
 *             every flush. A report whose screenshot is refused (400 / 413: a Worker from before screenshots answers 413
 *             to the larger body) is sent again at once without it, so the report itself is never lost to its picture
 *
 * Nothing here logs the content of a report (it is the learner's text): only that one was dropped, and why.
 */
import { ProblemReport } from '@app/sync-protocol';

import { noReportShots, type ReportShots } from './shotsTypes';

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

/**
 * POST /v1/problem-reports, already authenticated. Resolves on a 200 (also a duplicate, and also when the server stored the
 * report without its screenshot), throws a `ReportTransportError` otherwise.
 */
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

/** The report as kept in the kv: never with its screenshot (that is in `ReportShots`). */
function withoutScreenshot(report: ProblemReport): ProblemReport {
  if (report.screenshot === undefined) return report;
  const { screenshot: _shot, ...rest } = report;
  return rest;
}

export function createReportQueue(kv: () => ReportKv, shots: ReportShots = noReportShots) {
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

  /**
   * Queues `report` for `userId`, with `screenshot` (base64 JPEG) if given. The screenshot is kept first, so a flush never
   * finds the entry without it; if the entry cannot be written, the screenshot is deleted again.
   */
  const enqueue = (userId: string, report: ProblemReport, screenshot?: string): Promise<void> =>
    exclusively(async () => {
      const stored = await read();
      const reports = stored !== null && stored.userId === userId ? stored.reports : [];
      if (reports.some((r) => r.id === report.id)) return;
      // Another account's queue is replaced: its screenshots go with it.
      if (stored !== null && stored.userId !== userId) await shots.prune(stored.userId, new Set());
      const kept = screenshot !== undefined && screenshot !== '' ? await shots.save(userId, report.id, screenshot) : false;
      const next = [...reports, withoutScreenshot(report)];
      const overflow = next.slice(0, Math.max(0, next.length - MAX_QUEUED_REPORTS));
      try {
        await write({ userId, reports: next.slice(-MAX_QUEUED_REPORTS) });
      } catch (e) {
        if (kept) await shots.remove(userId, [report.id]);
        throw e;
      }
      if (overflow.length > 0) await shots.remove(userId, overflow.map((r) => r.id));
    });

  const remove = (userId: string, ids: readonly string[]): Promise<void> =>
    exclusively(async () => {
      const stored = await read();
      if (stored === null || stored.userId !== userId) return;
      const gone = new Set(ids);
      await write({ userId, reports: stored.reports.filter((r) => !gone.has(r.id)) });
      await shots.remove(userId, ids);
    });

  const clear = (): Promise<void> =>
    exclusively(async () => {
      const stored = await read();
      await write(null).catch(() => undefined);
      if (stored !== null) await shots.prune(stored.userId, new Set());
    });

  /** The reports of `userId`, after deleting the screenshots that belong to none of them. */
  const pendingOf = (userId: string): Promise<ProblemReport[]> =>
    exclusively(async () => {
      const stored = await read();
      const reports = stored !== null && stored.userId === userId ? stored.reports : [];
      await shots.prune(userId, new Set(reports.map((r) => r.id)));
      return reports;
    });

  /** Sends `report` with its kept screenshot, if any; a refused screenshot (400 / 413) is dropped and the report sent again without it. */
  async function sendOne(userId: string, report: ProblemReport, transport: ReportTransport, log: (message: string) => void): Promise<void> {
    const screenshot = await shots.load(userId, report.id);
    if (screenshot === null) return transport.send(report, { userId });
    try {
      await transport.send({ ...report, screenshot }, { userId });
    } catch (e) {
      if (!(e instanceof ReportTransportError) || e.kind !== 'rejected') throw e;
      log('[reports] a screenshot was refused by the server; the report is sent without it');
      await transport.send(report, { userId });
    }
  }

  async function flushOnce(userId: string, transport: ReportTransport, now: number, log: (message: string) => void): Promise<FlushResult> {
    const result: FlushResult = { sent: [], dropped: [], kept: 0 };
    const pending = await pendingOf(userId);
    result.kept = pending.length;
    if (pending.length === 0 || now < blockedUntil) return result;
    for (const report of pending) {
      try {
        await sendOne(userId, report, transport, log);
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
