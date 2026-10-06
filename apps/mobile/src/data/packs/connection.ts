/*
 * The network rule of the automatic content downloads (docs/screens/offline-storage.md §4, §5): downloads run on
 * Wi-Fi or ethernet; on mobile data (or any connection that is not known to be unmetered) only when the learner
 * allowed it, and offline never. Pure; `network.ts` reads the device's connection.
 */

export type Connection = 'offline' | 'unmetered' | 'metered';

export type DownloadGate = { ok: true } | { ok: false; reason: 'network' | 'wifi' };

/**
 * May a download start now? `force` is the learner's own tap on "download now" (they confirmed the data use): it
 * overrides the cellular preference, never being offline.
 */
export function downloadGate(connection: Connection, opts: { allowCellular: boolean; force?: boolean }): DownloadGate {
  if (connection === 'offline') return { ok: false, reason: 'network' };
  if (connection === 'metered' && !opts.allowCellular && !opts.force) return { ok: false, reason: 'wifi' };
  return { ok: true };
}
