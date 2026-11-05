import type { ArText, Gender, ItemId } from '@app/content-schema';
import { TRANSLIT_SENTENCE_FADE_SECTION, itemsForArabic, resolveGender, translitStartsHidden } from '@app/core';
import { createContext, useContext, useMemo, useState } from 'react';

import { lexicon, useAppStore } from '@/data';

/**
 * The lexicon item a text is, when it is exactly one (a sentence, or Arabic shared by several items, is not an item whose
 * transliteration can be called known).
 */
export function singleItemOf(ar: string): ItemId | undefined {
  const ids = itemsForArabic([ar], lexicon);
  return ids.length === 1 ? ids[0] : undefined;
}

/**
 * The section of the unit on screen, for the transliteration default of a sentence (`translitStartsHidden`). The lesson
 * player and the complete screen provide it; anywhere else counts as section 1 (shown).
 */
export const TranslitSectionContext = createContext(1);

/**
 * Transliteration fading (ADR 0008 §4, core's `translitStartsHidden`). On the "auto" setting (`prefs.translit === null`)
 * a text that is exactly one lexicon item hides its transliteration once that item's FSRS stability is at least 21 days,
 * in every section; any other text (a sentence, a line) shows it in sections 0-2 and hides it from section 3 (audit
 * PED-03). Hidden means behind a "הצגת התעתיק" tap: `reveal()` shows it for this text only (the state lives in the
 * mounted block, and every exercise mounts its own, so it resets with the exercise). An explicit on or off setting
 * always wins, and an item with no card yet never fades.
 *
 * `showTranslit` is what the player resolved for the screen (`prefs.translit ?? true`): the fade can only hide it.
 */
export function useTranslitFade(text: ArText, gender: Gender, showTranslit: boolean): { hidden: boolean; reveal: () => void } {
  const pref = useAppStore((s) => s.prefs.translit);
  const stability = useAppStore((s) => s.cardStability);
  const section = useContext(TranslitSectionContext);
  const ar = resolveGender(text, gender).ar;
  const id = useMemo(() => singleItemOf(ar), [ar]);
  // Keyed by the text, so a block that is re-used for another text starts hidden again.
  const [revealedAr, setRevealedAr] = useState<string | undefined>();
  const faded =
    showTranslit &&
    translitStartsHidden({ globalPref: pref ?? null, section, singleItem: id !== undefined, itemStability: id !== undefined ? stability[id] : undefined });
  return { hidden: faded && revealedAr !== ar, reveal: () => setRevealedAr(ar) };
}

/**
 * The transliteration of text drawn outside `ArabicBlock` (tiles, a gap, the feedback sheet's answer, an intro card's
 * joined examples): those have no reveal tap, so on "auto" they keep the section default, shown in sections 0-2 and
 * off from section 3 (docs/03 §10.1). An explicit setting wins as everywhere.
 */
export function useSectionTranslit(showTranslit: boolean): boolean {
  const auto = useAppStore((s) => s.prefs.translit === null);
  const section = useContext(TranslitSectionContext);
  return showTranslit && !(auto && section >= TRANSLIT_SENTENCE_FADE_SECTION);
}

