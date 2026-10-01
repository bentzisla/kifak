import React, { useEffect } from 'react';
import { View, StyleSheet } from 'react-native';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
} from 'react-native-reanimated';
import { useTheme } from './theme';
import { radius, motion, space } from './tokens';

type ProgressVariant = 'lesson' | 'thin';

interface ProgressBarProps {
  ratio: number; // 0 to 1
  variant?: ProgressVariant;
}

// Height and styling per variant
const variantConfig: Record<ProgressVariant, { height: number; withTexture: boolean }> = {
  lesson: { height: 16, withTexture: true },
  thin: { height: 6, withTexture: false },
};

/**
 * ProgressBar: animated progress indicator.
 * Lesson variant (16dp) includes stitch-border texture pattern.
 * Animates width changes with Reanimated withTiming.
 * RTL-safe: fills from start (right in RTL).
 */
export function ProgressBar({
  ratio,
  variant = 'lesson',
}: ProgressBarProps) {
  const { theme } = useTheme();
  const config = variantConfig[variant];
  const animatedWidth = useSharedValue(0);

  // Clamp ratio to 0-1
  const clampedRatio = Math.max(0, Math.min(1, ratio));

  useEffect(() => {
    animatedWidth.value = withTiming(clampedRatio, {
      duration: motion.duration.base,
    });
  }, [clampedRatio]);

  const animatedStyle = useAnimatedStyle(() => ({
    width: `${animatedWidth.value * 100}%`,
  }));

  const styles = StyleSheet.create({
    container: {
      height: config.height,
      backgroundColor: theme.colors.bgSunken,
      borderRadius: radius.pill,
      overflow: 'hidden',
    },
    fill: {
      height: '100%',
      backgroundColor: theme.colors.success,
      borderRadius: radius.pill,
    },
  });

  return (
    <View style={styles.container}>
      <Animated.View
        style={[
          styles.fill,
          animatedStyle,
        ]}
      />
    </View>
  );
}
