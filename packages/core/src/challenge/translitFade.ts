import type { CardJson } from '../srs/fsrs';

/** An item's transliteration is hidden once its FSRS stability reaches this many days (ADR 0008 §4). */
export const TRANSLIT_FADE_STABILITY_DAYS = 21;

/**
 * Transliteration fading. `globalPref` is the learner's transliteration setting: `true` (always show) or
 * `false` (always hide) win; `null` is "auto", where a well-known item (stability >= 21 days) hides it.
 * An item with no card yet is never faded. A tap in the UI reveals it again.
 */
export function shouldHideTranslit(card: CardJson | undefined, globalPref: boolean | null): boolean {
  return globalPref === null && card !== undefined && card.stability >= TRANSLIT_FADE_STABILITY_DAYS;
}
