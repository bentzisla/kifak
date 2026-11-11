import manifestJson from '../../../../../generated/packs/manifest.json';
import { bundledUnitIds } from '../content';
import type { LocalContent, RemoteManifest, UpdateOptions, UpdateSummary } from './types';
import { fetchWebUnits, type WebContent } from './webContent';

/**
 * The web content store. Same API as store.native.ts. The web app is built together with the content it serves (one
 * origin, ADR 0007 §4/§5): it bundles Section 0/1 and `loadLocalPacks` fetches every later unit of the same build
 * from `/content/` (webContent.ts). Nothing is downloaded to keep: the browser's HTTP cache holds the unit files, and
 * there is nothing to update or remove.
 */

let loading: Promise<WebContent> | undefined;

function load(): Promise<WebContent> {
  if (!loading) {
    const fetchFn = typeof fetch === 'function' ? fetch : undefined;
    loading = fetchFn
      ? fetchWebUnits({ manifest: manifestJson as unknown as RemoteManifest, bundledUnitIds, fetch: fetchFn })
      : Promise.resolve({ local: { units: [], applied: null, clipKeys: new Set<string>(), problems: [] }, inventory: {} });
    // A load that missed units is not kept, so the next boot tries them again.
    void loading.then((c) => {
      if (c.local.problems.length > 0) loading = undefined;
    });
  }
  return loading;
}

export async function loadLocalPacks(): Promise<LocalContent> {
  return (await load()).local;
}

export async function updatePacks(_options?: UpdateOptions): Promise<UpdateSummary> {
  return { status: 'skipped', error: 'disabled', message: 'the web app always ships its own content', downloaded: [], downloadedBytes: 0, units: [], removed: 0 };
}

/** Is downloading configured? Never on web: the app is built together with the content it serves. */
export function contentDownloadsEnabled(): boolean {
  return false;
}

/** Bytes of each unit fetched from the build's own packs, so they count as on the device. */
export async function contentInventory(): Promise<Record<string, number>> {
  return { ...(await load()).inventory };
}

/** Deletes a downloaded unit: there is none on web. */
export async function removeUnit(_unitId: string): Promise<boolean> {
  return false;
}

/** A downloaded clip's `file://` URI, or undefined (always, on web: the clips are bundled). */
export function localClipUri(_key: string): string | undefined {
  return undefined;
}
