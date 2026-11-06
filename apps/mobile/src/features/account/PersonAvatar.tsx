import { Image } from 'expo-image';
import { useState } from 'react';
import { Text, View } from 'react-native';

import { fonts, light, mk } from '@/ui';

import { initialsOf, toneIndex } from './avatar';

const SIZES = { xs: mk(28), sm: mk(36), md: mk(36), lg: 88, xl: 120 } as const;
export type AvatarSize = keyof typeof SIZES;

/** The mockup's `.fav`: a solid unit colour (lapis, orange, plum, olive, sea) with a white initial, by a stable hash of the user id. */
const TONES = ['#2B47D0', '#E2672A', '#8A2C5C', '#53701F', '#0B6A7A'] as const;

/** The fixed tone of a person's avatar. */
export const avatarTone = (userId: string): string => TONES[toneIndex(userId)]!;

/**
 * A round avatar: the initials on a tone fixed per user id. `showPhoto` only for a person the learner has an active
 * relationship with (themselves, or someone they follow): search results, invitations and requests stay on initials
 * (docs/screens/account.md §3.5). A photo that fails to load, or no network, falls back to the initials quietly.
 * Decorative: the name is always written next to it.
 */
export function PersonAvatar({
  name,
  userId,
  size = 'md',
  photoUrl,
  showPhoto = false,
}: {
  name: string;
  userId: string;
  size?: AvatarSize;
  photoUrl?: string | null;
  showPhoto?: boolean;
}) {
  const [failed, setFailed] = useState(false);
  const px = SIZES[size];
  const tone = TONES[toneIndex(userId)]!;
  const photo = showPhoto && photoUrl && !failed ? photoUrl : null;
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        width: px,
        height: px,
        borderRadius: px / 2,
        overflow: 'hidden',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: tone,
      }}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: px, height: px }} contentFit="cover" onError={() => setFailed(true)} />
      ) : (
        <Text style={{ textAlign: 'center', color: light.onPrimaryFill, fontFamily: fonts.fontUi[900], fontSize: Math.round(px * 0.42), lineHeight: Math.round(px * 0.6) }}>
          {initialsOf(name)}
        </Text>
      )}
    </View>
  );
}
