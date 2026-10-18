import { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';

import { Star8, useReduceMotion } from '@/ui';

const PARTICLES = 12;
const BURST_MS = 700;
const TINTS = ['xp', 'primary', 'secondary'] as const;

type Origin = { x: number; y: number };

/** One star: flies out from the origin along its own angle and distance, spins a quarter turn and fades. */
function Particle({ index, origin, progress, scale }: { index: number; origin: Origin; progress: SharedValue<number>; scale: number }) {
  const angle = (index / PARTICLES) * Math.PI * 2 + Math.PI / 12;
  const distance = (index % 2 === 0 ? 96 : 68) * scale;
  const size = (10 + (index % 4) * 2) * scale;
  const style = useAnimatedStyle(() => ({
    opacity: 1 - progress.value,
    transform: [
      { translateX: Math.cos(angle) * distance * progress.value },
      { translateY: Math.sin(angle) * distance * progress.value },
      { rotate: `${progress.value * 90}deg` },
    ],
  }));
  return (
    <Animated.View style={[styles.particle, { left: origin.x - size / 2, top: origin.y - size / 2 }, style]}>
      <Star8 size={size} tint={TINTS[index % TINTS.length]} />
    </Animated.View>
  );
}

/**
 * A one-time burst of twelve stars (xp, primary and secondary colours) flying out from `origin` (the XP badge's centre,
 * in the coordinates of the parent) and fading over 700 ms. Draws nothing under reduce-motion or without an origin, and
 * never intercepts touches. Place it as the LAST child of the parent so it paints over its siblings. `scale` (default 1)
 * makes the burst bigger, for a real milestone such as a finished unit (ADR 0016 §5).
 */
export function Celebration({ origin, testID = 'celebration', scale = 1 }: { origin: Origin | null; testID?: string; scale?: number }) {
  const reduce = useReduceMotion();
  const progress = useSharedValue(1);
  const play = reduce === false && origin !== null;

  useEffect(() => {
    if (!play) return;
    progress.value = 0;
    progress.value = withTiming(1, { duration: BURST_MS });
  }, [play, progress]);

  if (!play) return null;
  return (
    <View testID={testID} pointerEvents="none" accessible={false} importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
      {Array.from({ length: PARTICLES }, (_, i) => (
        <Particle key={i} index={i} origin={origin} progress={progress} scale={scale} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  particle: { position: 'absolute' },
});
