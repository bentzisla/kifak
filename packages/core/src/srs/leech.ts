import { State } from 'ts-fsrs';
import { compareText } from '../sync/order';
import type { CardJson } from './fsrs';
import { LEECH_LAPSES } from './importance';
import type { ItemState } from './practice';

/**
 * A leech recovers once its stability is back at this many days (the transliteration-fade threshold): FSRS lapses never
 * go down, so without it a word failed four times long ago stayed a leech forever (audit SRS-03, decision D10).
 */
export const LEECH_RECOVERED_STABILITY_DAYS = 21;

/**
 * A leech keeps being forgotten (>= 4 lapses, ADR 0008 §2) and is not yet held again (stability < 21 days): it is
 * re-taught rather than reviewed again as is. It is a current state, not a history.
 */
export function isLeech(card: CardJson): boolean {
  return card.lapses >= LEECH_LAPSES && card.stability < LEECH_RECOVERED_STABILITY_DAYS;
}

/** The leeches among `states`, most lapses first (ties by itemId for determinism). */
export function leechItems(states: readonly ItemState[]): ItemState[] {
  return states
    .filter((s) => isLeech(s.card))
    .sort((a, b) => b.card.lapses - a.card.lapses || compareText(a.itemId, b.itemId));
}

/**
 * ADR 0019 §4: an item whose only grade so far was `again` (one graded review, FSRS's first-`again` stability of about 0.2 days):
 * never recalled yet, for example a word a test-out skipped past without testing. Its first review or warm-up shows its intro
 * card again, the way a leech is re-taught. A card that was never graded (stability 0) is not one.
 * The state is not read: without short-term steps (decision D1) a first `again` puts the card in the review state, and a
 * card from before D1 was in the learning state; the single review and the stability below a day say the same in both.
 */
export const UNLEARNED_MAX_STABILITY = 1;
export function isUnlearned(card: CardJson): boolean {
  return card.state !== State.New && card.reps <= 1 && card.stability > 0 && card.stability < UNLEARNED_MAX_STABILITY;
}
