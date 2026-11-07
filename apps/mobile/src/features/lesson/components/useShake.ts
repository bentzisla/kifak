import { useEffect, useRef } from 'react';
import { Animated, Easing } from 'react-native';

import { useReduceMotion } from '@/ui';

/**
 * The mockup's `shk` (.35 s): when `on` turns true the row shakes 6 px each way and settles. Returns the translateX
 * value for an Animated.View; it stays at 0 under "reduce motion".
 */
export function useShake(on: boolean): Animated.Value {
  const x = useRef(new Animated.Value(0)).current;
  const reduce = useReduceMotion();
  useEffect(() => {
    if (!on || reduce !== false) return;
    const step = (toValue: number, duration: number) =>
      Animated.timing(x, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    Animated.sequence([step(6, 88), step(-6, 175), step(0, 87)]).start();
  }, [on, reduce, x]);
  return x;
}
