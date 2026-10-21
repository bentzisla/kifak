import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing } from 'react-native';

import { motion } from '@/ui';

/**
 * The next exercise comes in (docs/plans/2026-10-ui-redesign.md §4.4, R10): a 150 ms fade with an 8 dp slide from the
 * start edge (the right: the reading side), or a plain fade under "reduce motion". Mount one per exercise (key it).
 *
 * React Native's own Animated on the native driver, never a Reanimated `entering` animation: on Android those left a sheet
 * drawn away from its touch targets (see FeedbackSheet). The motion only moves the picture back to its own layout position
 * and never blocks a tap.
 */
export function ExerciseEnter({ animate, reduceMotion, children }: { animate: boolean; reduceMotion: boolean; children: ReactNode }) {
  const t = useRef(new Animated.Value(animate ? 0 : 1)).current;
  useEffect(() => {
    if (!animate) return;
    Animated.timing(t, { toValue: 1, duration: motion.duration.fast, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [animate, t]);
  const style = {
    opacity: t,
    // Transforms are physical on every platform; +x is the right edge, where a Hebrew/Arabic line starts.
    transform: reduceMotion ? [] : [{ translateX: t.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }],
  };
  return <Animated.View style={[{ flexGrow: 1 }, style]}>{children}</Animated.View>;
}
