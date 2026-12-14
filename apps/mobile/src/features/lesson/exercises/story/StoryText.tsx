import type { ArText } from '@app/content-schema';
import { Pressable, Text, View, type TextStyle } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, fonts, space, type, useTheme } from '@/ui';

import { useTranslitFade } from '../../components/useTranslitFade';
import { alignStart, textAlignStart } from '../../components/layout';
import { glossTokens } from '../../components/WordGloss';
import { phraseIndexAt } from '../../storyFlow';

type Phrase = { ar: string; he: string };

/**
 * The Arabic of one story line. A tap on a word marks the whole phrase it belongs to (`phrases`, ADR 0014 §4) and
 * the shell shows that phrase's Hebrew; the per-word gloss of the lexicon is not used in a story. The transliteration
 * under the Arabic follows `showTranslit` (and its fade, as in `ArabicBlock`).
 */
export function StoryText({
  text,
  phrases,
  showTranslit,
  size,
  align,
  activePhrase,
  onPhrase,
  testID,
  onFill = false,
}: {
  text: ArText;
  phrases: readonly Phrase[];
  showTranslit: boolean;
  size: 'S' | 'M';
  align: 'center' | 'start';
  activePhrase: number | null;
  onPhrase: (phraseIndex: number) => void;
  testID?: string;
  /** On a deep sea bubble (the second speaker in the story chat): light text, light underline. */
  onFill?: boolean;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const scale = useAppStore((s) => s.prefs.arabicScale);
  const fade = useTranslitFade(text, 'm', showTranslit);
  const translit = showTranslit && !fade.hidden;
  const base = type[size === 'S' ? 'arS' : 'arM'];
  const tr = type[size === 'S' ? 'trS' : 'trM'];
  const arStyle: TextStyle = {
    fontFamily: base.fontFamily,
    fontSize: base.fontSize * scale,
    lineHeight: base.lineHeight * scale,
    color: onFill ? c.onPrimaryFill : c.text,
    writingDirection: 'rtl',
  };
  const tokens = glossTokens(text, translit);
  const phraseOf = tokens.map((_, i) => phraseIndexAt({ text, phrases: [...phrases], speaker: '' }, i));
  const textAlign = align === 'center' ? 'center' : textAlignStart;
  return (
    <View style={{ alignSelf: 'stretch', maxWidth: '100%', minWidth: 0, gap: space.s1 }} testID={testID}>
      <Text style={[arStyle, { textAlign, maxWidth: '100%' }]} accessibilityLanguage="ar">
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
                // The tapped phrase is marked by colour and a solid underline, never a background: Android paints a nested
                // Text's background over the whole line box (tall blocks), as WordGloss learned in 1.9.41.
                style={[
                  arStyle,
                  // No line under every word at rest: Android draws an underline in the text's own colour (it ignores
                  // textDecorationColor), so every line of the story was struck through in black (Ben, 2026-12-14). The
                  // tapped phrase still takes the unit colour and a solid underline.
                  on
                    ? {
                        color: onFill ? c.onPrimaryFill : c.primary,
                        fontFamily: fonts.fontAr[700],
                        textDecorationLine: 'underline',
                        textDecorationStyle: 'solid',
                        textDecorationColor: onFill ? c.onPrimaryFill : c.primary,
                      }
                    : null,
                ]}
              >
                {(joined ? ' ' : '') + t.display}
              </Text>
            </Text>
          );
        })}
      </Text>
      {translit && text.heTranslit ? (
        <AppText variant={size === 'S' ? 'trS' : 'trM'} color={onFill ? 'onPrimaryFillMuted' : 'textSecondary'} style={{ textAlign, alignSelf: 'stretch', fontSize: tr.fontSize, lineHeight: tr.lineHeight }}>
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
          style={{ paddingVertical: space.s2, alignSelf: align === 'center' ? 'center' : alignStart }}
        >
          <AppText variant="heCaption" color={onFill ? 'onPrimaryFill' : 'primary'} style={{ textDecorationLine: 'underline' }}>
            הצגת התעתיק
          </AppText>
        </Pressable>
      ) : null}
    </View>
  );
}
