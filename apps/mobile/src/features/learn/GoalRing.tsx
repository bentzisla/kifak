import { useEffect } from 'react';
import { View } from 'react-native';
import Animated, { useAnimatedProps, useSharedValue, withTiming } from 'react-native-reanimated';
import Svg, { Circle } from 'react-native-svg';

import { AppText, Icon, useReduceMotion, useTheme } from '@/ui';

import { ringState } from './continueHero';

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

const SIZE = 56;
const STROKE = 6;
const RADIUS = (SIZE - STROKE) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const RING_MS = 400;

/** The share the ring showed last, so coming back from a lesson animates from the old value instead of from 0. */
let lastFraction = 0;

/**
 * Daily-goal ring: a 56 dp circle with a `bgSunken` track and an `xp` arc that fills clockwise from the top. A check
 * inside when the goal is reached, else "done/goal". Animates from the previous value over 400 ms; static under
 * reduce-motion.
 */
export function GoalRing({ todayXp, goalXp, testID = 'goal-ring' }: { todayXp: number; goalXp: number; testID?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { fraction, reached, done, goal } = ringState(todayXp, goalXp);
  const reduce = useReduceMotion();
  const progress = useSharedValue(lastFraction);

  useEffect(() => {
    if (reduce === null) return;
    if (reduce) progress.value = fraction;
    else progress.value = withTiming(fraction, { duration: RING_MS });
    lastFraction = fraction;
  }, [fraction, reduce, progress]);

  const arcProps = useAnimatedProps(() => ({ strokeDashoffset: CIRCUMFERENCE * (1 - progress.value) }));

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={reached ? 'היעד היומי הושלם' : `היעד היומי: ${done} מתוך ${goal} XP`}
      style={{ width: SIZE, height: SIZE, alignItems: 'center', justifyContent: 'center' }}
    >
      <Svg width={SIZE} height={SIZE} style={{ position: 'absolute' }}>
        <Circle cx={SIZE / 2} cy={SIZE / 2} r={RADIUS} stroke={c.bgSunken} strokeWidth={STROKE} fill="none" />
        <AnimatedCircle
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          stroke={c.xp}
          strokeWidth={STROKE}
          strokeLinecap="round"
          fill="none"
          strokeDasharray={CIRCUMFERENCE}
          animatedProps={arcProps}
          transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
        />
      </Svg>
      {reached ? (
        <Icon name="check" size={24} color="success" strokeWidth={3} />
      ) : (
        <AppText
          variant="heCaption"
          testID={`${testID}-label`}
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ fontVariant: ['tabular-nums'], textAlign: 'center', maxWidth: SIZE - 2 * STROKE - 2 }}
        >
          {`\u200E${done}/${goal}\u200E`}
        </AppText>
      )}
    </View>
  );
}
