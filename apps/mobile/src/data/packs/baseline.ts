import manifestJson from '../../../../../generated/packs/manifest.json';
import { bundledUnitIds } from '../content';
import { baselineFromManifest, parseRemoteManifest } from './manifest';
import type { SlotState } from './types';

/**
 * The bundled content described as pack slots. `generated/packs/manifest.json` is written by the same
 * `pnpm build-content` run as `generated/content/course.json`, so its hashes are those of the bundled core, lexicon
 * and units (and of their bundled audio). The store diffs the server's manifest against this, so a first launch
 * with content identical to the bundle downloads nothing. Only the units the bundled course really contains count:
 * once the bundle shrinks, the others are downloads.
 *
 * If the manifest is unreadable the baseline is empty: everything then counts as different (more downloads, never wrong content).
 */
export function bundledSlots(): SlotState {
  const parsed = parseRemoteManifest(manifestJson);
  return parsed.ok ? baselineFromManifest(parsed.value, bundledUnitIds) : { units: {}, audio: {} };
}
