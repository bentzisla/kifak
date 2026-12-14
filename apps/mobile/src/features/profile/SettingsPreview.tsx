import { resolveGender } from '@app/core';
import { View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { Image } from 'expo-image';

import { characterImages } from '@/features/characters/art';
import { bottomCorner, rowFromRight, textAlignStart } from '@/features/lesson/components/layout';
import { AppText, ArabicText, useTheme } from '@/ui';

/** A taught line the preview shows (u03), addressed to the learner, so the address setting visibly changes it. */
const PREVIEW_ITEM = 'c.shu_biddak';

/**
 * The live preview at the top of Settings (the mockup's settings screen): Samira asks a line from the course, and what
 * the learner changes below shows here at once: the address (m/f), the transliteration, the Arabic size and the theme.
 */
export function SettingsPreview() {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const translit = useAppStore((s) => s.prefs.translit);
  const item = lexicon[PREVIEW_ITEM];
  const art = characterImages('samira', 'idle');
  if (!item) return null;
  // A line of the lesson as the lesson draws it (the story chat): Samira's face at the start and a shrink-wrapped bubble
  // beside it on the page, the label above as a section title. A full-width grey card around a short line looked empty
  // and too wide (Ben, 2026-12-14).
  return (
    <View testID="settings-preview" style={{ gap: 8 }}>
      <AppText variant="heSmall" color="textSecondary" style={{ fontFamily: 'Heebo_700Bold', textAlign: textAlignStart }}>
        ככה זה ייראה בשיעור
      </AppText>
      <View style={{ flexDirection: rowFromRight, alignItems: 'flex-end', gap: 8 }}>
        <View style={{ width: 36, height: 36, borderRadius: 18, overflow: 'hidden', backgroundColor: '#EBDCC0' }}>
          {art ? <Image source={art.head} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" accessible={false} /> : null}
        </View>
        <View
          style={{
            flexShrink: 1,
            minWidth: 0,
            borderRadius: 20,
            [bottomCorner('right')]: 6,
            backgroundColor: colorScheme === 'dark' ? c.surface : c.bgSunken,
            paddingHorizontal: 16,
            paddingTop: 6,
            paddingBottom: 8,
          }}
        >
          <ArabicText text={resolveGender(item.text, gender)} size="M" tier={translit === false ? 'T0' : 'T3'} style={{ textAlign: textAlignStart }} />
        </View>
      </View>
    </View>
  );
}
