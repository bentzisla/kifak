import type { ArText, Gender } from '@app/content-schema';
import { heG, resolveGender, type WordGloss } from '@app/core';

/** Grammar items list several examples in one string, joined by this separator (Arabic and transliteration alike). */
export const EXAMPLE_SEPARATOR = ' · ';

export interface ExampleSplit {
  /** One entry per example, gender-resolved. `heTranslit` is '' when the transliteration did not split to match. */
  examples: ArText[];
  /** The whole transliteration line, only when it could not be matched to the examples one to one. */
  translitJoined?: string;
  /** The Hebrew meaning of each example (`heExamples`), one per entry of `examples`; only when the counts match. */
  he?: string[];
}

const parts = (s: string): string[] => s.split(EXAMPLE_SEPARATOR).map((p) => p.trim());

/**
 * Splits an item whose Arabic is a list of examples into one text per example, or undefined when it is a single
 * phrase (no separator), so the caller renders it as before. `heExamples` is the item's Hebrew meaning per example:
 * it is attached when it has exactly one entry per example and ignored otherwise.
 */
export function splitExamples(text: ArText, gender: Gender, heExamples?: readonly string[]): ExampleSplit | undefined {
  const resolved = resolveGender(text, gender);
  if (!resolved.ar.includes(EXAMPLE_SEPARATOR)) return undefined;
  const ar = parts(resolved.ar).filter(Boolean);
  if (ar.length < 2) return undefined;

  const tr = parts(resolved.heTranslit);
  const vocal = resolved.arVocalized ? parts(resolved.arVocalized) : undefined;
  const matched = tr.length === ar.length && tr.every(Boolean);
  const hasVocal = vocal !== undefined && vocal.length === ar.length;

  const examples = ar.map((a, i) => {
    const example: ArText = { ar: a, heTranslit: matched ? tr[i]! : '' };
    if (hasVocal) example.arVocalized = vocal[i]!;
    return example;
  });
  const he = heExamples && heExamples.length === ar.length ? [...heExamples] : undefined;
  const split: ExampleSplit = matched ? { examples } : { examples, translitJoined: resolved.heTranslit };
  if (he) split.he = he;
  return split;
}

/**
 * The gloss of one example row of an intro card, taken from the row itself instead of the lexicon: its own Arabic, its
 * own Hebrew (`heExamples[i]`, learner gender resolved) and its own transliteration. A lexicon lookup goes by spelling
 * and cannot tell `كتبت` "I wrote" from `كتبت` "she wrote". Only a row that is a single word (a slash pair such as
 * `رايح/رايحة` has no space, so it counts) and has its own Hebrew gets one; a multi-word row keeps its per-word lexicon
 * glosses, and so does a row without Hebrew. `example` is a row of `splitExamples` (already gender-resolved).
 */
export function exampleRowGloss(example: ArText, he: string | undefined, gender: Gender, itemId: string): WordGloss | undefined {
  const ar = example.ar.trim();
  const meaning = heG(he ?? '', gender).trim();
  if (!ar || !meaning || /\s/.test(ar)) return undefined;
  return { itemId, ar, he: meaning, heTranslit: example.heTranslit.trim() ? example.heTranslit : undefined };
}
