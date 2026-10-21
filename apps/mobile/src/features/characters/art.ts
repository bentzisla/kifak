import { characterArt } from './art.generated';
import type { CharacterImages, CharacterState } from './types';

export type { CharacterState } from './types';

/**
 * The image of a character in a state, or undefined when the character has no art yet (the caller shows the initial in an
 * arch). A missing state falls back to `idle`: art arrives state by state (docs/plans/2026-10-ui-redesign.md §5).
 */
export function characterImages(id: string, state: CharacterState = 'idle'): CharacterImages | undefined {
  const set = characterArt[id];
  if (!set) return undefined;
  return set[state] ?? set.idle;
}

export function hasCharacterArt(id: string): boolean {
  return !!characterArt[id]?.idle;
}
