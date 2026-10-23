import { useEffect, useState } from 'react';
import { AccessibilityInfo, StyleSheet, View } from 'react-native';
import Animated, { useAnimatedStyle, useSharedValue, withSpring, withTiming, type SharedValue } from 'react-native-reanimated';

import { AppText, Star8, space, useTheme } from '@/ui';

import { BURST_PARTICLES as PARTICLES, particleOffset } from './burstGeometry';

const BURST_MS = 600;
// Star sizes 10..14, one per particle.
const SIZES = [12, 10, 14, 11, 13, 10];

/** Fire-and-fade confetti star: flies sideways from the badge centre (`particleOffset`, kept inside the title row) and fades out. */
function Particle({ index, progress }: { index: number; progress: SharedValue<number> }) {
  const style = useAnimatedStyle(() => {
    'worklet';
    const { x, y } = particleOffset(index, progress.value);
    return {
      opacity: 1 - progress.value,
      transform: [{ translateX: x }, { translateY: y }, { rotate: `${progress.value * 90}deg` }],
    };
  });
  return (
    <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.particle, style]}>
      <Star8 size={SIZES[index % SIZES.length]!} tint="xp" />
    </Animated.View>
  );
}

/**
 * "N" badge for a run of correct answers: springs in from 0.6 and throws six stars that fade over 600 ms.
 * Self-contained (no props beyond the number) and never intercepts touches. With reduce-motion on it is a static badge.
 */
export function StreakBurst({ n, testID }: { n: number; testID?: string }) {
  const { theme } = useTheme();
  const scale = useSharedValue(1);
  const progress = useSharedValue(1);
  // null until the reduce-motion setting is known; the badge stays invisible for that instant so it never pops.
  const [motion, setMotion] = useState<boolean | null>(null);

  useEffect(() => {
    let live = true;
    const settle = (reduce: boolean) => {
      if (live) setMotion(!reduce);
    };
    try {
      AccessibilityInfo.isReduceMotionEnabled().then(settle, () => settle(false));
    } catch {
      settle(false);
    }
    return () => {
      live = false;
    };
  }, []);

  useEffect(() => {
    if (motion !== true) return;
    scale.value = 0.6;
    scale.value = withSpring(1, { duration: 600, dampingRatio: 0.7 });
    progress.value = 0;
    progress.value = withTiming(1, { duration: BURST_MS });
  }, [motion, scale, progress]);

  const badgeStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));

  return (
    <View
      testID={testID ?? `streak-burst-${n}`}
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      style={[styles.root, { opacity: motion === null ? 0 : 1 }]}
    >
      {/* The flame and the ember fill belong to the day streak only; a run of answers is a plain green number. */}
      <Animated.View style={[styles.badge, { backgroundColor: theme.colors.successFill }, badgeStyle]}>
        <AppText variant="heBodyStrong" color="onSuccessFill" style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{String(n)}</AppText>
      </Animated.View>
      {motion === true && Array.from({ length: PARTICLES }, (_, i) => <Particle key={i} index={i} progress={progress} />)}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', overflow: 'visible' },
  badge: { paddingHorizontal: space.s3, paddingVertical: space.s1, borderRadius: 999 },
  particle: { alignItems: 'center', justifyContent: 'center' },
});
