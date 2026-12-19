/**
 * Arabic inside a Hebrew line (`{ar:…}` in content copy, docs/03 §9.2): one rule for every renderer (`AppText`, tip
 * lines). The Arabic run is a point larger than the Hebrew around it (Arabic letters look smaller at the same size), and
 * a line that holds such a run gets a line height with room for its harakat and descenders.
 * A fixed Hebrew line height around a larger Arabic run clips it on Android (learner report, 1.9.27).
 */

/** Points added to the Hebrew size for the Arabic run (2 in Noto Naskh; Noto Sans Arabic is larger at one size). */
const INLINE_EXTRA = 1;
/** Vowelled Arabic needs about 1.8× its size (docs/03 §3.2 rule 1). */
const ARABIC_LINE_RATIO = 1.8;

export function inlineArabicFontSize(hebrewSize: number): number {
  return Math.round(hebrewSize + INLINE_EXTRA);
}

/** The line height of a Hebrew line that contains inline Arabic: never smaller than the Hebrew's own. */
export function lineHeightWithInlineArabic(hebrewSize: number, hebrewLineHeight: number): number {
  return Math.max(hebrewLineHeight, Math.ceil(inlineArabicFontSize(hebrewSize) * ARABIC_LINE_RATIO));
}

/** True when content copy carries an inline Arabic run. */
export const hasInlineArabic = (s: string): boolean => s.includes('{ar:');
