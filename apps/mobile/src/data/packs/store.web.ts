import type { LocalContent, UpdateOptions, UpdateSummary } from './types';

/**
 * Web has no content store. The deployed web app is built together with the content it serves (one origin, ADR 0007
 * §5), so it always ships the current bundled content and has nothing to download or keep. Same API as
 * store.native.ts; every function is a no-op.
 */

export async function loadLocalPacks(): Promise<LocalContent> {
  return { units: [], applied: null, clipKeys: new Set(), problems: [] };
}

export async function updatePacks(_options?: UpdateOptions): Promise<UpdateSummary> {
  return { status: 'skipped', error: 'disabled', message: 'the web app always ships its own content', downloaded: [], downloadedBytes: 0, units: [], removed: 0 };
}

/** Is downloading configured? Never on web: the app is built together with the content it serves. */
export function contentDownloadsEnabled(): boolean {
  return false;
}

/** Bytes of each downloaded unit: nothing is downloaded on web. */
export async function contentInventory(): Promise<Record<string, number>> {
  return {};
}

/** Deletes a downloaded unit: there is none on web. */
export async function removeUnit(_unitId: string): Promise<boolean> {
  return false;
}

/** A downloaded clip's `file://` URI, or undefined (always, on web: the clips are bundled). */
export function localClipUri(_key: string): string | undefined {
  return undefined;
}
