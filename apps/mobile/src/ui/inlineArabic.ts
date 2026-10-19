/**
 * Arabic inside a Hebrew line (`{ar:…}` in content copy, docs/03 §9.2): one rule for every renderer (`AppText`, tip
 * lines). The Arabic run is a little larger than the Hebrew around it (Naskh letters look smaller at the same size), and
 * a line that holds such a run gets a line height with room for its harakat and descenders, in either Arabic face.
 * A fixed Hebrew line height around a larger Arabic run clips it on Android (learner report, 1.9.27).
 */

/** Points added to the Hebrew size before the face scale (Scheherazade New draws smaller letters, `ARABIC_FACE_SCALE`). */
const INLINE_EXTRA = 2;
/** Vowelled Arabic needs about 1.8× its size (docs/03 §3.2 rule 1). */
const ARABIC_LINE_RATIO = 1.8;

export function inlineArabicFontSize(hebrewSize: number, faceScale: number): number {
  return Math.round((hebrewSize + INLINE_EXTRA) * faceScale);
}

/** The line height of a Hebrew line that contains inline Arabic: never smaller than the Hebrew's own. */
export function lineHeightWithInlineArabic(hebrewSize: number, hebrewLineHeight: number, faceScale: number): number {
  return Math.max(hebrewLineHeight, Math.ceil(inlineArabicFontSize(hebrewSize, faceScale) * ARABIC_LINE_RATIO));
}

/** True when content copy carries an inline Arabic run. */
export const hasInlineArabic = (s: string): boolean => s.includes('{ar:');
