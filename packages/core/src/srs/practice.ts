import { compareText } from '../sync/order';
import { isDue, retrievability, type CardJson } from './fsrs';
import { DEFAULT_IMPORTANCE, PRESSURE_UNIT_WEIGHT, priorityWeight, type ImportanceOf } from './importance';

export type ItemState = { itemId: string; card: CardJson };

/** docs/screens/practice.md: a review session has 10-15 items (25 while the queue is heavy, `practiceSessionSize`). */
export const PRACTICE_MIN_ITEMS = 10;
export const PRACTICE_MAX_ITEMS = 15;
/** ADR 0037 §3: while more than `LONG_SESSION_MIN_DUE` items are due, a Practice review takes up to this many. */
export const PRACTICE_LONG_ITEMS = 25;
export const LONG_SESSION_MIN_DUE = 100;

/** How many items a Practice review of the due items takes (ADR 0037 §3): 15, or 25 while more than 100 are due. */
export function practiceSessionSize(dueCount: number): number {
  return dueCount > LONG_SESSION_MIN_DUE ? PRACTICE_LONG_ITEMS : PRACTICE_MAX_ITEMS;
}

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
    .sort((a, b) => Date.parse(a.card.due) - Date.parse(b.card.due) || compareText(a.itemId, b.itemId));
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
        b.score - a.score || Date.parse(a.s.card.due) - Date.parse(b.s.card.due) || compareText(a.s.itemId, b.s.itemId),
    )
    .map((x) => x.s);
}

/**
 * Due items to practice, capped at `limit` (default 15, never above `PRACTICE_LONG_ITEMS`). Most overdue first, or, with
 * `opts.importanceOf`, by `w x (1 - R)` so everyday words are reviewed before rare ones.
 */
export function pickPracticeItems(
  states: readonly ItemState[],
  now: Date,
  limit: number = PRACTICE_MAX_ITEMS,
  opts: PickOptions = {},
): ItemState[] {
  const cap = Math.min(limit, PRACTICE_LONG_ITEMS);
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
 * due count. Without `importanceOf` every item counts as tier 3.
 */
export function reviewPressure(states: readonly ItemState[], now: Date, importanceOf?: ImportanceOf): number {
  let sum = 0;
  for (const s of states) {
    if (isDue(s.card, now)) sum += priorityWeight(importanceOf ? importanceOf(s.itemId) : DEFAULT_IMPORTANCE);
  }
  // Round away float noise (0.7 is not exact) so a threshold such as `>= 10` is hit exactly.
  return Math.round((sum / PRESSURE_UNIT_WEIGHT) * 1e9) / 1e9;
}

/** ADR 0019 §2: the warm-up is `WARMUP_BASE_SIZE` exercises plus one per `WARMUP_PRESSURE_PER_EXTRA` of review pressure ... */
export const WARMUP_BASE_SIZE = 3;
export const WARMUP_PRESSURE_PER_EXTRA = 15;
/** ... and never more than this. */
export const WARMUP_MAX_SIZE = 8;

/**
 * How many warm-up exercises a lesson opens with (ADR 0019 §2): `clamp(3 + round(pressure / 15), 3, 8)`, where `pressure`
 * is `reviewPressure` at the start of the lesson. A heavy queue gets a longer warm-up, a light one the usual three.
 */
export function warmupSizeFor(pressure: number): number {
  const extra = Number.isFinite(pressure) && pressure > 0 ? Math.round(pressure / WARMUP_PRESSURE_PER_EXTRA) : 0;
  return Math.min(WARMUP_MAX_SIZE, Math.max(WARMUP_BASE_SIZE, WARMUP_BASE_SIZE + extra));
}
