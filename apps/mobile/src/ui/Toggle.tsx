import { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable } from 'react-native';

import { useReduceMotion } from './useReduceMotion';
import { mk } from './mockScale';
import { useTheme } from './theme';

const SIZES = {
  regular: { W: mk(44), H: mk(26), KNOB: mk(20) },
  // Beside a 40 dp control in a toolbar (the Words screen), where the regular one stood taller than the row.
  small: { W: 44, H: 26, KNOB: 20 },
};

/**
 * The mockup's switch (`.tg`): a 44 × 26 pill, grey when off and green when on, with a white knob that slides across in
 * 200 ms. Drawn the same in both directions: off is the knob at the right, as in the mockup. A real switch for screen
 * readers (`role="switch"`, checked state).
 */
export function Toggle({
  value,
  onValueChange,
  disabled,
  testID,
  accessibilityLabel,
  onColor,
  size = 'regular',
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  /** The track when on; the success green by default. */
  onColor?: string;
  size?: keyof typeof SIZES;
}) {
  const { W, H, KNOB } = SIZES[size];
  const PAD = (H - KNOB) / 2;
  const { theme } = useTheme();
  const c = theme.colors;
  const reduceMotion = useReduceMotion();
  const t = useRef(new Animated.Value(value ? 1 : 0)).current;
  useEffect(() => {
    if (reduceMotion) t.setValue(value ? 1 : 0);
    else Animated.timing(t, { toValue: value ? 1 : 0, duration: 200, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [value, t, reduceMotion]);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="switch"
      accessibilityState={{ checked: value, disabled: !!disabled }}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={() => onValueChange(!value)}
      hitSlop={8}
      style={{ opacity: disabled ? 0.45 : 1 }}
    >
      <Animated.View
        style={{
          width: W,
          height: H,
          borderRadius: H / 2,
          backgroundColor: t.interpolate({ inputRange: [0, 1], outputRange: [c.border, onColor ?? c.success] }),
          direction: 'ltr',
        }}
      >
        <Animated.View
          style={{
            position: 'absolute',
            top: PAD,
            left: t.interpolate({ inputRange: [0, 1], outputRange: [W - KNOB - PAD, PAD] }),
            width: KNOB,
            height: KNOB,
            borderRadius: KNOB / 2,
            backgroundColor: '#FFFFFF',
            shadowColor: '#000',
            shadowOpacity: 0.25,
            shadowRadius: 3,
            shadowOffset: { width: 0, height: 1 },
            elevation: 2,
          }}
        />
      </Animated.View>
    </Pressable>
  );
}
