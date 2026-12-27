import { resolveGender } from '@app/core';
import { View } from 'react-native';

import { lexicon, useAppStore } from '@/data';
import { Image } from 'expo-image';

import { characterImages } from '@/features/characters/art';
import { alignStart, textAlignStart } from '@/features/lesson/components/layout';
import { mkFont, mkLine, mkRadius, AppText, ArabicText, mk, useTheme } from '@/ui';

/** A taught line the preview shows (u03), addressed to the learner, so the address setting visibly changes it. */
const PREVIEW_ITEM = 'c.shu_biddak';

/**
 * The live preview in Settings: Samira asks a line from the course, and the address (m/f), the transliteration, the
 * Arabic size and the theme show here at once. It sits right under "גודל הערבית", the setting it is looked at for: at the
 * top of the screen it was out of sight while the size was changed (a learner's report, 2026-12).
 */
export function SettingsPreview() {
  const { theme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const translit = useAppStore((s) => s.prefs.translit);
  const item = lexicon[PREVIEW_ITEM];
  const art = characterImages('samira', 'idle');
  if (!item) return null;
  return (
    <View
      testID="settings-preview"
      style={{ flexDirection: 'row', alignItems: 'center', gap: mk(10), borderRadius: mkRadius(14), backgroundColor: c.bg, paddingVertical: mk(8), paddingHorizontal: mk(10), marginBottom: mk(10) }}
    >
      {/* The mockup's `.prev .av`: a round face on sand. */}
      <View style={{ width: mk(40), height: mk(40), borderRadius: mkRadius(20), overflow: 'hidden', backgroundColor: '#EBDCC0' }}>
        {art ? <Image source={art.head} style={{ width: '100%', height: '100%' }} contentFit="cover" contentPosition="top" accessible={false} /> : null}
      </View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <AppText variant="heCaption" color="textTertiary" style={{ fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(10.5), lineHeight: mkLine(15) }}>
          ככה זה ייראה בשיעור
        </AppText>
        {/* "By stage" shows the transliteration here: it is what a new learner sees. */}
        {/* Shrink-wrapped at the start edge, so the transliteration sits under the Arabic (as in a chat bubble). */}
        <View style={{ alignSelf: alignStart, maxWidth: '100%' }}>
          {/* No extra padding above and below the Arabic line (ArabicText adds half the leading on each side for a line
              that stands alone): its 50 dp line already clears the vowel marks, and the padding made the card twice as
              tall as its content (Ben, 2026-12-14: "make it less tall"). */}
          <ArabicText text={resolveGender(item.text, gender)} size="M" tier={translit === false ? 'T0' : 'T3'} style={{ textAlign: textAlignStart, paddingTop: 0, paddingBottom: 0 }} />
        </View>
      </View>
    </View>
  );
}
