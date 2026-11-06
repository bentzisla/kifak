import React, { useRef, useState } from 'react';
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
import { mk } from './mockScale';
import { useTheme } from './theme';
import { type, space, motion } from './tokens';

type ButtonVariant = 'primary' | 'ink' | 'secondary' | 'success' | 'danger' | 'ember' | 'amber' | 'ghost';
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
  // The lesson's own actions (Check, Continue, Got it): ink, so the screen stays calm (docs/plans/2026-11-redesign.md).
  ink: { face: 'text', depth: 'text', text: 'bg' },
  secondary: { face: 'surface', depth: 'outline', text: 'primary' },
  success: { face: 'successFill', depth: 'successDepth', text: 'onSuccessFill' },
  danger: { face: 'errorFill', depth: 'errorDepth', text: 'onErrorFill' },
  ember: { face: 'secondary', depth: 'secondaryDepth', text: 'textInverse' },
  amber: { face: 'warning', depth: 'warningDepth', text: 'onWarning' },
  ghost: { face: 'transparent', depth: 'transparent', text: 'primary' },
};

// Size configurations. Since the 2026-11 redesign a button is a flat pill that gives a little under the finger; the
// press depth edge of the 2026-10 look is gone (depth 0).
const sizeConfig: Record<ButtonSize, { height: number; radius: number; depth: number }> = {
  // The mockup's `.btn` (46 pt high, 15 pt heavy text on its 284 pt screen), through `mk`.
  lg: { height: mk(46), radius: mk(23), depth: 0 },
  sm: { height: 48, radius: 24, depth: 0 },
};

const lgText = { fontFamily: 'Heebo_800ExtraBold', fontSize: mk(15), lineHeight: mk(20) };

// Only what does not depend on props or theme lives here; sizes and colours are applied inline per render.
const styles = StyleSheet.create({
  container: { alignSelf: 'flex-start' },
  containerFull: { alignSelf: 'stretch', width: '100%' },
  pressable: { position: 'relative', overflow: 'visible' },
  pressableFull: { position: 'relative', overflow: 'visible', width: '100%' },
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
 * Button: a flat pill that shrinks a little under the finger (2026-11 redesign; it replaced the 3D depth edge of §5).
 * Haptic feedback on press (light for primary variant).
 * RTL-safe: uses logical properties.
 */
export function Button({
  title,
  onPress,
  variant = 'ink',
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

  // The face shrinks a little while pressed.
  const scale = useSharedValue(1);
  const isDisabled = disabled || loading;

  const handlePressIn = () => {
    if (isDisabled) return;
    pressedRef.current = true;
    // A tap also focuses the button on web; the ring is for keyboard focus only.
    setFocused(false);
    scale.value = withTiming(0.97, { duration: motion.duration.instant, easing: Easing.out(Easing.cubic) });
    // Haptic feedback for primary variant
    if ((variant === 'primary' || variant === 'ink') && !loading) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {
        // Web and some platforms don't support haptics
      });
    }
  };

  const handlePressOut = () => {
    pressedRef.current = false;
    scale.value = withSpring(1, motion.spring.press);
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
    transform: [{ scale: scale.value }],
  }));

  const faceColor = disabled ? theme.colors.disabledFace : theme.colors[colors.face as keyof typeof theme.colors];
  const textColor = disabled ? theme.colors.disabledText : theme.colors[colors.text as keyof typeof theme.colors];

  const dotStyle = [styles.dot, { backgroundColor: textColor }];

  return (
    <View style={fullWidth ? styles.containerFull : styles.container}>
      <Pressable
        style={fullWidth ? styles.pressableFull : styles.pressable}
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
            <Text style={[styles.buttonText, size === 'lg' && lgText, { color: textColor }]} allowFontScaling maxFontSizeMultiplier={1.4}>
              {title}
            </Text>
          )}
        </Animated.View>
      </Pressable>
    </View>
  );
}
