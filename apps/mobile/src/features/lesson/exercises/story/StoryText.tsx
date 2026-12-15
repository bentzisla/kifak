import type { ArText } from '@app/content-schema';
import { Pressable, Text, View, type TextStyle } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, fonts, type, useTheme } from '@/ui';

import { useTranslitFade } from '../../components/useTranslitFade';
import { alignStart, textAlignStart } from '../../components/layout';
import { glossTokens } from '../../components/WordGloss';
import { phraseIndexAt } from '../../storyFlow';

type Phrase = { ar: string; he: string };

/**
 * The Arabic of one story line, from the start edge, with its transliteration under it. A tap on a word marks the whole
 * phrase it belongs to (`phrases`, ADR 0014 §4) in the unit colour and the shell shows that phrase's Hebrew. Nothing marks
 * a word at rest: a dotted line reads as letter dots (audit LIVE-01) and Android draws an underline in the text colour,
 * so a line of underlined words looked struck through; the title block says words can be tapped instead.
 */
export function StoryText({
  text,
  phrases,
  showTranslit,
  activePhrase,
  onPhrase,
  testID,
}: {
  text: ArText;
  phrases: readonly Phrase[];
  showTranslit: boolean;
  activePhrase: number | null;
  onPhrase: (phraseIndex: number) => void;
  testID?: string;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const scale = useAppStore((s) => s.prefs.arabicScale);
  const fade = useTranslitFade(text, 'm', showTranslit);
  const translit = showTranslit && !fade.hidden;
  const base = type.arS;
  const arStyle: TextStyle = {
    fontFamily: base.fontFamily,
    fontSize: base.fontSize * scale,
    lineHeight: base.lineHeight * scale,
    color: c.text,
    writingDirection: 'rtl',
  };
  const tokens = glossTokens(text, translit);
  const phraseOf = tokens.map((_, i) => phraseIndexAt({ text, phrases: [...phrases], speaker: '' }, i));
  return (
    <View style={{ alignSelf: 'stretch', maxWidth: '100%', minWidth: 0, gap: 0 }} testID={testID}>
      <Text style={[arStyle, { textAlign: textAlignStart, maxWidth: '100%' }]} accessibilityLanguage="ar">
        {tokens.map((t, i) => {
          const p = phraseOf[i]!;
          const on = p >= 0 && p === activePhrase;
          const joined = i > 0 && p >= 0 && phraseOf[i - 1] === p;
          return (
            <Text key={`${t.token}-${i}`}>
              {i > 0 && !joined ? ' ' : ''}
              <Text
                onPress={p >= 0 ? () => onPhrase(p) : undefined}
                selectable={false}
                accessibilityRole={p >= 0 ? 'button' : undefined}
                accessibilityLabel={p >= 0 ? `תרגום: ${phrases[p]!.he}` : undefined}
                testID="story-word"
                // Colour and weight only, never a background: Android paints a nested Text's background over the whole line box.
                style={[arStyle, on ? { color: c.primary, fontFamily: fonts.fontAr[700] } : null]}
              >
                {(joined ? ' ' : '') + t.display}
              </Text>
            </Text>
          );
        })}
      </Text>
      {translit && text.heTranslit ? (
        <AppText variant="trS" color="textSecondary" style={{ textAlign: textAlignStart, alignSelf: 'stretch' }}>
          {text.heTranslit}
        </AppText>
      ) : null}
      {fade.hidden ? (
        <Pressable
          testID="translit-reveal"
          accessibilityRole="button"
          accessibilityLabel="הצגת התעתיק"
          hitSlop={12}
          onPress={fade.reveal}
          style={{ paddingVertical: 4, alignSelf: alignStart }}
        >
          <AppText variant="heCaption" color="primary" style={{ fontFamily: fonts.fontUi[700] }}>
            הצגת התעתיק
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}
