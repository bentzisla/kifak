/**
 * The Arabic letters a text uses, as the reading track teaches them (ADR 0025).
 *
 * Pure: the validator uses it to check that a reading lesson only uses letters already taught, and the letters panel
 * uses it to credit each letter of a graded exercise's Arabic. Vowel points, shadda, sukun, tanwin, tatweel, digits,
 * punctuation and anything that is not an Arabic letter are ignored. Hamza on any seat (أ إ آ ؤ ئ) counts as ء: the
 * learner reads the stop, the seat is silent; the alif of آ is not counted again.
 */

/** Every letter the reading track teaches, in the order of ADR 0025 §1 (r01 … r06). */
export const READING_LETTERS = [
  'ا', 'و', 'ي', 'ب', 'ت', 'ن',
  'ل', 'م', 'د', 'ر', 'ز',
  'س', 'ش', 'ف', 'ك', 'ه', 'ة', 'ج',
  'ح', 'خ', 'ع', 'غ', 'ء',
  'ص', 'ض', 'ط', 'ظ', 'ق', 'ث', 'ذ',
  'ى',
] as const;
export type ReadingLetter = (typeof READING_LETTERS)[number];

const KNOWN = new Set<string>(READING_LETTERS);
const HAMZA_SEATS: Record<string, string> = { 'أ': 'ء', 'إ': 'ء', 'آ': 'ء', 'ؤ': 'ء', 'ئ': 'ء', 'ٱ': 'ا' };

/** The distinct reading letters of `text`, in order of first appearance. */
export function arabicLetters(text: string): ReadingLetter[] {
  const seen = new Set<string>();
  const out: ReadingLetter[] = [];
  for (const ch of text) {
    const letter = HAMZA_SEATS[ch] ?? ch;
    if (!KNOWN.has(letter) || seen.has(letter)) continue;
    seen.add(letter);
    out.push(letter as ReadingLetter);
  }
  return out;
}

/** The letters of `text` that are not in `known`, in order of first appearance. */
export function lettersNotIn(text: string, known: ReadonlySet<string>): ReadingLetter[] {
  return arabicLetters(text).filter((l) => !known.has(l));
}
