import React from 'react';
import { View, ViewProps, Pressable, GestureResponderEvent } from 'react-native';
import { useTheme } from './theme';
import { elevation, space, radius, surfaceShadow } from './tokens';

type CardVariant = 'flat' | 'raised' | 'outlined' | 'soft' | 'tip' | 'pressable';

interface CardProps extends Omit<ViewProps, 'style' | 'onPress'> {
  variant?: CardVariant;
  children: React.ReactNode;
  selected?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  style?: ViewProps['style'];
}

/**
 * Card: container with variants ("fewer boxes, more air", docs/plans/2026-10-ui-redesign.md §4.3).
 * - `flat` / `raised`: a surface without a border; a soft shadow in light, a 1 dp hairline in dark (no shadows in dark).
 * - `outlined`: a 1 dp hairline and no shadow, for lists of things to tap.
 * - `soft`: sunken background.
 * - `pressable` (+ `selected`): primarySoft with a 2 dp primary edge when selected.
 * RTL-safe: logical properties.
 */
export function Card({
  variant = 'flat',
  children,
  selected = false,
  onPress,
  style,
  ...props
}: CardProps) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;

  const base = {
    borderRadius: radius.lg,
    backgroundColor: c.surface,
    paddingHorizontal: space.s5,
    paddingVertical: space.s5,
  };

  let variantStyle: object;
  switch (variant) {
    case 'flat':
    case 'raised':
    case 'tip':
      variantStyle =
        colorScheme === 'dark' ? { borderWidth: 1, borderColor: c.border } : surfaceShadow(elevation.shadowMd, colorScheme);
      break;
    case 'outlined':
      variantStyle = { borderWidth: 1, borderColor: c.border };
      break;
    case 'soft':
      variantStyle = { backgroundColor: c.bgSunken };
      break;
    case 'pressable':
      variantStyle = selected
        ? { backgroundColor: c.primarySoft, borderWidth: 2, borderColor: c.primary }
        : { borderWidth: 1, borderColor: c.border };
      break;
  }

  const content = (
    <View style={[base, variantStyle, style]} {...props}>
      {children}
    </View>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} accessible accessibilityRole="button">
        {content}
      </Pressable>
    );
  }
  return content;
}
