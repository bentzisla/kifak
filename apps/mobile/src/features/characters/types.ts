import type { ImageSourcePropType } from 'react-native';

/** The five states of a character (docs/plans/2026-10-ui-redesign.md §5). */
export type CharacterState = 'idle' | 'happy' | 'empathetic' | 'talking' | 'celebrate';

/** One state's images: the half-body figure and a head crop for small portraits. */
export type CharacterImages = { full: ImageSourcePropType; head: ImageSourcePropType };

/** The states a character has art for; `idle` is the one every other state falls back to. */
export type CharacterArtSet = Partial<Record<CharacterState, CharacterImages>> & { idle?: CharacterImages };
