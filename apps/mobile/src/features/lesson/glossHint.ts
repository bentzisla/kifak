import type { WordGloss } from '@app/core';

/**
 * The gloss popup that is open: which tapped word opened it (`id`, one per rendered word, never its text) and the
 * meanings it shows. Pure so the identity rule is unit-tested: two words spelled the same are two tokens.
 */
export interface GlossHint {
  id: string;
  glosses: WordGloss[];
}

/** The popup after a tap on word `id` whose meanings are `glosses`: the same word again, or a word without a meaning, closes it. */
export function nextGlossHint(prev: GlossHint | null, id: string, glosses: readonly WordGloss[]): GlossHint | null {
  if (glosses.length === 0) return null;
  if (prev?.id === id) return null;
  return { id, glosses: [...glosses] };
}

/** True only for the word that opened the popup. */
export function isGlossActive(activeId: string | null, id: string): boolean {
  return activeId !== null && activeId === id;
}
