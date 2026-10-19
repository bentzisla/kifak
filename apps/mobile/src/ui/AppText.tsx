import React from 'react';
import { Text, TextProps, StyleSheet } from 'react-native';
import { splitRich } from '@app/core';
import { arabicFaceScale } from './fonts';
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

  return (
    <Text
      {...props}
      style={[styles.text, style]}
      allowFontScaling
    >
      {typeof children === 'string' ? renderRich(children, typeStyle.fontSize) : children}
    </Text>
  );
}

/** `{ar:…}` -> Arabic face (own bidi run, so the letters never flip), `{b:…}` -> bold; plain strings pass through. */
function renderRich(s: string, fontSize: number): React.ReactNode {
  if (!s.includes('{')) return s;
  const parts = splitRich(s);
  if (parts.length === 1 && parts[0]!.type === 'text') return s;
  return parts.map((p, i) =>
    p.type === 'ar' ? (
      <Text key={i} style={{ fontFamily: type.arS.fontFamily, fontSize: (fontSize + 3) * arabicFaceScale() }}>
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
