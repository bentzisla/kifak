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

/**
 * Like `normalizeArabic` but ؤ and ئ fold to their carrier letter (و, ي) instead of ء, so a spelling that leaves the
 * hamza out (سوال for سؤال) matches. Used as a second key in typed matching.
 */
export function normalizeArabicCarrier(s: string): string {
  return normalizeArabic(s.replace(/ؤ/g, 'و').replace(/ئ/g, 'ي'));
}

/**
 * The normalized characters of `s` (carrier-folded, see `normalizeArabicCarrier`), each with the source text it came
 * from: the character plus the tashkeel after it. Punctuation and spaces have a blank key. Used to diff what the
 * learner typed against the answer without showing ignored marks as differences.
 */
export function arabicUnits(s: string): { key: string; src: string }[] {
  const mark = /[ً-ٰٟـ]/;
  const clusters: string[] = [];
  let lead = '';
  for (const c of Array.from(s)) {
    if (mark.test(c)) {
      if (clusters.length > 0) clusters[clusters.length - 1] += c;
      else lead += c;
    } else clusters.push(c);
  }
  if (clusters.length > 0) clusters[0] = lead + clusters[0];
  const isWordChar = (c: string | undefined) => c !== undefined && /[\p{L}\p{N}]/u.test(Array.from(c)[0] ?? '');
  return clusters.map((src, i) => {
    // A letter is word-final (ى -> ي, ة -> ه) unless a letter or digit follows.
    const sentinel = isWordChar(clusters[i + 1]) ? 'x' : '';
    return { key: normalizeArabicCarrier(src + sentinel).replace(/x$/, ''), src };
  });
}
