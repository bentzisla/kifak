import { compareText } from '../sync/order';
import type { CardJson } from './fsrs';
import { LEECH_LAPSES } from './importance';
import type { ItemState } from './practice';

/** A leech keeps being forgotten (>= 4 lapses, ADR 0008 §2): it is re-taught rather than reviewed again as is. */
export function isLeech(card: CardJson): boolean {
  return card.lapses >= LEECH_LAPSES;
}

/** The leeches among `states`, most lapses first (ties by itemId for determinism). */
export function leechItems(states: readonly ItemState[]): ItemState[] {
  return states
    .filter((s) => isLeech(s.card))
    .sort((a, b) => b.card.lapses - a.card.lapses || compareText(a.itemId, b.itemId));
}
