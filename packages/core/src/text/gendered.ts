import type { Gender } from '@app/content-schema';

const GENDERED = /\{([^{}|]*)\|([^{}|]*)\}/g;

/**
 * Resolve learner-gendered Hebrew copy (ADR 0004): `{תוכל|תוכלי}` -> the masculine or feminine form.
 * The app knows the learner's gender, so UI and content never show "תוכל/י".
 */
export function heG(text: string, gender: Gender): string {
  return text.replace(GENDERED, (_, m: string, f: string) => (gender === 'f' ? f : m));
}

/** Hebrew slash-gender forms like "תוכל/י", "את/ה", "נשאר/ת" that should be written as `{m|f}` instead. */
export const SLASH_GENDER_RE = /[א-ת]+\/[א-ת]{1,2}(?![א-ת])/;
