/** What a fill_gap gap shows in the transliteration line (the gap in the Arabic line is empty too). */
export const TRANSLIT_GAP = '_____';

/**
 * The sentence's transliteration with the gap word blanked out, so the line under a fill_gap never shows the answer
 * (learner report u24.l1 warm-up, 2026-10-20). Arabic and transliteration words are matched by position; when the two do
 * not have the same number of words (e.g. الحمد لله written as one transliterated word) the position of the gap is not
 * known, and `undefined` says the line is not shown at all. Punctuation stuck to the gap word stays.
 */
export function gapTranslit(ar: string, heTranslit: string, gapIndex: number): string | undefined {
  const arWords = ar.split(/\s+/).filter(Boolean);
  const trWords = heTranslit.split(/\s+/).filter(Boolean);
  if (arWords.length !== trWords.length || gapIndex < 0 || gapIndex >= trWords.length) return undefined;
  const tail = trWords[gapIndex]!.match(/[.,!?;:،؟]+$/)?.[0] ?? '';
  return trWords.map((w, i) => (i === gapIndex ? TRANSLIT_GAP + tail : w)).join(' ');
}
