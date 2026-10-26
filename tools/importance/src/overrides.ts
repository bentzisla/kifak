import type { Override } from './score';

/**
 * Curated tiers that win over the rubric of `score.ts`. Keep this list short: every entry says why the rubric is wrong
 * for the item. `--write --force` re-applies these, so a hand tier recorded here is never lost.
 */
export const OVERRIDES: ReadonlyMap<string, Override> = new Map<string, Override>([]);
