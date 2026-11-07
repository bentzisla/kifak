import { useRef, type ComponentProps } from 'react';
import { Animated, Dimensions, Easing } from 'react-native';

import { useReduceMotion } from './useReduceMotion';

/**
 * A bottom sheet's body that rises from below the screen when it mounts (the mockup's `.acc`: translateY 105% to 0 in
 * 0.38 s, cubic-bezier(.2,.8,.2,1)). The modal around it keeps its fade, so the scrim fades while the sheet slides.
 * Under "reduce motion" it is simply there. React Native's Animated on the native driver (see FeedbackSheet: Reanimated
 * `entering` left a sheet drawn away from its touch targets on Android); it only moves the picture into its own place.
 */
export function SheetRise({ style, onLayout, ...rest }: ComponentProps<typeof Animated.View>) {
  const reduce = useReduceMotion();
  const y = useRef(new Animated.Value(Dimensions.get('window').height)).current;
  const started = useRef(false);
  if (reduce === true && !started.current) {
    started.current = true;
    y.setValue(0);
  }
  return (
    <Animated.View
      {...rest}
      onLayout={(e) => {
        onLayout?.(e);
        if (started.current) return;
        started.current = true;
        y.setValue(e.nativeEvent.layout.height * 1.05);
        Animated.timing(y, { toValue: 0, duration: 380, easing: Easing.bezier(0.2, 0.8, 0.2, 1), useNativeDriver: true }).start();
      }}
      style={[style, { transform: [{ translateY: y }] }]}
    />
  );
}
