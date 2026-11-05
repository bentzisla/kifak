import { resolveGender } from '@app/core';
import { View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { CharacterArt } from '@/features/characters/CharacterArt';
import { alignStart, textAlignStart } from '@/features/lesson/components/layout';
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
  if (!item) return null;
  return (
    <View
      testID="settings-preview"
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3, borderRadius: 18, backgroundColor: colorScheme === 'dark' ? c.surface : c.bgSunken, padding: theme.space.s3 }}
    >
      <CharacterArt id="samira" width={40} crop="head" />
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <AppText variant="heCaption" color="textTertiary">
          ככה זה ייראה בשיעור
        </AppText>
        {/* "By stage" shows the transliteration here: it is what a new learner sees. */}
        {/* Shrink-wrapped at the start edge, so the transliteration sits under the Arabic (as in a chat bubble). */}
        <View style={{ alignSelf: alignStart, maxWidth: '100%' }}>
          <ArabicText text={resolveGender(item.text, gender)} size="S" tier={translit === false ? 'T0' : 'T3'} style={{ textAlign: textAlignStart }} />
        </View>
      </View>
    </View>
  );
}
