import { useEffect, useRef, type ReactNode } from 'react';
import { Animated, Easing, type StyleProp, type ViewStyle } from 'react-native';

import { useReduceMotion } from '@/ui';

/**
 * A standing character breathes (the mockup's `.actor`: scale 1.006 x 1.014 from the feet, 3.6 s, ease-in-out, forever).
 * Still under "reduce motion". Native driver; the art keeps its own layout box.
 */
export function Breathe({ style, children }: { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const t = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (reduce !== false) return;
    const half = (toValue: number) => Animated.timing(t, { toValue, duration: 1800, easing: Easing.inOut(Easing.sin), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([half(1), half(0)]));
    loop.start();
    return () => loop.stop();
  }, [reduce, t]);
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        style,
        {
          transformOrigin: 'bottom',
          transform: [{ scaleX: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.006] }) }, { scaleY: t.interpolate({ inputRange: [0, 1], outputRange: [1, 1.014] }) }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}
