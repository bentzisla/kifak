import { Image } from 'expo-image';
import { View } from 'react-native';

import { ArchFrame } from '@/ui';

import { characterImages, type CharacterState } from './art';

/**
 * A character in the stone arch (docs/plans/2026-10-ui-redesign.md §5, R9): the AI art Ben approved, cut out and bundled
 * (`tools/char-art`), at `width` dp; the arch is 1.2 × as high. `crop` "full" shows the half-body figure (welcome, Lesson
 * Complete), "head" a head crop for small portraits. Without art for the character, the arch shows `initial` (or nothing).
 */
export function CharacterArt({
  id,
  state = 'idle',
  width,
  crop = 'full',
  initial,
  label,
  testID,
}: {
  id: string;
  state?: CharacterState;
  width: number;
  crop?: 'full' | 'head';
  initial?: string;
  /** Spoken name; the art itself is decorative. */
  label?: string;
  testID?: string;
}) {
  const art = characterImages(id, state);
  if (!art) return <ArchFrame width={width} initial={initial} testID={testID} accessibilityLabel={label} />;
  const height = Math.round(width * 1.2);
  return (
    <ArchFrame width={width} testID={testID} accessible={!!label} accessibilityRole={label ? 'image' : undefined} accessibilityLabel={label}>
      <View style={{ width, height: crop === 'head' ? height : Math.round(height * 0.96), alignSelf: 'center' }}>
        <Image
          source={crop === 'head' ? art.head : art.full}
          style={{ width: '100%', height: '100%' }}
          contentFit={crop === 'head' ? 'cover' : 'contain'}
          contentPosition={crop === 'head' ? 'top' : 'bottom'}
          transition={0}
          accessible={false}
        />
      </View>
    </ArchFrame>
  );
}
