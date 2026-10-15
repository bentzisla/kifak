/**
 * Ports of the normalisers `packages/core` uses when it grades an answer (the validator is plain .mjs and cannot
 * import the TypeScript sources). Keep them equal to `answer-match/arabic.ts` (`normalizeArabic`) and
 * `answer-match/translit.ts` (`stripHebrewForTiles`): the tile and typing rules compare with the same folding the
 * learner's answer gets.
 */

const ARABIC_MARKS = /[ً-ٰٟـ]/g;
const PUNCTUATION = /[^\p{L}\p{N}\s]/gu;
const WORD_FINAL_ALEF_MAKSURA = /ى(?=\s|$)/g;
const WORD_FINAL_TA_MARBUTA = /ة(?=\s|$)/g;
const HEBREW_MARKS = /[֑-ֽֿ-ׇ]/g;

export const collapseSpaces = (s) => s.replace(/\s+/g, ' ').trim();

/** Arabic answer normalisation (docs/05 "Answer-matching rules"), as in core's `normalizeArabic`. */
export function normalizeArabic(s) {
  const base = String(s)
    .replace(ARABIC_MARKS, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/[ؤئ]/g, 'ء')
    .replace(PUNCTUATION, ' ');
  return collapseSpaces(base).replace(WORD_FINAL_ALEF_MAKSURA, 'ي').replace(WORD_FINAL_TA_MARBUTA, 'ه');
}

/** Hebrew tile normalisation, as in core's `stripHebrewForTiles`: niqqud and punctuation out, spacing ignored. */
export function stripHebrewForTiles(s) {
  return String(s).replace(HEBREW_MARKS, '').replace(/[^\p{L}\p{N}]/gu, '');
}

/** Tiles of an Arabic answer: its whitespace-separated words. */
export const arabicTiles = (ar) => String(ar).split(/\s+/).filter(Boolean);
