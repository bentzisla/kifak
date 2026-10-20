const ARABIC_RE = /[؀-ۿ]/;
const HEBREW_RE = /[\u0590-\u05FF]/;

export const hasArabic = (s: string): boolean => ARABIC_RE.test(s);

/**
 * An answer string to draw in the Arabic face: Arabic letters, no Hebrew letters and no `{…}` markup. A Hebrew option or
 * gloss that quotes Arabic (`לא אעשה (שלילת העתיד: {ar:مش رح} לפני פועל)`) is Hebrew copy for `AppText`, which
 * renders the markup (learner report, 1.9.27: such a gloss was drawn in the Arabic face with the markup showing).
 */
export const isArabicAnswer = (s: string): boolean => hasArabic(s) && !HEBREW_RE.test(s) && !s.includes('{');
