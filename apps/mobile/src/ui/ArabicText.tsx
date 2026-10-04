import React from 'react';
import { View, Text, TextProps, StyleSheet } from 'react-native';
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
  /** Layout mode */
  layout?: 'stacked' | 'inline' | 'wordAligned';
  /** Color token name */
  color?: string;
  /** Optional audio playback button */
  playable?: boolean;
  /** Long-tap on word behavior */
  wordTap?: 'translate';
  style?: TextProps['style'];
}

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
  layout = 'stacked',
  color = 'text',
  playable,
  wordTap,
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

  const styles = StyleSheet.create({
    arabicText: {
      fontFamily: arStyle.fontFamily,
      fontSize: arStyle.fontSize,
      lineHeight: arStyle.lineHeight,
      color: textColor,
      writingDirection: 'rtl',
      paddingTop: paddingVertical,
      paddingBottom: paddingVertical,
      includeFontPadding: false,
      maxWidth: '100%',
    },
    translitText: {
      fontFamily: trStyle.fontFamily,
      fontSize: trStyle.fontSize,
      lineHeight: trStyle.lineHeight,
      color: theme.colors.textSecondary,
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
  });

  if (layout === 'stacked' || !showTranslit) {
    return (
      <View style={styles.container}>
        <Text
          {...props}
          style={[styles.arabicText, style]}
          allowFontScaling
        >
          {arText}
        </Text>
        {showTranslit && text.heTranslit && (
          <Text
            style={styles.translitText}
            allowFontScaling
          >
            {text.heTranslit}
          </Text>
        )}
      </View>
    );
  }

  // For inline/wordAligned layouts, render in one text node (§3.3)
  // In production, this would handle word-by-word stacking
  return (
    <Text
      {...props}
      style={[styles.arabicText, style]}
      allowFontScaling
    >
      {arText}
      {showTranslit && text.heTranslit && (
        <>
          {'\n'}
          <Text style={styles.translitText}>
            {text.heTranslit}
          </Text>
        </>
      )}
    </Text>
  );
}
