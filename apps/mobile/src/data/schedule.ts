import { SCHEDULE_VERSION } from '@app/core';

import { lexicon } from './content';
import { rebuildCaches, type ImportanceLexicon } from './sync/rebuild';
import type { ProgressRepo } from './types';

/** Device-local: the `SCHEDULE_VERSION` the cards were last rebuilt for. Absent = never (before 1.10.84). */
export const SCHEDULE_VERSION_KEY = 'schedule_version';

/**
 * Rebuilds the caches from the event log once after an update that replays it differently (`SCHEDULE_VERSION`), so the
 * cards on this device follow the new rules too (bug hunt 2026-11-29: the legacy `hard` of `LEGACY_HARD_BEFORE`). Run
 * after `ensureBaseline`: progress that exists only in the caches is in the log by then. True when it rebuilt.
 */
export async function rescheduleIfOutdated(repo: ProgressRepo, input: { lexicon: ImportanceLexicon } = { lexicon }): Promise<boolean> {
  const stored = Number((await repo.getKv(SCHEDULE_VERSION_KEY)) ?? '0');
  if (Number.isFinite(stored) && stored >= SCHEDULE_VERSION) return false;
  await rebuildCaches(repo, input);
  await repo.setKv(SCHEDULE_VERSION_KEY, String(SCHEDULE_VERSION));
  return true;
}
