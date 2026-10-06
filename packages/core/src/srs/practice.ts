import { isDue, retrievability, type CardJson } from './fsrs';
import { DEFAULT_IMPORTANCE, PRESSURE_UNIT_WEIGHT, priorityWeight, type ImportanceOf } from './importance';

export type ItemState = { itemId: string; card: CardJson };

/** docs/screens/practice.md: a review session has 10-15 items. */
export const PRACTICE_MIN_ITEMS = 10;
export const PRACTICE_MAX_ITEMS = 15;

export interface PickOptions {
  /**
   * Importance tier of an item (ADR 0008 §2). When given, items are ranked by `w x (1 - R(now))` (highest first)
   * instead of "most overdue first". Omitted = today's ordering.
   */
  importanceOf?: ImportanceOf;
}

/** Due items, most overdue first (ties by itemId for determinism). */
export function dueItems(states: readonly ItemState[], now: Date): ItemState[] {
  return states
    .filter((s) => isDue(s.card, now))
    .sort((a, b) => Date.parse(a.card.due) - Date.parse(b.card.due) || a.itemId.localeCompare(b.itemId));
}

/** How urgently an item needs a review now: its priority weight times the chance it has been forgotten. */
export function priorityScore(state: ItemState, now: Date, importanceOf: ImportanceOf): number {
  return priorityWeight(importanceOf(state.itemId)) * (1 - retrievability(state.card, now));
}

/**
 * `states` ordered by priority score, highest first. Ties: earlier due, then itemId (deterministic).
 * The input is not modified.
 */
export function rankByPriority(states: readonly ItemState[], now: Date, importanceOf: ImportanceOf): ItemState[] {
  return states
    .map((s) => ({ s, score: priorityScore(s, now, importanceOf) }))
    .sort(
      (a, b) =>
        b.score - a.score || Date.parse(a.s.card.due) - Date.parse(b.s.card.due) || a.s.itemId.localeCompare(b.s.itemId),
    )
    .map((x) => x.s);
}

/**
 * Due items to practice, capped at `limit` (default 15, never above 15). Most overdue first, or, with
 * `opts.importanceOf`, by `w x (1 - R)` so everyday words are reviewed before rare ones.
 */
export function pickPracticeItems(
  states: readonly ItemState[],
  now: Date,
  limit: number = PRACTICE_MAX_ITEMS,
  opts: PickOptions = {},
): ItemState[] {
  const cap = Math.min(limit, PRACTICE_MAX_ITEMS);
  const { importanceOf } = opts;
  const due = importanceOf
    ? rankByPriority(
        states.filter((s) => isDue(s.card, now)),
        now,
        importanceOf,
      )
    : dueItems(states, now);
  return due.slice(0, cap);
}

/**
 * Review pressure (ADR 0008 §2): the sum of `w / 1.5` over the due items. With only tier-3 items it equals the
 * due count, so the ADR 0003 threshold (`REVIEW_DUE_THRESHOLD`) carries over. Without `importanceOf` every item
 * counts as tier 3.
 */
export function reviewPressure(states: readonly ItemState[], now: Date, importanceOf?: ImportanceOf): number {
  let sum = 0;
  for (const s of states) {
    if (isDue(s.card, now)) sum += priorityWeight(importanceOf ? importanceOf(s.itemId) : DEFAULT_IMPORTANCE);
  }
  // Round away float noise (0.7 is not exact) so a threshold such as `>= 10` is hit exactly.
  return Math.round((sum / PRESSURE_UNIT_WEIGHT) * 1e9) / 1e9;
}
