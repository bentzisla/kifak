import type { ImportanceOf } from './importance';
import { isMastered } from './mastery';
import { lessonsCompletedAfter, rankByNeglect } from './neglect';
import type { ItemState } from './practice';

/** ADR 0009 §3: an item is unused when the learner completed this many lessons since it was last reviewed ... */
export const REFRESH_AFTER_LESSONS = 20;
/** ... or when it was last reviewed this many days ago, whichever comes first. */
export const REFRESH_AFTER_DAYS = 14;
// There is no minimum number of unused items any more (ADR 0009 §3, amended 2026-10-10): a single unused item is
// refreshed, and the refresh is skipped only when nothing can be refreshed (`sectionRefreshGate`).

const DAY_MS = 86_400_000;

export interface UnusedOptions {
  /** When the learner first completed each lesson (ISO or ms), in any order. */
  lessonCompletedAt: readonly (string | number)[];
  importanceOf: ImportanceOf;
  afterLessons?: number;
  afterDays?: number;
}

/**
 * The items the learner has not used for `afterLessons` lessons or `afterDays` days (ADR 0009 §3), the ones most
 * worth refreshing first. "Used" means graded: a lesson exercise, a warm-up or a review that tested the item moves its
 * `last_review`. An item that was never reviewed is unused.
 *
 * ADR 0012 §5: an item that is **mastered** (`isMastered`: stable, reviewed enough, well remembered, not due) is left
 * out, so a well-known greeting is not refreshed at every section end; once it is due (the 60-day rule at the latest)
 * it is not mastered and is refreshed like any other. The rest are ranked by importance x how likely the item is
 * forgotten x how little it was ever graded (`rankByNeglect`), so the places go first to items hardly ever tested.
 * Pure: the input is not modified.
 */
export function unusedItems(states: readonly ItemState[], now: Date, opts: UnusedOptions): ItemState[] {
  const afterLessons = opts.afterLessons ?? REFRESH_AFTER_LESSONS;
  const afterDays = opts.afterDays ?? REFRESH_AFTER_DAYS;
  const unused = states.filter((s) => {
    if (isMastered(s.card, now)) return false;
    const last = s.card.last_review ? Date.parse(s.card.last_review) : NaN;
    if (!Number.isFinite(last)) return true;
    return now.getTime() - last >= afterDays * DAY_MS || lessonsCompletedAfter(opts.lessonCompletedAt, last) >= afterLessons;
  });
  return rankByNeglect(unused, now, opts.importanceOf);
}
