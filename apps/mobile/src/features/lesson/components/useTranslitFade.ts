import type { ArText, Gender, ItemId } from '@app/content-schema';
import { TRANSLIT_FADE_STABILITY_DAYS, itemsForArabic, resolveGender } from '@app/core';
import { useMemo, useState } from 'react';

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
 * Transliteration fading (ADR 0008 §4). With the global transliteration setting on "auto" (`prefs.translit === null`), the
 * transliteration of a text that is exactly one lexicon item stays hidden once that item's FSRS stability is at least
 * `TRANSLIT_FADE_STABILITY_DAYS`; `reveal()` shows it for this text only (the state lives in the mounted block, and every
 * exercise mounts its own, so it resets with the exercise). An explicit on or off setting always wins, and an item with no
 * card yet never fades.
 *
 * `showTranslit` is what the player resolved for the screen (`prefs.translit ?? section default`): the fade can only hide it.
 */
export function useTranslitFade(text: ArText, gender: Gender, showTranslit: boolean): { hidden: boolean; reveal: () => void } {
  const auto = useAppStore((s) => s.prefs.translit === null);
  const stability = useAppStore((s) => s.cardStability);
  const ar = resolveGender(text, gender).ar;
  const id = useMemo(() => singleItemOf(ar), [ar]);
  // Keyed by the text, so a block that is re-used for another text starts hidden again.
  const [revealedAr, setRevealedAr] = useState<string | undefined>();
  const faded = showTranslit && auto && id !== undefined && (stability[id] ?? 0) >= TRANSLIT_FADE_STABILITY_DAYS;
  return { hidden: faded && revealedAr !== ar, reveal: () => setRevealedAr(ar) };
}
