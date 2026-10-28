import type { Exercise } from '@app/content-schema';
import { glossHintMode, type GlossHintMode, type PhraseGloss, type TapGloss } from '../text/context-gloss';
import type { WordGloss } from '../text/word-gloss';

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
  /** The tapped word's sentence and index, when it was tapped in a sentence. */
  place?: GlossPlace;
}

/** A production hint that was shown (ADR 0020 §5): the Arabic it showed, its meaning, and the prompt words it covers. */
export interface RevealedHint {
  ar: string;
  he: string;
  itemId?: string;
  group: string;
  from: number;
  to: number;
}

/** The hint `h` as a revealed entry, or undefined when it is not a hint shown in a sentence. */
export function revealedOf(h: GlossHint | null): RevealedHint | undefined {
  if (!h?.hint || !h.place) return undefined;
  const shown = h.phrase ?? h.glosses[0];
  if (!shown) return undefined;
  const range = h.span && h.span.group === h.place.group ? h.span : { from: h.place.index, to: h.place.index };
  return { ar: shown.ar, he: shown.he, ...(shown.itemId ? { itemId: shown.itemId } : {}), group: h.place.group, from: range.from, to: range.to };
}

/** Adds `r` unless the same Arabic was already revealed for the same words. */
export function withRevealed(list: readonly RevealedHint[], r: RevealedHint | undefined): RevealedHint[] {
  if (!r || list.some((x) => x.ar === r.ar && x.group === r.group && x.from === r.from)) return [...list];
  return [...list, r];
}

/** True for a prompt word inside a revealed hint (it keeps its "רמז" mark until the exercise ends). */
export function isRevealedAt(list: readonly RevealedHint[], place: GlossPlace): boolean {
  return list.some((r) => r.group === place.group && place.index >= r.from && place.index <= r.to);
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
    ...(place ? { place: { group: place.group, index: place.index } } : {}),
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

/**
 * What a hint taken before the check costs when the answer is submitted (ADR 0020 §3, §5): the gloss rules of
 * `glossHintMode`, plus `speak_respond`, whose "הצגת התשובה" shows the expected answer before the learner says it (I10):
 * a hint for the whole exercise (`hard`, no first-try success), though its glosses are no hint.
 */
export function submitHintMode(kind: Exercise['kind']): GlossHintMode {
  return kind === 'speak_respond' ? 'exercise' : glossHintMode(kind, false);
}
