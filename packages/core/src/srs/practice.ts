import { isDue, type CardJson } from './fsrs';

export type ItemState = { itemId: string; card: CardJson };

/** docs/screens/practice.md: a review session has 10-15 items. */
export const PRACTICE_MIN_ITEMS = 10;
export const PRACTICE_MAX_ITEMS = 15;

/** Due items, most overdue first (ties by itemId for determinism). */
export function dueItems(states: readonly ItemState[], now: Date): ItemState[] {
  return states
    .filter((s) => isDue(s.card, now))
    .sort((a, b) => Date.parse(a.card.due) - Date.parse(b.card.due) || a.itemId.localeCompare(b.itemId));
}

/** Most-overdue due items, capped at `limit` (default 15, never above 15). */
export function pickPracticeItems(
  states: readonly ItemState[],
  now: Date,
  limit: number = PRACTICE_MAX_ITEMS,
): ItemState[] {
  return dueItems(states, now).slice(0, Math.min(limit, PRACTICE_MAX_ITEMS));
}
