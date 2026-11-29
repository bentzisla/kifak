import { compareText } from '../sync/order';
import { DAY_MS, isDue, retrievability, type CardJson } from './fsrs';
import { PRIORITY_WEIGHT, priorityWeight, type Importance, type ImportanceOf } from './importance';
import { isMastered } from './mastery';
import { PRACTICE_MAX_ITEMS, type ItemState } from './practice';

/**
 * Neglect-aware priority (ADR 0012 §3-§4): `w x (1 - R(now)) x neglectFactor`, where the neglect factor favours
 * items that were hardly ever graded since their introduction. Used by the lesson warm-up (with the flattened
 * `WARMUP_PRIORITY_WEIGHT`) and by the section refresh (with ADR 0008's `PRIORITY_WEIGHT`). The Practice tab's due
 * review keeps `rankByPriority` as it is.
 */

/** A never-graded item scores `1 + NEGLECT_BOOST` times its plain priority ... */
export const NEGLECT_BOOST = 2;
/** ... and the boost fades linearly to nothing at this many graded reviews after the first exposure. */
export const WELL_TESTED_GRADES = 4;
/** Warm-up only: an item never graded since its intro is eligible once this many lessons were completed after it. */
export const WARMUP_UNTESTED_AFTER_LESSONS = 3;
/** Warm-up only: the tier weights, flattened to a 2x spread (ADR 0008's `PRIORITY_WEIGHT` is 4.3x) so a neglected word gets its turn. */
export const WARMUP_PRIORITY_WEIGHT: Readonly<Record<Importance, number>> = { 1: 1.7, 2: 1.4, 3: 1.2, 4: 1, 5: 0.85 };

/** Graded reviews after the first exposure (`reps` counts that exposure; a card no lesson has completed has 0). */
export function gradedReviews(card: CardJson): number {
  return Math.max(0, card.reps - 1);
}

/** 3 for a never-graded item, 2.5 / 2 / 1.5 for one, two, three graded reviews, 1 from `WELL_TESTED_GRADES` on. */
export function neglectFactor(card: CardJson): number {
  return 1 + NEGLECT_BOOST * Math.max(0, 1 - gradedReviews(card) / WELL_TESTED_GRADES);
}

export type PriorityWeights = Readonly<Record<Importance, number>>;

/** `w x (1 - R(now)) x neglectFactor` with the given tier weights (default: ADR 0008's). */
export function neglectScore(state: ItemState, now: Date, importanceOf: ImportanceOf, weights: PriorityWeights = PRIORITY_WEIGHT): number {
  const w = weights === PRIORITY_WEIGHT ? priorityWeight(importanceOf(state.itemId)) : weights[importanceOf(state.itemId)];
  return w * (1 - retrievability(state.card, now)) * neglectFactor(state.card);
}

/**
 * `states` by `neglectScore`, highest first. Ties: fewer graded reviews, then earlier due, then itemId (the last two as
 * `rankByPriority`, so equally neglected items keep today's order). The input is not modified.
 */
export function rankByNeglect(states: readonly ItemState[], now: Date, importanceOf: ImportanceOf, weights: PriorityWeights = PRIORITY_WEIGHT): ItemState[] {
  return states
    .map((s) => ({ s, score: neglectScore(s, now, importanceOf, weights) }))
    .sort(
      (a, b) =>
        b.score - a.score ||
        gradedReviews(a.s.card) - gradedReviews(b.s.card) ||
        Date.parse(a.s.card.due) - Date.parse(b.s.card.due) ||
        compareText(a.s.itemId, b.s.itemId),
    )
    .map((x) => x.s);
}

/** Number of lessons completed strictly after `t` (ms epoch), given when each lesson was first completed (ISO or ms, any order). */
export function lessonsCompletedAfter(lessonCompletedAt: readonly (string | number)[], t: number): number {
  let n = 0;
  for (const raw of lessonCompletedAt) {
    const at = typeof raw === 'number' ? raw : Date.parse(raw);
    if (Number.isFinite(at) && at > t) n++;
  }
  return n;
}

export interface WarmupPickOptions {
  importanceOf: ImportanceOf;
  /** When the learner first completed each lesson (ISO or ms), in any order: how a never-graded item becomes eligible. */
  lessonCompletedAt?: readonly (string | number)[];
}

/**
 * The items a lesson warm-up reviews (ADR 0012 §4), at most `limit` (never above 15), most neglected first:
 *  - eligible: an item that is due (`isDue`, FSRS date or the 60-day rule), or one never graded since its introduction
 *    (`reps === 1`) that `WARMUP_UNTESTED_AFTER_LESSONS` or more lessons were completed after, at least a day ago;
 *  - a mastered item (`isMastered`) is never picked; a due one is not mastered, so a well-known word still comes back at
 *    its FSRS interval, just never in between;
 *  - ranked by `neglectScore` with `WARMUP_PRIORITY_WEIGHT`.
 */
export function pickWarmupItems(states: readonly ItemState[], now: Date, limit: number, opts: WarmupPickOptions): ItemState[] {
  const cap = Math.min(limit, PRACTICE_MAX_ITEMS);
  if (!(cap > 0)) return [];
  const untested = (card: CardJson): boolean => {
    if (gradedReviews(card) !== 0 || !opts.lessonCompletedAt) return false;
    const last = card.last_review ? Date.parse(card.last_review) : NaN;
    // A grade on the intro's own day changes nothing (decision D10, `sameDay`), so the item would be picked again in
    // every warm-up that day: wait a full day since the intro.
    return (
      Number.isFinite(last) &&
      now.getTime() - last >= DAY_MS &&
      lessonsCompletedAfter(opts.lessonCompletedAt, last) >= WARMUP_UNTESTED_AFTER_LESSONS
    );
  };
  const eligible = states.filter((s) => !isMastered(s.card, now) && (isDue(s.card, now) || untested(s.card)));
  return rankByNeglect(eligible, now, opts.importanceOf, WARMUP_PRIORITY_WEIGHT).slice(0, cap);
}
