import { applyPacks } from '../content';
import type { AssembleReport } from './assemble';
import { setAppliedContentVersion } from './contentVersion';
import { loadLocalPacks, removeUnit, updatePacks } from './store';
import type { UpdateOptions, UpdateSummary } from './types';

/*
 * Startup wiring of the downloaded content. The store/layout calls these (not wired yet):
 *
 *   await bootContent();                 // before the first screen needs `course` (reads local files only, fast)
 *   void refreshContentInBackground();   // after the first render; needs the network, safe without it
 *
 * Neither throws and neither needs a network. Without an `apiBaseUrl`, on web, or with nothing downloaded, the app
 * keeps running on the bundled content exactly as before.
 * Downloaded packs built for an older app than the running one are not applied (`loadLocal`, version.ts): the bundle is
 * newer, so `applied` is false and `currentContentVersion()` is the bundle's.
 */

export interface BootResult {
  /** Downloaded packs were found and the course was rebuilt from them. */
  applied: boolean;
  /** Packs that were found but not used (version too new, wrong shape), and why. */
  ignored: AssembleReport['ignored'];
  /** Why the downloaded content as a whole was skipped (missing or corrupt files). */
  problems: string[];
}

/** Reads the downloaded content from disk and rebuilds `course` / `lexicon` from the bundle plus the packs. */
export async function bootContent(): Promise<BootResult> {
  try {
    const local = await loadLocalPacks();
    // Also with nothing downloaded: after a rollback to the bundled content this puts the bundle back.
    const report = applyPacks(local);
    const applied = report.used.core || report.used.lexicon || report.used.units.length > 0;
    setAppliedContentVersion(applied ? local.applied?.contentVersion : undefined);
    for (const { pack, reason } of report.ignored) console.warn(`[content] ignoring downloaded ${pack}: ${reason}`);
    return { applied, ignored: report.ignored, problems: local.problems };
  } catch (e) {
    console.warn(`[content] could not use the downloaded content: ${e instanceof Error ? e.message : String(e)}`);
    return { applied: false, ignored: [], problems: [String(e)] };
  }
}

/**
 * `updatePacks(options)`, then, if something changed, reload and apply it (`onContentChanged` listeners run).
 * Resolves with the update summary; never throws.
 */
export async function refreshContentInBackground(options?: UpdateOptions): Promise<UpdateSummary> {
  const summary = await updatePacks(options);
  if (summary.status === 'updated') await bootContent();
  return summary;
}

/**
 * Deletes a downloaded unit (`removeUnit`) and, if something was deleted, reloads and applies the content, so the
 * unit is served from the bundle again or leaves the course (`onContentChanged` listeners run). Never throws.
 */
export async function removeContentUnit(unitId: string): Promise<boolean> {
  const removed = await removeUnit(unitId);
  if (removed) await bootContent();
  return removed;
}
