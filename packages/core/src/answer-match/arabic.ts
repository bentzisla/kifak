/**
 * Arabic normalization for answer matching (docs/05 "Answer-matching rules").
 *
 * Folded: tashkeel (U+064B-U+065F, U+0670) and tatweel (U+0640) removed;
 * أ إ آ ٱ -> ا; ؤ ئ -> ء; word-final ى -> ي; word-final ة -> ه;
 * all punctuation (Arabic and ASCII) removed; whitespace collapsed and trimmed.
 */

const DIACRITICS = /[ً-ٰٟـ]/g;
const PUNCTUATION = /[^\p{L}\p{N}\s]/gu;
const WORD_FINAL_ALEF_MAKSURA = /ى(?=\s|$)/g;
const WORD_FINAL_TA_MARBUTA = /ة(?=\s|$)/g;

export function collapseSpaces(s: string): string {
  return s.replace(/\s+/g, ' ').trim();
}

export function normalizeArabic(s: string): string {
  const base = s
    .replace(DIACRITICS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ؤئ]/g, 'ء')
    .replace(PUNCTUATION, ' ');
  return collapseSpaces(base)
    .replace(WORD_FINAL_ALEF_MAKSURA, 'ي')
    .replace(WORD_FINAL_TA_MARBUTA, 'ه');
}
