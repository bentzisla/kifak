import type { LocalContent, RemoteManifest, UnitPack } from './types';

/*
 * How the web app gets the units it does not bundle (store.web.ts). Pure, so it is tested with vitest.
 *
 * The web app bundles Section 0/1 only (`web-course.json`, tools/build-packs/src/app-bundle.ts). It is deployed
 * together with the content packs of the same `pnpm build-content` run (one origin, `/content/`,
 * backend/api/scripts/assemble-public.mjs), and that run's manifest is compiled into the app
 * (`generated/packs/manifest.json`). So the app knows the exact hashed file of every unit and fetches them straight
 * away, in parallel, with no manifest round trip. The files are served immutable, so the browser keeps each unit until
 * its content changes. A unit that cannot be fetched is left out (it reads "soon" on the path until the next load).
 */

/** Where the Worker serves the packs, on the web app's own origin. */
export const WEB_CONTENT_BASE = '/content/';
/** Each unit file gets this long, per attempt, before it counts as failed. */
export const WEB_UNIT_TIMEOUT_MS = 15_000;
/** Attempts per unit file. */
export const WEB_UNIT_ATTEMPTS = 2;

export type FetchLike = (url: string, init?: { signal?: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

/** The units the web app fetches: those of the manifest, in course order, that the bundle does not have. */
export function unitsToFetch(manifest: Pick<RemoteManifest, 'order' | 'units'>, bundledUnitIds: readonly string[]): string[] {
  const bundled = new Set(bundledUnitIds);
  return manifest.order.filter((id) => !bundled.has(id) && manifest.units[id] !== undefined);
}

async function fetchJson(fetchFn: FetchLike, url: string, timeoutMs: number): Promise<unknown> {
  const controller = typeof AbortController === 'function' ? new AbortController() : undefined;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : undefined;
  try {
    const res = await fetchFn(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}

export interface WebFetchOptions {
  manifest: Pick<RemoteManifest, 'order' | 'units' | 'schemaVersion'>;
  bundledUnitIds: readonly string[];
  fetch: FetchLike;
  base?: string;
  timeoutMs?: number;
  attempts?: number;
}

/** What `loadLocalPacks` returns on web, plus the size of each unit file that arrived (the web "inventory"). */
export interface WebContent {
  local: LocalContent;
  inventory: Record<string, number>;
}

/** Fetches every unit the bundle leaves out, in parallel. Never throws: a unit that fails is named in `problems`. */
export async function fetchWebUnits(opts: WebFetchOptions): Promise<WebContent> {
  const base = opts.base ?? WEB_CONTENT_BASE;
  const timeoutMs = opts.timeoutMs ?? WEB_UNIT_TIMEOUT_MS;
  const attempts = Math.max(1, opts.attempts ?? WEB_UNIT_ATTEMPTS);
  const problems: string[] = [];
  const inventory: Record<string, number> = {};
  const ids = unitsToFetch(opts.manifest, opts.bundledUnitIds);
  const packs = await Promise.all(
    ids.map(async (id): Promise<UnitPack | undefined> => {
      const entry = opts.manifest.units[id]!;
      let last: unknown;
      for (let i = 0; i < attempts; i++) {
        try {
          const pack = (await fetchJson(opts.fetch, base + entry.file, timeoutMs)) as UnitPack;
          inventory[id] = entry.size;
          return pack;
        } catch (e) {
          last = e;
        }
      }
      problems.push(`unit ${id}: ${last instanceof Error ? last.message : String(last)}`);
      return undefined;
    }),
  );
  // Shape and version checks are `assembleCourseWithReport`'s (applyPacks), as for downloaded packs.
  const units = packs.filter((p): p is UnitPack => p !== undefined);
  return { local: { units, schemaVersion: opts.manifest.schemaVersion, applied: null, clipKeys: new Set(), problems }, inventory };
}
