import { useRef, useState } from 'react';
import { Animated, Dimensions, Easing, Modal, View } from 'react-native';

import { useReduceMotion } from '@/ui';

type Rect = { x: number; y: number; w: number; h: number };

/**
 * The mockup's home hero "expands into the lesson": the card's colour grows from the card to the whole screen (0.38 s,
 * cubic-bezier(.3,.8,.2,1), its corners going square), the lesson opens under it, and the colour fades away. The card
 * itself never moves (a scaled view would be clipped by the Today scroll view), so a full-screen modal draws the colour.
 * Under "reduce motion", or before the card is measured, `start` just runs `go`.
 */
export function useHeroZoom(color: string, radius: number) {
  const reduce = useReduceMotion();
  const card = useRef<View>(null);
  const [from, setFrom] = useState<Rect | null>(null);
  const t = useRef(new Animated.Value(0)).current;
  const fade = useRef(new Animated.Value(1)).current;
  const busy = useRef(false);

  const start = (go: () => void) => {
    if (busy.current) return;
    if (reduce !== false || !card.current) {
      go();
      return;
    }
    busy.current = true;
    card.current.measureInWindow((x, y, w, h) => {
      if (!w || !h) {
        busy.current = false;
        go();
        return;
      }
      t.setValue(0);
      fade.setValue(1);
      setFrom({ x, y, w, h });
      Animated.timing(t, { toValue: 1, duration: 380, easing: Easing.bezier(0.3, 0.8, 0.2, 1), useNativeDriver: false }).start(() => {
        go();
        Animated.timing(fade, { toValue: 0, duration: 260, delay: 220, useNativeDriver: false }).start(() => {
          setFrom(null);
          busy.current = false;
        });
      });
    });
  };

  const { width, height } = Dimensions.get('window');
  const overlay = from ? (
    <Modal visible transparent animationType="none" statusBarTranslucent>
      <View pointerEvents="none" style={{ flex: 1 }}>
        <Animated.View
          style={{
            position: 'absolute',
            backgroundColor: color,
            opacity: fade,
            left: t.interpolate({ inputRange: [0, 1], outputRange: [from.x, 0] }),
            top: t.interpolate({ inputRange: [0, 1], outputRange: [from.y, 0] }),
            width: t.interpolate({ inputRange: [0, 1], outputRange: [from.w, width] }),
            height: t.interpolate({ inputRange: [0, 1], outputRange: [from.h, height + 64] }),
            borderRadius: t.interpolate({ inputRange: [0, 1], outputRange: [radius, 0] }),
          }}
        />
      </View>
    </Modal>
  ) : null;

  return { card, start, overlay };
}
