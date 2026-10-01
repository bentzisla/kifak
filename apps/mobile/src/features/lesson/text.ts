import type { ArText, Gender } from '@app/content-schema';
import { itemsForArabic, resolveGender } from '@app/core';

import { lexicon } from '@/data';

const ARABIC_RE = /[؀-ۿ]/;
export const hasArabic = (s: string): boolean => ARABIC_RE.test(s);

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

/** Hebrew transliteration of a single Arabic word/phrase if it is a lexicon form. */
export function lexiconTranslit(ar: string, gender: Gender): string | undefined {
  const id = itemsForArabic([ar], lexicon)[0];
  const item = id ? lexicon[id] : undefined;
  return item ? resolveGender(item.text, gender).heTranslit : undefined;
}

/** Hebrew meaning of an Arabic text if it is a lexicon item. */
export function lexiconMeaning(ar: string): string | undefined {
  const id = itemsForArabic([ar], lexicon)[0];
  return id ? lexicon[id]?.he[0] : undefined;
}

/**
 * Per-word transliteration for the words of `text` (already gender-resolved). Aligned by position when the
 * transliteration has the same number of words; otherwise falls back to lexicon forms per word.
 */
export function translitByWord(text: ArText, gender: Gender, extraWords: readonly string[] = []): Map<string, string> {
  const out = new Map<string, string>();
  const ar = words(text.ar);
  const tr = words(text.heTranslit);
  if (ar.length === tr.length) ar.forEach((w, i) => out.set(w, tr[i]!));
  for (const w of [...ar, ...extraWords]) {
    if (!out.has(w)) {
      const t = lexiconTranslit(w, gender);
      if (t) out.set(w, t);
    }
  }
  return out;
}
