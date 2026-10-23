import { useEffect, useState } from 'react';
import { AccessibilityInfo, Modal, View } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

import { correctHaptic } from '@/features/lesson/haptics';
import { AppText, ArabicText, Button, Star8, useTheme } from '@/ui';

import type { Proverb } from './proverbs';

const SPARKLE_MS = 600;
/** Six sparkles on a ring around the title: [offset from the centre as a share of the ring, in x and y]. */
const SPARKLES: readonly { x: number; y: number }[] = [0, 1, 2, 3, 4, 5].map((i) => {
  const angle = (i / 6) * 2 * Math.PI - Math.PI / 2;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

function Sparkle({ x, y, animate }: { x: number; y: number; animate: boolean }) {
  const p = useSharedValue(animate ? 0 : 1);
  useEffect(() => {
    if (animate) p.value = withTiming(1, { duration: SPARKLE_MS, easing: Easing.out(Easing.cubic) });
  }, [animate, p]);
  const style = useAnimatedStyle(() => ({ opacity: p.value, transform: [{ scale: 0.3 + 0.7 * p.value }] }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', start: '50%', top: '50%', marginStart: x * 120 - 8, marginTop: y * 26 - 8 }, style]}
    >
      <Star8 size={16} />
    </Animated.View>
  );
}

/** The hidden proverb card (a surprise: nothing in the app points to it). `proverb` null = closed (the card is unmounted, so its state starts fresh on every open). */
export function ProverbCard({ proverb, onClose }: { proverb: Proverb | null; onClose: () => void }) {
  return proverb ? <OpenCard proverb={proverb} onClose={onClose} /> : null;
}

function OpenCard({ proverb, onClose }: { proverb: Proverb; onClose: () => void }) {
  const { theme } = useTheme();
  // null until the reduce-motion answer is known, so the sparkles never mount in the wrong state and flash.
  const [animate, setAnimate] = useState<boolean | null>(null);

  useEffect(() => {
    correctHaptic();
    let live = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduce) => live && setAnimate(!reduce))
      .catch(() => live && setAnimate(false));
    return () => {
      live = false;
    };
  }, []);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'center', padding: theme.space.s7 }}>
        <View
          testID="proverb-card"
          style={{ backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.xl, padding: theme.space.s7, gap: theme.space.s4 }}
        >
          <View style={{ alignItems: 'center', justifyContent: 'center', paddingVertical: theme.space.s5 }}>
            {animate !== null &&
              SPARKLES.map((s, i) => (
                <Sparkle key={i} x={s.x} y={s.y} animate={animate} />
              ))}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
              <ArabicText text={{ ar: 'مثل اليوم', heTranslit: '' }} tier="T0" size="M" />
              <AppText variant="heH2">·</AppText>
              <AppText variant="heH2">משל היום</AppText>
            </View>
          </View>
          <View style={{ alignItems: 'center' }}>
            <ArabicText text={{ ar: proverb.ar, heTranslit: proverb.heTranslit }} size="L" />
          </View>
          <AppText variant="heBody">{proverb.meaningHe}</AppText>
          <AppText variant="heSmall" color="textSecondary">{`מתי אומרים את זה: ${proverb.whenHe}`}</AppText>
          <Button testID="proverb-close" title="יאללה" onPress={onClose} fullWidth />
        </View>
      </View>
    </Modal>
  );
}
