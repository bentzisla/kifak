import React, { useEffect, useRef } from 'react';
import {
  Pressable,
  PressableProps,
  StyleSheet,
  Text,
  View,
  GestureResponderEvent,
} from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withSpring,
  Easing,
} from 'react-native-reanimated';
import * as Haptics from 'expo-haptics';
import { useTheme } from './theme';
import { type, space, motion, elevation } from './tokens';

type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'ember' | 'ghost';
type ButtonSize = 'lg' | 'sm';

interface ButtonProps extends Omit<PressableProps, 'style' | 'onPress'> {
  title: string;
  onPress?: (event: GestureResponderEvent) => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
  fullWidth?: boolean;
  accessibilityLabel?: string;
}

// Map variants to colors (§5)
const variantColors: Record<ButtonVariant, { face: string; depth: string; text: string }> = {
  primary: { face: 'primary', depth: 'primaryDepth', text: 'textInverse' },
  secondary: { face: 'surface', depth: 'outline', text: 'primary' },
  success: { face: 'success', depth: 'successDepth', text: 'textInverse' },
  danger: { face: 'error', depth: 'errorDepth', text: 'textInverse' },
  ember: { face: 'secondary', depth: 'secondaryDepth', text: 'textInverse' },
  ghost: { face: 'transparent', depth: 'transparent', text: 'primary' },
};

// Size configurations
const sizeConfig: Record<ButtonSize, { height: number; radius: number; depth: number }> = {
  lg: { height: 56, radius: 16, depth: elevation.depth.button },
  sm: { height: 48, radius: 16, depth: elevation.depth.button },
};

// Only what does not depend on props or theme lives here; sizes and colours are applied inline per render.
const styles = StyleSheet.create({
  container: { alignSelf: 'flex-start' },
  containerFull: { alignSelf: 'stretch', width: '100%' },
  pressable: { position: 'relative', overflow: 'visible' },
  pressableFull: { position: 'relative', overflow: 'visible', width: '100%' },
  // Depth at the bottom (§5); face stays in normal flow so non-fullWidth buttons size to their label.
  depth: { position: 'absolute', bottom: 0, start: 0, end: 0 },
  faceContainer: {
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.s5,
  },
  buttonText: {
    ...type.heButton,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  loadingDots: { flexDirection: 'row', gap: space.s1 },
  dot: { width: 4, height: 4, borderRadius: 2 },
});

/**
 * Button: 3D pressable component with depth animation (§5).
 * Haptic feedback on press (light for primary variant).
 * RTL-safe: uses logical properties.
 */
export function Button({
  title,
  onPress,
  variant = 'primary',
  size = 'lg',
  disabled = false,
  loading = false,
  fullWidth = false,
  accessibilityLabel,
  ...props
}: ButtonProps) {
  const { theme } = useTheme();
  const config = sizeConfig[size];
  const colors = variantColors[variant];
  const pressedRef = useRef(false);
  const debounceRef = useRef(false);

  // Reanimated shared values for depth animation
  const translateY = useSharedValue(0);
  const isDisabled = disabled || loading;

  // §5 disabled: flat (face flush down), no visible depth edge.
  useEffect(() => {
    translateY.value = disabled ? config.depth : 0;
  }, [disabled, config.depth, translateY]);

  const handlePressIn = () => {
    if (isDisabled) return;
    pressedRef.current = true;
    // Animate face down to match depth
    translateY.value = withTiming(config.depth, {
      duration: motion.duration.instant,
      easing: Easing.out(Easing.cubic),
    });
    // Haptic feedback for primary variant
    if (variant === 'primary' && !loading) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
        // Web and some platforms don't support haptics
      });
    }
  };

  const handlePressOut = () => {
    pressedRef.current = false;
    // Spring back up
    translateY.value = withSpring(0, motion.spring.press);
  };

  const handlePress = (e: GestureResponderEvent) => {
    if (isDisabled || debounceRef.current) return;

    // Debounce double-tap (250ms)
    debounceRef.current = true;
    setTimeout(() => {
      debounceRef.current = false;
    }, 250);

    onPress?.(e);
  };

  // Animate text and other content
  const animatedFaceStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  const faceColor = disabled ? theme.colors.disabledFace : theme.colors[colors.face as keyof typeof theme.colors];
  const depthColor = disabled ? 'transparent' : theme.colors[colors.depth as keyof typeof theme.colors];
  const textColor = disabled ? theme.colors.disabledText : theme.colors[colors.text as keyof typeof theme.colors];

  const dotStyle = [styles.dot, { backgroundColor: textColor }];

  return (
    <View style={fullWidth ? styles.containerFull : styles.container}>
      <Pressable
        style={[fullWidth ? styles.pressableFull : styles.pressable, { height: config.height + config.depth }]}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        disabled={isDisabled}
        accessibilityLabel={accessibilityLabel || title}
        accessible
        {...props}
      >
        {!disabled && (
          <View style={[styles.depth, { height: config.height, borderRadius: config.radius, backgroundColor: depthColor }]} />
        )}

        {/* Face layer (animates down on press) */}
        <Animated.View
          style={[styles.faceContainer, { height: config.height, borderRadius: config.radius, backgroundColor: faceColor }, animatedFaceStyle]}
        >
          {loading ? (
            <View style={styles.loadingDots}>
              <View style={dotStyle} />
              <View style={dotStyle} />
              <View style={dotStyle} />
            </View>
          ) : (
            <Text style={[styles.buttonText, { color: textColor }]} allowFontScaling>
              {title}
            </Text>
          )}
        </Animated.View>
      </Pressable>
    </View>
  );
}
