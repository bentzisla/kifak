import React from 'react';
import { Platform, View, Text, TextProps, StyleSheet } from 'react-native';
import { useAppStore } from '@/data';
import { useTheme } from './theme';
import { type, space } from './tokens';

// Type definitions for Arabic text content (§10.2)
export interface ArTextLike {
  /** Clean Arabic text (no diacritics) */
  ar: string;
  /** Arabic with full diacritics (فتحة, ضمة, etc.) */
  arVocalized?: string;
  /** Hebrew transliteration */
  heTranslit: string;
  /** Optional gender-based alternatives */
  byGender?: {
    m?: ArTextLike;
    f?: ArTextLike;
  };
}

type ArabicSize = 'S' | 'M' | 'L' | 'XL' | 'Hero';
type Tier = 'T0' | 'T3';

interface ArabicTextProps extends Omit<TextProps, 'style'> {
  /** Arabic text content */
  text: ArTextLike;
  /** Size variant */
  size?: ArabicSize;
  /** Display tier: T0 (ar only) or T3 (arVocalized + heTranslit) */
  tier?: Tier;
  /** Gender for byGender selection */
  gender?: 'm' | 'f';
  /** Color token name */
  color?: string;
  /** Color token of the transliteration line (default `textSecondary`; light on a deep fill). */
  translitColor?: string;
  style?: TextProps['style'];
}

/**
 * Ends every start-aligned Arabic line on Android. In a box that takes its width from its text (a chat bubble) the line is
 * measured and then laid out in that width rounded to whole pixels, and a pixel less wraps the last word to a second line
 * that is cut off (a learner's report on u35.l5, 2026-12: عندها كتير without كتير). The space is measured with the line but
 * may hang past its end, so the words always have room to spare.
 */
export const LINE_SLACK = Platform.OS === 'android' ? ' ' : '';

// Map sizes to Arabic type styles
const sizeToArStyle: Record<ArabicSize, keyof typeof type> = {
  'S': 'arS',
  'M': 'arM',
  'L': 'arL',
  'XL': 'arXL',
  'Hero': 'arHero',
};

// Map sizes to transliteration type styles
const sizeToTrStyle: Record<ArabicSize, keyof typeof type> = {
  'S': 'trS',
  'M': 'trM',
  'L': 'trL',
  'XL': 'trL',
  'Hero': 'trL',
};

// Only what does not depend on the size, scale or theme; those are applied inline per render.
const styles = StyleSheet.create({
  arabicText: {
    writingDirection: 'rtl',
    includeFontPadding: false,
    maxWidth: '100%',
    // The line takes the column's width and aligns its text (natural: right for Arabic; or centred by the caller's
    // `textAlign`), never its own measured width: Android could lay a shrink-wrapped line out a pixel narrower than it
    // measured, wrap the last word to a second line and clip it (a learner's report, 2026-12-19: the correct answer
    // كلّ عام وإنتو بخير showed without بخير).
    alignSelf: 'stretch',
  },
  translitText: {
    writingDirection: 'rtl',
    marginTop: space.s1,
  },
  container: {
    // No `flex: 0` here: on web it means flex-basis 0, which collapsed the box and made the next sibling overlap.
    // minWidth 0 lets a long line wrap inside a flex row instead of overflowing the screen.
    alignItems: 'flex-start',
    alignSelf: 'stretch',
    maxWidth: '100%',
    minWidth: 0,
  },
  centered: { alignItems: 'center' },
});

/**
 * ArabicText: displays Arabic content with optional vocalization and Hebrew transliteration.
 * Handles tier variants (T0: clean ar, T3: arVocalized + heTranslit).
 * Respects RTL direction and proper line height for diacritics.
 * (§10 of design system)
 */
export function ArabicText({
  text: inputText,
  size = 'M',
  tier = 'T3',
  gender,
  color = 'text',
  translitColor = 'textSecondary',
  style,
  ...props
}: ArabicTextProps) {
  const { theme } = useTheme();
  const scale = useAppStore((s) => s.prefs.arabicScale);

  // Select text based on gender
  let text = inputText;
  if (gender && inputText.byGender?.[gender]) {
    text = inputText.byGender[gender];
  }

  const baseStyle = type[sizeToArStyle[size]];
  const arStyle = { ...baseStyle, fontSize: baseStyle.fontSize * scale, lineHeight: baseStyle.lineHeight * scale };
  const trStyle = type[sizeToTrStyle[size]];
  const textColor = theme.colors[color as keyof typeof theme.colors] ?? theme.colors.text;

  // Determine which Arabic variant to display
  const arText = tier === 'T3' && text.arVocalized ? text.arVocalized : text.ar;
  const showTranslit = tier === 'T3';

  if (!text.heTranslit && showTranslit) {
    // Dev error: missing transliteration in T3 mode
    console.warn('[ArabicText] Transliteration requested (T3) but heTranslit is missing', text);
  }

  const paddingVertical = (arStyle.lineHeight - arStyle.fontSize) / 2;
  const centered = StyleSheet.flatten(style)?.textAlign === 'center';

  return (
    // `textAlign: 'center'` on the Arabic line centres the whole stack (the line shrinks to its text inside the column).
    <View style={[styles.container, centered && styles.centered]}>
      <Text
        accessibilityLanguage="ar"
        {...props}
        style={[
          styles.arabicText,
          {
            fontFamily: arStyle.fontFamily,
            fontSize: arStyle.fontSize,
            lineHeight: arStyle.lineHeight,
            color: textColor,
            paddingTop: paddingVertical,
            paddingBottom: paddingVertical,
          },
          style,
        ]}
        allowFontScaling
      >
        {arText}
        {centered ? '' : LINE_SLACK}
      </Text>
      {showTranslit && text.heTranslit && (
        <Text
          style={[
            styles.translitText,
            centered && { textAlign: 'center' },
            {
              fontFamily: trStyle.fontFamily,
              fontSize: trStyle.fontSize,
              lineHeight: trStyle.lineHeight,
              color: theme.colors[translitColor as keyof typeof theme.colors] ?? theme.colors.textSecondary,
            },
          ]}
          allowFontScaling
        >
          {text.heTranslit}
        </Text>
      )}
    </View>
  );
}
