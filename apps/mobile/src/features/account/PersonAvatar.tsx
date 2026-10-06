import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';

import { AppText, useTheme, type Theme } from '@/ui';

import { initialsOf, toneIndex } from './avatar';

const SIZES = { sm: 40, md: 56, lg: 88, xl: 120 } as const;
export type AvatarSize = keyof typeof SIZES;

/** The three soft tones of the level map (LearnScreen `sectionTone`), picked by a stable hash of the user id. */
const TONES = [
  { bg: 'primarySoft', fg: 'onPrimarySoft' },
  { bg: 'warningSoft', fg: 'onWarningSoft' },
  { bg: 'successSoft', fg: 'onSuccessSoft' },
] as const satisfies readonly { bg: keyof Theme['colors']; fg: keyof Theme['colors'] }[];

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
  const { theme } = useTheme();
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
        backgroundColor: theme.colors[tone.bg],
      }}
    >
      {photo ? (
        <Image source={{ uri: photo }} style={{ width: px, height: px }} contentFit="cover" onError={() => setFailed(true)} />
      ) : (
        <AppText variant={px >= 88 ? 'heH2' : 'heH3'} color={tone.fg} style={{ textAlign: 'center' }}>
          {initialsOf(name)}
        </AppText>
      )}
    </View>
  );
}
