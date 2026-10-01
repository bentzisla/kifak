import React from 'react';
import { View, ViewProps, StyleSheet, Pressable, GestureResponderEvent } from 'react-native';
import { useTheme } from './theme';
import { elevation, space, radius } from './tokens';

type CardVariant = 'flat' | 'raised' | 'soft' | 'tip' | 'pressable';

interface CardProps extends Omit<ViewProps, 'style' | 'onPress'> {
  variant?: CardVariant;
  children: React.ReactNode;
  selected?: boolean;
  onPress?: (event: GestureResponderEvent) => void;
  style?: ViewProps['style'];
}

/**
 * Card: container component with variants.
 * Supports flat (border), raised (depth), soft (sunken bg), pressable.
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
  const { theme } = useTheme();

  const baseStyle: any = {
    borderRadius: radius.lg,
    backgroundColor: theme.colors.surface,
    paddingHorizontal: space.s5,
    paddingVertical: space.s5,
  };

  let cardStyle: any = { ...baseStyle };

  switch (variant) {
    case 'flat':
      cardStyle.borderWidth = 2;
      cardStyle.borderColor = theme.colors.border;
      break;
    case 'raised':
      cardStyle.elevation = elevation.shadowMd.android;
      cardStyle.shadowColor = elevation.shadowMd.ios.shadowColor;
      cardStyle.shadowOpacity = elevation.shadowMd.ios.shadowOpacity;
      cardStyle.shadowOffset = elevation.shadowMd.ios.shadowOffset;
      cardStyle.shadowRadius = elevation.shadowMd.ios.shadowRadius;
      break;
    case 'soft':
      cardStyle.backgroundColor = theme.colors.bgSunken;
      break;
    case 'pressable':
      cardStyle.backgroundColor = theme.colors.surface;
      if (selected) {
        cardStyle.backgroundColor = theme.colors.primarySoft;
        cardStyle.borderWidth = 2;
        cardStyle.borderColor = theme.colors.primary;
      }
      break;
  }

  const styles = StyleSheet.create({
    card: cardStyle,
  });

  // If pressable, wrap in a Pressable
  if (onPress) {
    return (
      <Pressable
        onPress={onPress}
        accessible
        accessibilityRole="button"
      >
        <View style={[styles.card, style]} {...props}>
          {children}
        </View>
      </Pressable>
    );
  }

  return (
    <View style={[styles.card, style]} {...props}>
      {children}
    </View>
  );
}
