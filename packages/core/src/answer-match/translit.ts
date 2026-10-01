/**
 * Hebrew-transliteration normalization (docs/05, docs/04 §4).
 *
 * Folded, in order:
 *  1. Niqqud and cantillation (U+0591-U+05C7) removed; maqaf (U+05BE) becomes a space.
 *  2. Geresh variants (׳ ' ’ ` ʼ) unified to ׳ (U+05F3).
 *  3. ח׳ -> כ (kh), then ק -> כ. Plain ח stays distinct from כ.
 *  4. Final letters -> regular (ך ם ן ף ץ -> כ מ נ פ צ).
 *  5. A geresh not directly after a Hebrew letter is dropped; geresh after a
 *     letter (ג׳ ע׳ צ׳ ט׳ ד׳ ז׳ ת׳) is kept, since it changes the sound.
 *  6. All other punctuation removed; whitespace collapsed and trimmed.
 */
import { collapseSpaces } from './arabic';

const GERESH = '׳';
const MARKS = /[֑-ֽֿ-ׇ]/g;
const GERESH_VARIANTS = /[׳'’`ʼ‘]/g;
const FINALS: Record<string, string> = {
  'ך': 'כ',
  'ם': 'מ',
  'ן': 'נ',
  'ף': 'פ',
  'ץ': 'צ',
};

export function normalizeTranslit(s: string): string {
  let t = s
    .replace(/־/g, ' ')
    .replace(MARKS, '')
    .replace(GERESH_VARIANTS, GERESH)
    .replace(/ח׳/g, 'כ')
    .replace(/ק/g, 'כ')
    .replace(/[ךםןףץ]/g, (c) => FINALS[c] ?? c)
    .replace(/(?<![א-ת])׳/g, ' ');
  t = t.replace(/[^\p{L}\p{N}\s׳]/gu, ' ');
  return collapseSpaces(t);
}

/** Hebrew normalization for tile answers: niqqud + punctuation stripped, spacing ignored. */
export function stripHebrewForTiles(s: string): string {
  return s.replace(MARKS, '').replace(/[^\p{L}\p{N}]/gu, '');
}
