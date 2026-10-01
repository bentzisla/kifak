import React from 'react';
import { Text, TextProps, StyleSheet } from 'react-native';
import { useTheme } from './theme';
import { type } from './tokens';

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
      fontWeight: typeStyle.fontWeight,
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
      {children}
    </Text>
  );
}
