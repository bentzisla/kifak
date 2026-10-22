import React from 'react';
import { Text, TextProps, StyleSheet } from 'react-native';
import { heG, splitRich } from '@app/core';
import { useAppStore } from '@/data';
import { hasInlineArabic, inlineArabicFontSize, lineHeightWithInlineArabic } from './inlineArabic';
import { useTheme } from './theme';
import { fonts, type } from './tokens';

type TypeVariant = keyof typeof type;

interface AppTextProps extends Omit<TextProps, 'style'> {
  /** Typography variant from the type scale (e.g., 'heBody', 'heH1') */
  variant?: TypeVariant;
  /** Color token name (e.g., 'text', 'textSecondary') */
  color?: keyof typeof type extends never ? never : string;
  children: React.ReactNode;
  style?: TextProps['style'];
}

/**
 * AppText: Hebrew UI text component with type scale variants.
 * RTL-safe: uses Hebrew text direction.
 */
export function AppText({
  variant = 'heBody',
  color = 'text',
  children,
  style,
  ...props
}: AppTextProps) {
  const { theme } = useTheme();
  // Learner-gendered copy (`{תוכל|תוכלי}`) resolves here, so every screen can write it inline.
  const gender = useAppStore((s) => s.prefs.addressGender);
  if (typeof children === 'string' && children.includes('|')) children = heG(children, gender ?? 'm');
  const typeStyle = type[variant as TypeVariant];
  const textColor = theme.colors[color as keyof typeof theme.colors] ?? theme.colors.text;

  const styles = StyleSheet.create({
    text: {
      fontFamily: typeStyle.fontFamily,
      fontSize: typeStyle.fontSize,
      lineHeight: typeStyle.lineHeight,
      color: textColor,
      writingDirection: 'rtl',
    },
  });

  // A caller may resize the text through `style`; inline Arabic follows the size actually drawn.
  const flat = StyleSheet.flatten(style) ?? {};
  const fontSize = typeof flat.fontSize === 'number' ? flat.fontSize : typeStyle.fontSize;
  const lineHeight = typeof flat.lineHeight === 'number' ? flat.lineHeight : typeStyle.lineHeight;
  const rich = typeof children === 'string' && hasInlineArabic(children);

  return (
    <Text
      {...props}
      style={[styles.text, style, rich && { lineHeight: lineHeightWithInlineArabic(fontSize, lineHeight) }]}
      allowFontScaling
    >
      {typeof children === 'string' ? renderRich(children, inlineArabicFontSize(fontSize)) : children}
    </Text>
  );
}

/** `{ar:…}` -> Arabic face (own bidi run, so the letters never flip), `{b:…}` -> bold; plain strings pass through. */
function renderRich(s: string, arabicSize: number): React.ReactNode {
  if (!s.includes('{')) return s;
  const parts = splitRich(s);
  if (parts.length === 1 && parts[0]!.type === 'text') return s;
  return parts.map((p, i) =>
    p.type === 'ar' ? (
      <Text key={i} style={{ fontFamily: type.arS.fontFamily, fontSize: arabicSize }}>
        {p.text}
      </Text>
    ) : p.type === 'b' ? (
      <Text key={i} style={{ fontFamily: fonts.fontUi[700] }}>
        {p.text}
      </Text>
    ) : (
      p.text
    ),
  );
}
