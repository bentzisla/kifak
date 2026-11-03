import type { CardJson } from '../srs/fsrs';

/** An item's transliteration is hidden once its FSRS stability reaches this many days (ADR 0008 §4). */
export const TRANSLIT_FADE_STABILITY_DAYS = 21;

/**
 * From this section on, a text that is not one lexicon item (a sentence, a dialogue line, a story line) starts with its
 * transliteration behind the reveal tap on "auto" (docs/03 §10.1). Single items keep fading one by one, so a new word
 * keeps its transliteration in every section (audit PED-03, decision D1).
 */
export const TRANSLIT_SENTENCE_FADE_SECTION = 3;

/**
 * Transliteration fading. `globalPref` is the learner's transliteration setting: `true` (always show) or
 * `false` (always hide) win; `null` is "auto", where a well-known item (stability >= 21 days) hides it.
 * An item with no card yet is never faded. A tap in the UI reveals it again.
 */
export function shouldHideTranslit(card: CardJson | undefined, globalPref: boolean | null): boolean {
  return globalPref === null && card !== undefined && card.stability >= TRANSLIT_FADE_STABILITY_DAYS;
}

/**
 * Whether a text's transliteration starts hidden behind the reveal tap, on the "auto" setting only (an explicit on or
 * off always wins, and "off" shows no reveal at all). `itemStability` is the FSRS stability of the one lexicon item the
 * text is, or undefined when the text is not exactly one item; `section` is the section of the unit being played.
 * - One item: hidden once it is known (stability >= 21 days), in every section; a new or weak item always shows it.
 * - Anything else: shown in sections 0-2, behind the reveal from section 3.
 */
export function translitStartsHidden(args: {
  globalPref: boolean | null;
  section: number;
  singleItem: boolean;
  itemStability: number | undefined;
}): boolean {
  if (args.globalPref !== null) return false;
  if (args.singleItem) return (args.itemStability ?? 0) >= TRANSLIT_FADE_STABILITY_DAYS;
  return args.section >= TRANSLIT_SENTENCE_FADE_SECTION;
}
