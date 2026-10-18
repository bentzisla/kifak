import type { ItemId } from '@app/content-schema';
import type { CardJson } from '../srs/fsrs';
import { isLeech } from '../srs/leech';
import { compareText } from '../sync/order';
import type { ConfusionPair } from './pairs';

/** What the learned-words filter "קשות לך" shows (ADR 0018 §3): derived, not a flag the learner sets. */
export interface HardItems {
  /** Leeches (>= 4 lapses), most lapses first (ties by id). */
  leeches: ItemId[];
  /** Active confusion pairs whose two items the learner has both learned, as `deriveConfusionPairs` ranks them. */
  pairs: ConfusionPair[];
}

export function hardItems(cards: Readonly<Record<ItemId, CardJson>>, pairs: readonly ConfusionPair[]): HardItems {
  const leeches = Object.entries(cards)
    .filter(([, card]) => isLeech(card))
    .sort(([a, x], [b, y]) => y.lapses - x.lapses || compareText(a, b))
    .map(([id]) => id);
  return { leeches, pairs: pairs.filter((p) => Object.hasOwn(cards, p.a) && Object.hasOwn(cards, p.b)) };
}
