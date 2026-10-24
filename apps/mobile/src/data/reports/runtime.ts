/*
 * Problem reports at runtime (ADR 0011): binds the queue (./queue) to the active local store, the HTTP transport the app
 * injects (`setReportTransport`: `src/data` never imports features/account) and the account this device syncs as.
 *
 *   transport  injected in app/_layout.tsx, null until then
 *   user       the account the device syncs as (set by the sync runtime's `startSyncing` / `stopSyncing`); null = guest,
 *              signed out or expired: nothing is sent, and what is queued waits
 *
 * `enqueueReport` stores the report and tries to send at once; `flushReports` is also called after every sync run.
 * Nothing here throws into the UI, and a guest never reaches it (the UI renders no entry point for a guest).
 */
import type { ProblemReport } from '@app/sync-protocol';

import { getRepo } from '../stores';
import { createReportQueue, type FlushResult, type ReportTransport } from './queue';
import { reportShots } from './shots';

const runtime = {
  transport: null as ReportTransport | null,
  user: null as string | null,
};

const queue = createReportQueue(() => getRepo(), reportShots);

const NOTHING: FlushResult = { sent: [], dropped: [], kept: 0 };

/** The app's HTTP client for POST /v1/problem-reports, or null to remove it. */
export function setReportTransport(transport: ReportTransport | null): void {
  runtime.transport = transport;
}

/** The account reports are sent as; null when the device is not syncing as anyone. Called by the sync runtime. */
export function setReportUser(userId: string | null): void {
  runtime.user = userId;
}

/** Sends what is queued for the current account. Never rejects. */
export async function flushReports(): Promise<FlushResult> {
  const { transport, user } = runtime;
  if (transport === null || user === null) return NOTHING;
  try {
    return await queue.flush(user, transport, Date.now());
  } catch {
    return NOTHING;
  }
}

/**
 * Queues `report` for `userId` and tries to send it. `delivered`: the server has it. Otherwise it stays queued (offline,
 * not yet signed in on this device, a limit) and goes out with a later sync. `screenshot` (base64 JPEG, ADR 0011 §4a) is
 * kept beside the queue until the report is sent. Never rejects.
 */
export async function enqueueReport(userId: string, report: ProblemReport, screenshot?: string): Promise<{ delivered: boolean }> {
  try {
    await queue.enqueue(userId, report, screenshot);
  } catch (e) {
    console.warn('[reports] could not queue a report', e instanceof Error ? e.message : String(e));
    return { delivered: false };
  }
  const result = await flushReports();
  return { delivered: result.sent.includes(report.id) };
}

/** Drops every queued report of the active store (sign-out, deleted account). */
export async function clearReports(): Promise<void> {
  try {
    await queue.clear();
  } catch {
    // an unreadable store is reset elsewhere
  }
}

/** Test seam: forgets the transport and the user. */
export function resetReportRuntime(): void {
  runtime.transport = null;
  runtime.user = null;
}
