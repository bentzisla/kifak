/*
 * Whether to offer the learner a newer Android build (the update channel in backend/api/src/routes/appRelease.ts).
 * Pure: the prompt passes the installed version, the server's answer, the stored "later" and the time in, so this runs
 * in unit tests without React Native or Expo.
 */
import { AndroidRelease, ANDROID_LATEST_PATH, versionCodeOf } from '@app/sync-protocol';

/** `kv` key of the last "later" (device-only, never synced). */
export const UPDATE_SNOOZE_KEY = 'update_snooze';

/** After "later", the same version is offered again once this much time has passed. */
export const SNOOZE_MS = 3 * 24 * 60 * 60 * 1000;
/** The app asks the server at most this often (on start and when it comes back to the foreground). */
export const CHECK_INTERVAL_MS = 6 * 60 * 60 * 1000;

/** The learner's last "later": which versionCode and when (ms since the epoch). */
export type Snooze = { versionCode: number; atMs: number };

export function parseSnooze(raw: string | null): Snooze | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as unknown;
    if (typeof v !== 'object' || v === null) return null;
    const { versionCode, atMs } = v as Record<string, unknown>;
    return typeof versionCode === 'number' && typeof atMs === 'number' ? { versionCode, atMs } : null;
  } catch {
    return null;
  }
}

/** The release to offer, or null: only a strictly newer build, and not while a "later" for it (or a newer one) is fresh. */
export function updateToOffer(installedVersion: string, release: AndroidRelease | null, snooze: Snooze | null, nowMs: number): AndroidRelease | null {
  const installed = versionCodeOf(installedVersion);
  if (!release || installed === null || release.versionCode <= installed) return null;
  if (snooze && snooze.versionCode >= release.versionCode && nowMs - snooze.atMs < SNOOZE_MS) return null;
  return release;
}

/** The newest published release, or null on any failure (no network, nothing published, a reply that does not parse). */
export async function fetchLatestRelease(baseUrl: string, fetchFn: typeof fetch): Promise<AndroidRelease | null> {
  if (!baseUrl) return null;
  try {
    const res = await fetchFn(`${baseUrl}${ANDROID_LATEST_PATH}`, { headers: { Accept: 'application/json' } });
    if (!res.ok) return null;
    const parsed = AndroidRelease.safeParse(await res.json());
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** "104.9 MB" style, for the prompt. */
export const megabytes = (bytes: number) => `${(bytes / 1_000_000).toFixed(0)} MB`;
