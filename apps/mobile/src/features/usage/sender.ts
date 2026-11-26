/*
 * Sends the anonymous usage batch (ADR 0029 §2). Pure: the endpoint, fetch, clock and the store are passed in by
 * `usage.ts`, so the rules below are unit-tested with a fake fetch. The Worker side is backend/api/src/routes/usage.ts.
 *
 * What is sent is exactly `UsageBatch` (packages/sync-protocol/src/usage.ts): the store's random analytics id, the app
 * version, the platform, the content schema version, and the finished days of the usage log. Nothing else is read: no
 * account, no token (the request carries no Authorization header and no cookies), no progress.
 *
 * Rules: at most one attempt per local day in one app run; only days that are over are sent; a day that was delivered
 * leaves the device log; a batch the server refuses as malformed (400, 413) is dropped rather than retried for ever;
 * any other failure keeps the days for the next attempt (they expire on the device after a week); one POST with a 10 s
 * timeout; every failure is swallowed. Without an endpoint, in a dev build or a test, or with the switch off, nothing
 * is sent.
 */
import type { LocalDay } from '@app/core';
import { UsageBatch } from '@app/sync-protocol';

import { forgetUsageDays, pendingUsage } from '@/data/usage';
import type { ProgressRepo } from '@/data/types';

export const USAGE_TIMEOUT_MS = 10_000;

type FetchInit = { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal; credentials?: 'omit' };
export type UsageFetch = (url: string, init: FetchInit) => Promise<{ status: number }>;

export type UsageSenderOptions = {
  /** Full URL (or same-origin path on web) to POST to; null = no backend, do nothing. */
  endpoint: string | null;
  appVersion: string;
  platform: UsageBatch['platform'];
  contentSchemaVersion: number;
  /** True in dev builds and tests: nothing is sent. */
  dev: boolean;
  fetch: UsageFetch;
  /** The device's local day now. */
  today: () => LocalDay;
  /** The active store's repo. */
  repo: () => ProgressRepo;
};

export type UsageSendResult = 'off' | 'nothing' | 'sent' | 'dropped' | 'failed' | 'skipped';

export function createUsageSender(options: UsageSenderOptions) {
  let attemptedOn: LocalDay | undefined;
  let running = false;

  /** Whether this build sends at all. */
  const available = (): boolean => options.endpoint !== null && !options.dev;

  /** Resolves with what happened; never rejects. */
  async function sendDue(): Promise<UsageSendResult> {
    if (!available()) return 'off';
    const today = options.today();
    if (running || attemptedOn === today) return 'skipped';
    running = true;
    try {
      const repo = options.repo();
      const pending = await pendingUsage(repo, today);
      if (!pending) return 'nothing';
      attemptedOn = today;
      const days = pending.days.map((d) => d.day);
      const batch = UsageBatch.safeParse({
        analyticsId: pending.analyticsId,
        appVersion: options.appVersion,
        platform: options.platform,
        contentSchemaVersion: options.contentSchemaVersion,
        days: pending.days,
      });
      if (!batch.success) {
        // The Worker would answer 400 every time: not worth a request, and not worth keeping.
        await forgetUsageDays(repo, days);
        return 'dropped';
      }
      const status = await post(options.endpoint as string, batch.data);
      if (status !== undefined && status >= 200 && status < 300) {
        await forgetUsageDays(repo, days);
        return 'sent';
      }
      if (status === 400 || status === 413) {
        await forgetUsageDays(repo, days);
        return 'dropped';
      }
      return 'failed';
    } catch {
      return 'failed';
    } finally {
      running = false;
    }
  }

  /** The response status, or undefined when the request failed or timed out. */
  async function post(url: string, body: UsageBatch): Promise<number | undefined> {
    const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timedOut = new Promise<undefined>((resolve) => {
      timer = setTimeout(() => {
        controller?.abort();
        resolve(undefined);
      }, USAGE_TIMEOUT_MS);
    });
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
        (res) => (typeof res?.status === 'number' ? res.status : undefined),
        () => undefined,
      );
    try {
      return await Promise.race([sent, timedOut]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  return { available, sendDue };
}
