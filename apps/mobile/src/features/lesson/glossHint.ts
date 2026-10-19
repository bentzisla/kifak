import type { PhraseGloss, TapGloss, WordGloss } from '@app/core';

/**
 * The gloss popup that is open: which tapped word opened it (`id`, one per rendered word, never its text) and the
 * meanings it shows. Pure so the identity rule is unit-tested: two words spelled the same are two tokens.
 */
export interface GlossHint {
  id: string;
  glosses: WordGloss[];
  /** The phrase the word belongs to in this sentence (ADR 0020 §1). */
  phrase?: PhraseGloss;
  /** The words of the phrase, marked together: `group` is the sentence, `from`..`to` word indices in it. */
  span?: { group: string; from: number; to: number };
  /** Showing it before the check is a hint (ADR 0020 §2): the popup offers it first. */
  hint?: boolean;
}

/** Where a tapped word sits: its sentence (`group`) and its index in it. */
export interface GlossPlace {
  group: string;
  index: number;
}

/**
 * The popup after a tap on word `id` whose meanings are `glosses` (and, in context, `tap`): the same word again, or a
 * word without a meaning, closes it.
 */
export function nextGlossHint(
  prev: GlossHint | null,
  id: string,
  glosses: readonly WordGloss[],
  tap?: Pick<TapGloss, 'phrase' | 'span' | 'hint'>,
  place?: GlossPlace,
): GlossHint | null {
  if (glosses.length === 0 && !tap?.phrase) return null;
  if (prev?.id === id) return null;
  return {
    id,
    glosses: [...glosses],
    ...(tap?.phrase ? { phrase: tap.phrase } : {}),
    ...(tap?.span && place ? { span: { group: place.group, ...tap.span } } : {}),
    ...(tap?.hint ? { hint: true } : {}),
  };
}

/** True only for the word that opened the popup. */
export function isGlossActive(activeId: string | null, id: string): boolean {
  return activeId !== null && activeId === id;
}

/**
 * True for a word inside the phrase of the open popup (marked together, as in a story). A hint not yet taken marks
 * only the tapped word: the extent of the phrase is part of the hint.
 */
export function inGlossSpan(hint: GlossHint | null, revealed: boolean, place: GlossPlace | undefined): boolean {
  if (!hint?.span || !place || (hint.hint && !revealed)) return false;
  return hint.span.group === place.group && place.index >= hint.span.from && place.index <= hint.span.to;
}
