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

/** Letters that never join the letter after them: their initial form is the isolated one, their medial the final one. */
const NON_JOINING = new Set<string>(['ا', 'و', 'د', 'ذ', 'ر', 'ز', 'ء', 'ة', 'ى']);
const TATWEEL = 'ـ';

/** One shape of a letter on a letter card: where in the word, in Hebrew, and the shape (tatweel shows the join). */
export type LetterForm = { readonly whereHe: string; readonly text: string };

/**
 * The shapes a letter card shows (ADR 0025 §10): alone, at the start, in the middle and at the end of a word. A letter
 * that does not join the next one has two: alone (also at a word's start) and joined from the right.
 */
export function letterForms(letter: string): LetterForm[] {
  if (NON_JOINING.has(letter)) {
    return [
      { whereHe: 'לבד או בהתחלה', text: letter },
      { whereHe: 'אחרי אות מחוברת', text: TATWEEL + letter },
    ];
  }
  return [
    { whereHe: 'לבד', text: letter },
    { whereHe: 'בהתחלה', text: letter + TATWEEL },
    { whereHe: 'באמצע', text: TATWEEL + letter + TATWEEL },
    { whereHe: 'בסוף', text: TATWEEL + letter },
  ];
}

/** The letter a reading unit's card teaches: its title opens with that letter alone, `{ar:ب} היא בּ`; else undefined. */
export function letterOfCardTitle(titleHe: string): ReadingLetter | undefined {
  const m = /^\s*\{ar:([^}])\}/.exec(titleHe);
  const l = m?.[1];
  return l !== undefined && KNOWN.has(l) ? (l as ReadingLetter) : undefined;
}
