/*
 * The device side of the anonymous usage data (ADR 0029 §2-§4): the learner's switch, the random analytics id and the
 * usage log of the last days, all in the active store's key/value table (device-only, never synced, never in an event).
 *
 * - Nothing is noted unless this build can send (`configureUsage`, set in the root layout: a release build with a
 *   backend) AND the switch is on. Turning the switch off deletes the log and the analytics id at once ("off means
 *   nothing is sent and nothing queued"); turning it on again starts with a new id.
 * - `resetAll` of the store deletes all three keys, so "reset progress" and removing an account's data from the device
 *   make a new id too. The switch itself survives a reset (`resetKeepingUsageConsent`): a learner who said no is not
 *   opted in again by clearing their progress.
 * - Noting never throws and never blocks a session: it runs after the session is saved and swallows every failure.
 *
 * What the log may hold is decided by core's `recordUsage`: lesson ids, exercise kind names and numbers.
 */
import { finishedUsageDays, parseUsageLog, recordUsage, withoutUsageDays, type LocalDay, type UsageDayReport, type UsageEntry, type UsageLog } from '@app/core';

import { platformRandomBytes, type RandomBytes } from './ids';
import type { ProgressRepo } from './types';

/** `kv` keys. */
export const USAGE_CONSENT_KEY = 'usage_consent';
export const ANALYTICS_ID_KEY = 'analytics_id';
export const USAGE_LOG_KEY = 'usage_log';

let available = false;

/** Whether this build sends usage data at all (a release build with a backend). False until the root layout says so. */
export function configureUsage(opts: { available: boolean }): void {
  available = opts.available;
}

export const usageAvailable = (): boolean => available;

/** On unless the learner turned it off (ADR 0029 §4: on by default). */
export function parseUsageConsent(raw: string | null): boolean {
  return raw !== '0';
}

export async function loadUsageConsent(r: Pick<ProgressRepo, 'getKv'>): Promise<boolean> {
  return parseUsageConsent(await r.getKv(USAGE_CONSENT_KEY));
}

/** Saves the switch. Off also deletes what was noted and the analytics id, so nothing is left to send or to link. */
export async function saveUsageConsent(r: ProgressRepo, on: boolean): Promise<void> {
  await r.transaction(async () => {
    await r.setKv(USAGE_CONSENT_KEY, on ? '1' : '0');
    if (!on) {
      await r.setKv(USAGE_LOG_KEY, '{}');
      await r.setKv(ANALYTICS_ID_KEY, '');
    }
  });
}

/** `resetAll`, with the learner's "off" kept (everything else of the usage data goes: the log and the id). */
export async function resetKeepingUsageConsent(r: ProgressRepo): Promise<void> {
  const on = await loadUsageConsent(r).catch(() => true);
  await r.resetAll();
  if (!on) await r.setKv(USAGE_CONSENT_KEY, '0');
}

function parseLog(raw: string | null): UsageLog {
  if (raw === null) return {};
  try {
    return parseUsageLog(JSON.parse(raw));
  } catch {
    return {};
  }
}

export async function loadUsageLog(r: Pick<ProgressRepo, 'getKv'>): Promise<UsageLog> {
  return parseLog(await r.getKv(USAGE_LOG_KEY));
}

/**
 * Notes one thing that happened on `day` (a finished lesson, a lesson that was left, a review). Does nothing when the
 * build cannot send or the switch is off. Never rejects.
 */
export async function noteUsage(r: ProgressRepo, day: LocalDay, entry: UsageEntry, goalMet: boolean): Promise<void> {
  if (!available) return;
  try {
    await r.transaction(async () => {
      if (!(await loadUsageConsent(r))) return;
      await r.setKv(USAGE_LOG_KEY, JSON.stringify(recordUsage(await loadUsageLog(r), day, entry, goalMet)));
    });
  } catch (e) {
    console.warn('[usage] not noted', e);
  }
}

const ID = /^[0-9a-f]{32}$/;

/** 128 random bits as lowercase hex: no time, no device or account data in it. */
export function newAnalyticsId(random: RandomBytes = platformRandomBytes): string {
  return Array.from(random(16), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** What the next batch would send: the store's analytics id (made now if there is none) and its finished days. Null when there is nothing to send or the switch is off. */
export async function pendingUsage(r: ProgressRepo, today: LocalDay, random: RandomBytes = platformRandomBytes): Promise<{ analyticsId: string; days: UsageDayReport[] } | null> {
  return r.transaction(async () => {
    if (!(await loadUsageConsent(r))) return null;
    const days = finishedUsageDays(await loadUsageLog(r), today);
    if (days.length === 0) return null;
    let analyticsId = (await r.getKv(ANALYTICS_ID_KEY)) ?? '';
    if (!ID.test(analyticsId)) {
      analyticsId = newAnalyticsId(random);
      await r.setKv(ANALYTICS_ID_KEY, analyticsId);
    }
    return { analyticsId, days };
  });
}

/** Removes delivered (or undeliverable) days from the log. */
export async function forgetUsageDays(r: ProgressRepo, days: readonly LocalDay[]): Promise<void> {
  await r.transaction(async () => {
    await r.setKv(USAGE_LOG_KEY, JSON.stringify(withoutUsageDays(await loadUsageLog(r), days)));
  });
}
