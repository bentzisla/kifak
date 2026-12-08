import type { ArText, Gender } from '@app/content-schema';
import { itemHeForForm, itemsForArabic } from '@app/core';

import { lexicon } from '@/data';

import { formTranslit } from './formTranslit';
import { inlineTranslit, wordTranslits } from './inlineTranslit';

export { hasArabic, isArabicAnswer } from './arabicAnswer';

/** Deterministic PRNG (mulberry32) seeded by a string, so tile order is stable across re-renders. */
function rng(seed: string): () => number {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  let a = h >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seededShuffle<T>(items: readonly T[], seed: string): T[] {
  const out = [...items];
  const rand = rng(seed);
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export const words = (s: string): string[] => s.split(/\s+/).filter(Boolean);

/** Hebrew transliteration of a single Arabic word/phrase if it is a lexicon form (the shown gender form wins). */
export function lexiconTranslit(ar: string, gender: Gender): string | undefined {
  return formTranslit(ar, gender, lexicon);
}

/** Hebrew meaning of an Arabic text if it is a lexicon item. */
export function lexiconMeaning(ar: string, gender: Gender = 'm'): string | undefined {
  const id = itemsForArabic([ar], lexicon)[0];
  const item = id ? lexicon[id] : undefined;
  return item ? itemHeForForm(item, ar, gender) : undefined;
}

/** Per-word transliteration for the tiles of `text` (already gender-resolved) and its distractors: `wordTranslits`. */
export function translitByWord(text: ArText, gender: Gender, extraWords: readonly string[] = []): Map<string, string> {
  return wordTranslits(text, gender, extraWords, lexicon);
}

/** The transliteration beside Arabic quoted in an explanation: `inlineTranslit`. */
export function explanationTranslit(run: string, gender: Gender, context: readonly ArText[] = []): string | undefined {
  return inlineTranslit(run, gender, lexicon, context);
}
