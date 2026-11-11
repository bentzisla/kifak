/*
 * Which "What's new" entries a learner sees (open item D9). Pure, so it is tested with vitest.
 */
import { compareVersions } from './packs/version';

type Entry = { version: string; items: string[] };

/** The most items the sheet shows at once; a learner back after many versions sees the newest ones. */
export const WHATS_NEW_MAX_ITEMS = 8;
/** Versions listed in Settings. */
export const WHATS_NEW_SETTINGS_VERSIONS = 5;

/**
 * The entries the one-time sheet shows after an update: every entry newer than the last version the learner saw, up
 * to the installed one, newest first. A learner with no recorded version sees only the installed version's entry.
 */
export function pendingWhatsNew<E extends Entry>(entries: readonly E[], lastSeen: string | undefined, appVersion: string): E[] {
  const upTo = entries.filter((e) => compareVersions(e.version, appVersion) <= 0);
  const pending = lastSeen ? upTo.filter((e) => compareVersions(e.version, lastSeen) > 0) : upTo.filter((e) => e.version === appVersion);
  return [...pending].sort((a, b) => compareVersions(b.version, a.version));
}

/** The sheet's lines: the pending entries' items, newest first, at most `max`. */
export function whatsNewItems(entries: readonly Entry[], max = WHATS_NEW_MAX_ITEMS): string[] {
  return entries.flatMap((e) => e.items).slice(0, max);
}
