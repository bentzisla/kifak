import { isReviewableItem, type CardJson, type ItemState } from '@app/core';

import { lexicon } from './content';

/**
 * The cards a review can test: frames, grammar items and chunks with a blank have no exercise of their own (authored
 * or generated), so they are never due and never picked (ADR 0009 §2). An id the lexicon does not know is kept.
 */
export function reviewStatesOf(cards: Record<string, CardJson>): ItemState[] {
  const states: ItemState[] = [];
  for (const [itemId, card] of Object.entries(cards)) {
    const item = lexicon[itemId];
    if (!item || isReviewableItem(item)) states.push({ itemId, card });
  }
  return states;
}
