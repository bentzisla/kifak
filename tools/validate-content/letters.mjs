/**
 * Port of `packages/core/src/text/letters.ts` (the validator is plain .mjs and cannot import the TypeScript sources;
 * core's letters.test.ts checks the two agree). The letters a reading unit may use (ADR 0025 §2): each unit declares
 * its `newLetters`, and a reading lesson's Arabic may only use letters of its unit or an earlier reading unit.
 */

/** Every letter the reading track teaches, in the order of ADR 0025 §1 (r01 … r06). */
export const READING_LETTERS = [
  'ا', 'و', 'ي', 'ب', 'ت', 'ن',
  'ل', 'م', 'د', 'ر', 'ز',
  'س', 'ش', 'ف', 'ك', 'ه', 'ة', 'ج',
  'ح', 'خ', 'ع', 'غ', 'ء',
  'ص', 'ض', 'ط', 'ظ', 'ق', 'ث', 'ذ',
  'ى',
];

const KNOWN = new Set(READING_LETTERS);
const HAMZA_SEATS = { 'أ': 'ء', 'إ': 'ء', 'آ': 'ء', 'ؤ': 'ء', 'ئ': 'ء', 'ٱ': 'ا' };

/** The distinct reading letters of `text`, in order of first appearance. */
export function arabicLetters(text) {
  const seen = new Set();
  const out = [];
  for (const ch of String(text)) {
    const letter = HAMZA_SEATS[ch] ?? ch;
    if (!KNOWN.has(letter) || seen.has(letter)) continue;
    seen.add(letter);
    out.push(letter);
  }
  return out;
}

/** The letters of `text` that are not in `known`, in order of first appearance. */
export function lettersNotIn(text, known) {
  return arabicLetters(text).filter((l) => !known.has(l));
}

/** Whether `letter` is one the reading track teaches (a hamza seat counts as ء). */
export function isReadingLetter(letter) {
  return KNOWN.has(HAMZA_SEATS[letter] ?? letter);
}
