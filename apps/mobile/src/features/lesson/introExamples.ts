import type { ArText, Gender } from '@app/content-schema';
import { resolveGender } from '@app/core';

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
