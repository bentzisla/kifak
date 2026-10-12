import type { Gender, LexiconItem } from '@app/content-schema';
import { allForms, itemsForArabic, normalizeArabic, resolveGender } from '@app/core';

/** Keeps vowel marks (they tell إنتَ from إنتِ) but drops punctuation, so «وإنتِ؟» equals «وإنتِ». Pure. */
const formKey = (s: string): string =>
  s
    .replace(/[^\p{L}\p{N}\p{M}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();

/** Same as formKey but only trailing marks are dropped, so a frame with a blank (___، وإنتِ) differs from the bare chunk. */
const tightKey = (s: string): string => s.replace(/[\s؟?!.،,]+$/u, '').trim();

const GENDERS = ['m', 'f'] as const;

/**
 * Hebrew transliteration of an Arabic word/phrase if it is a lexicon form. For an item with gender variants the
 * variant that was SHOWN decides (vowel marks first, then the normalized spelling); the learner's gender only breaks
 * a tie when neither or both variants match.
 */
export function formTranslit(
  ar: string,
  gender: Gender,
  lexicon: Record<string, LexiconItem>,
): string | undefined {
  // Several items can share a normalized spelling (the frame «___، وإنتِ؟» and the chunk «وإنتِ؟»): prefer the one whose
  // own form is spelled exactly like what is shown.
  const items = itemsForArabic([ar], lexicon).flatMap((id) => (lexicon[id] ? [lexicon[id]!] : []));
  const item =
    items.find((it) => allForms(it.text).some((f) => tightKey(f.ar) === tightKey(ar))) ?? items[0];
  if (!item) return undefined;
  const variants = item.text.byGender;
  if (variants?.m && variants.f) {
    const exact = GENDERS.filter((g) => formKey(variants[g]!.ar) === formKey(ar));
    if (exact.length === 1) return variants[exact[0]!]!.heTranslit;
    const loose = GENDERS.filter((g) => normalizeArabic(variants[g]!.ar) === normalizeArabic(ar));
    if (loose.length === 1) return variants[loose[0]!]!.heTranslit;
  }
  return resolveGender(item.text, gender).heTranslit;
}
