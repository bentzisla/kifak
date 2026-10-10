import { rankByPriority, type ItemState } from './practice';
import type { ImportanceOf } from './importance';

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
 * worth refreshing first (`rankByPriority`: importance x how likely the item is forgotten). "Used" means graded:
 * a lesson exercise, a warm-up or a review that tested the item moves its `last_review`. An item that was never
 * reviewed is unused. Pure: the input is not modified.
 */
export function unusedItems(states: readonly ItemState[], now: Date, opts: UnusedOptions): ItemState[] {
  const afterLessons = opts.afterLessons ?? REFRESH_AFTER_LESSONS;
  const afterDays = opts.afterDays ?? REFRESH_AFTER_DAYS;
  const times = opts.lessonCompletedAt
    .map((t) => (typeof t === 'number' ? t : Date.parse(t)))
    .filter((t) => Number.isFinite(t))
    .sort((a, b) => a - b);
  // Number of lessons completed strictly after `t`.
  const lessonsSince = (t: number): number => {
    let lo = 0;
    let hi = times.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (times[mid]! <= t) lo = mid + 1;
      else hi = mid;
    }
    return times.length - lo;
  };
  const unused = states.filter((s) => {
    const last = s.card.last_review ? Date.parse(s.card.last_review) : NaN;
    if (!Number.isFinite(last)) return true;
    return now.getTime() - last >= afterDays * DAY_MS || lessonsSince(last) >= afterLessons;
  });
  return rankByPriority(unused, now, opts.importanceOf);
}
