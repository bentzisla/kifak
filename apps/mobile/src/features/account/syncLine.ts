/*
 * The words of the sync line (docs/screens/account.md §3.3, §4, §6). Pure: the clock comes in as an argument, so the
 * boundaries are unit-tested. No Arabic, no personal data.
 */
import { copy } from './copy';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * "Ago" in Hebrew, as `common.ago.*` of the copy table: `עכשיו` under a minute (and when the clock of the device is
 * behind `then`), `לפני דקה` / `לפני {n} דק'`, `לפני שעה` / `לפני שעתיים` / `לפני {n} שעות`, `לפני יום` / `לפני יומיים` /
 * `לפני {n} ימים`. `then` and `now` are milliseconds since the epoch.
 */
export function agoHe(then: number, now: number): string {
  const ms = now - then;
  if (!Number.isFinite(ms) || ms < MINUTE) return 'עכשיו';
  if (ms < HOUR) {
    const n = Math.floor(ms / MINUTE);
    return n === 1 ? 'לפני דקה' : `לפני ${n} דק'`;
  }
  if (ms < DAY) {
    const n = Math.floor(ms / HOUR);
    return n === 1 ? 'לפני שעה' : n === 2 ? 'לפני שעתיים' : `לפני ${n} שעות`;
  }
  const n = Math.floor(ms / DAY);
  return n === 1 ? 'לפני יום' : n === 2 ? 'לפני יומיים' : `לפני ${n} ימים`;
}

/** "Synced 3 min ago", or "not synced yet". An unreadable time counts as none. */
export function syncedText(lastSyncAt: string | null, now: number): string {
  const at = lastSyncAt === null ? NaN : Date.parse(lastSyncAt);
  return Number.isFinite(at) ? copy.sync.last(agoHe(at, now)) : copy.sync.never;
}

export type SyncLineInput = {
  /** `syncStatus` of the store. */
  status: 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'upgrade';
  lastSyncAt: string | null;
  /** Milliseconds since the epoch. */
  now: number;
  /** The device is online by the best guess of `useOnline()`. */
  online: boolean;
  /** The learner's own "sync now" just ended without success. */
  manualFailed: boolean;
};

/**
 * The line of the sync card. A sync that runs on its own and fails shows nothing but an older "synced" time (plan §3.3):
 * only the learner's own tap gets a failure line, and it is neutral. Being offline is a state, not an error.
 */
export function syncLine({ status, lastSyncAt, now, online, manualFailed }: SyncLineInput): { text: string; neutral: boolean } {
  if (status === 'syncing') return { text: copy.sync.syncing, neutral: false };
  if (status === 'upgrade') return { text: copy.sync.upgrade, neutral: true };
  if (manualFailed) return { text: copy.sync.failed, neutral: true };
  if (!online || status === 'offline') return { text: `${syncedText(lastSyncAt, now)}. ${copy.sync.offline}`, neutral: true };
  return { text: syncedText(lastSyncAt, now), neutral: false };
}

/** "2 activities are waiting to sync", or null when nothing is. */
/** Events the server refused for good (audit DATA-04): they are only on this device. */
export function rejectedText(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count === 1 ? copy.sync.rejectedOne : copy.sync.rejectedMany(count);
}

export function pendingText(count: number): string | null {
  if (!Number.isFinite(count) || count <= 0) return null;
  return count === 1 ? copy.sync.pendingOne : copy.sync.pendingMany(count);
}
