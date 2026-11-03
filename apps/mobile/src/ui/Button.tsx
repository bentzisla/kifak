import React, { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  PressableProps,
  StyleSheet,
  Text,
  View,
  GestureResponderEvent,
} from 'react-native';
import { heG } from '@app/core';
import { useAppStore } from '@/data';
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

type ButtonVariant = 'primary' | 'secondary' | 'success' | 'danger' | 'ember' | 'amber' | 'ghost';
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

// Map variants to colors (§5). Filled variants use the `*Fill` / `on*Fill` pairs, so dark mode gets deep faces with
// light text instead of bright faces.
const variantColors: Record<ButtonVariant, { face: string; depth: string; text: string }> = {
  primary: { face: 'primaryFill', depth: 'primaryDepth', text: 'onPrimaryFill' },
  secondary: { face: 'surface', depth: 'outline', text: 'primary' },
  success: { face: 'successFill', depth: 'successDepth', text: 'onSuccessFill' },
  danger: { face: 'errorFill', depth: 'errorDepth', text: 'onErrorFill' },
  ember: { face: 'secondary', depth: 'secondaryDepth', text: 'textInverse' },
  amber: { face: 'warning', depth: 'warningDepth', text: 'onWarning' },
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
  // The pressable reserves the depth edge as bottom padding, so the depth layer fills the rest and follows the face
  // when a large system font makes the face grow past its minimum height.
  depth: { position: 'absolute', bottom: 0, start: 0, end: 0 },
  faceContainer: {
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: space.s5,
    paddingVertical: space.s2,
  },
  buttonText: {
    ...type.heButton,
    textAlign: 'center',
    writingDirection: 'rtl',
  },
  // Keyboard focus (web, hardware keyboards): a 3 dp ring 2 dp outside the face (docs/03 §2.2 `focusRing`).
  focusRing: { position: 'absolute', top: -5, bottom: -5, start: -5, end: -5, borderWidth: 3 },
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
  const gender = useAppStore((s) => s.prefs.addressGender);
  if (title.includes('|')) title = heG(title, gender ?? 'm');
  const config = sizeConfig[size];
  const colors = variantColors[variant];
  const pressedRef = useRef(false);
  const debounceRef = useRef(false);
  const [focused, setFocused] = useState(false);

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
    // A tap also focuses the button on web; the ring is for keyboard focus only.
    setFocused(false);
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
        style={[fullWidth ? styles.pressableFull : styles.pressable, { paddingBottom: config.depth }]}
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        disabled={isDisabled}
        accessibilityLabel={accessibilityLabel || title}
        accessible
        // A button to screen readers, with its disabled and busy state (audit UI-01). The aria props are for React
        // Native Web, which drops parts of `accessibilityState`; native reads both.
        accessibilityRole="button"
        accessibilityState={{ disabled: isDisabled, busy: loading }}
        aria-disabled={isDisabled}
        aria-busy={loading}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
      >
        {focused && !isDisabled && (
          <View
            pointerEvents="none"
            style={[styles.focusRing, { borderRadius: config.radius + 5, borderColor: theme.colors.focusRing }]}
          />
        )}
        {!disabled && (
          <View style={[styles.depth, { top: config.depth, borderRadius: config.radius, backgroundColor: depthColor }]} />
        )}

        {/* Face layer (animates down on press) */}
        <Animated.View
          style={[styles.faceContainer, { minHeight: config.height, borderRadius: config.radius, backgroundColor: faceColor }, animatedFaceStyle]}
        >
          {loading ? (
            <View style={styles.loadingDots}>
              <View style={dotStyle} />
              <View style={dotStyle} />
              <View style={dotStyle} />
            </View>
          ) : (
            <Text style={[styles.buttonText, { color: textColor }]} allowFontScaling maxFontSizeMultiplier={1.4}>
              {title}
            </Text>
          )}
        </Animated.View>
      </Pressable>
    </View>
  );
}
