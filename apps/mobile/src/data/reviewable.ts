import { MERGED_ITEMS, isReviewableItem, type CardJson, type ItemState } from '@app/core';

import { lexicon } from './content';

/**
 * The cards a review can test: frames, grammar items and chunks with a blank have no exercise of their own (authored
 * or generated), so they are never due and never picked (ADR 0009 §2). An id the lexicon does not know is kept, except a
 * merged one (`MERGED_ITEMS`): its history now counts for its target, and its old card would stay due for ever.
 */
export function reviewStatesOf(cards: Record<string, CardJson>): ItemState[] {
  const states: ItemState[] = [];
  for (const [itemId, card] of Object.entries(cards)) {
    const item = lexicon[itemId];
    if (Object.hasOwn(MERGED_ITEMS, itemId)) continue;
    if (!item || isReviewableItem(item)) states.push({ itemId, card });
  }
  return states;
}
