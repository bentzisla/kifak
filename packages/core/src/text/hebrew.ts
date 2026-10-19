/**
 * Hebrew points and cantillation marks (U+0591-U+05BD, U+05BF-U+05C7), so niqqud never decides a match. Maqaf
 * (U+05BE) is left out on purpose: it is punctuation, and callers that strip punctuation turn it into a space.
 * The one definition for every normaliser (transliteration, tiles, glosses, review generation, word search).
 */
export const HEBREW_MARK = /[֑-ֽֿ-ׇ]/;

/** `HEBREW_MARK` as a global regex, for `String.replace` only (a global regex keeps state across `test`). */
export const HEBREW_MARKS = new RegExp(HEBREW_MARK.source, 'g');

/** `s` without Hebrew points and cantillation marks. */
export function stripHebrewMarks(s: string): string {
  return s.replace(HEBREW_MARKS, '');
}

/** A Hebrew meaning for comparison: niqqud and punctuation (incl. `{m|f}` markup) removed, spaces collapsed, lower case. */
export function normalizeHeMeaning(s: string): string {
  return s.replace(HEBREW_MARKS, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}
