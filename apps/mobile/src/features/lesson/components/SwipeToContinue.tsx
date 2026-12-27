import { useEffect, useRef, useState } from 'react';
import { Animated, PanResponder, Platform, StyleSheet, Text, View } from 'react-native';

import { fonts, mk, mkFont, mkLine, useReduceMotion, useTheme } from '@/ui';

import { lightHaptic } from '../haptics';
import { activateProps } from './activate';
import { startEdge } from './layout';

/** The share of the way the thumb must travel to continue. */
const DONE_SHARE = 0.6;
const H = mk(46);
const PAD = 4;
const THUMB_W = mk(56);

/**
 * "החלקה להמשך": instead of "המשך" when the sheet holds an explanation, so a tap from muscle memory does not skip it (Ben,
 * 2026-12-27). The thumb starts at the right and is dragged to the left, the way Hebrew reads. A tap only nudges it.
 */
export function SwipeToContinue({ tone, onContinue }: { tone: 'success' | 'ink'; onContinue: () => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const fill = tone === 'success' ? c.successFill : c.text;
  const onFill = tone === 'success' ? c.onSuccessFill : c.bg;
  const reduceMotion = useReduceMotion();
  const [width, setWidth] = useState(0);
  const travel = Math.max(0, width - THUMB_W - PAD * 2 - 3);
  const x = useRef(new Animated.Value(0)).current;
  const done = useRef(false);
  const live = useRef({ travel, onContinue, reduceMotion });
  live.current = { travel, onContinue, reduceMotion };
  const finish = () => {
    if (done.current) return;
    done.current = true;
    live.current.onContinue();
  };
  const rest = () => Animated.spring(x, { toValue: 0, useNativeDriver: false, speed: 20, bounciness: 4 }).start();
  useEffect(() => () => x.stopAnimation(), [x]);
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderMove: (_e, g) => x.setValue(-Math.min(live.current.travel, Math.max(0, -g.dx))),
      onPanResponderRelease: (_e, g) => {
        const { travel: way, reduceMotion: still } = live.current;
        // A quick flick counts too, once it has gone a third of the way.
        const far = -g.dx >= way * DONE_SHARE || (-g.vx > 0.8 && -g.dx >= way * 0.33);
        if (way > 0 && far) {
          lightHaptic();
          Animated.timing(x, { toValue: -way, duration: 90, useNativeDriver: false }).start(finish);
        } else if (Math.abs(g.dx) < 6 && !still) {
          Animated.timing(x, { toValue: -mk(18), duration: 110, useNativeDriver: false }).start(rest);
        } else rest();
      },
      onPanResponderTerminate: rest,
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;
  return (
    <View
      testID="continue"
      accessibilityLabel="המשך"
      {...activateProps(finish)}
      {...pan.panHandlers}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: c.bg, borderColor: fill }, webGrab]}
    >
      <Animated.View style={{ opacity: x.interpolate({ inputRange: [-Math.max(1, travel * 0.6), 0], outputRange: [0, 1], extrapolate: 'clamp' }) }}>
        <Text style={[styles.label, { color: tone === 'success' ? c.success : c.text }]}>החלקה להמשך</Text>
      </Animated.View>
      <Animated.View testID="continue-thumb" style={[styles.thumb, { [startEdge]: PAD, backgroundColor: fill, transform: [{ translateX: x }] }]}>
        <Text style={[styles.arrow, { color: onFill }]}>‹</Text>
      </Animated.View>
    </View>
  );
}

const webGrab = Platform.OS === 'web' ? ({ userSelect: 'none', cursor: 'grab', touchAction: 'none' } as object) : null;

const styles = StyleSheet.create({
  track: { alignSelf: 'stretch', height: H, borderRadius: H / 2, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  thumb: { position: 'absolute', top: PAD, bottom: PAD, width: THUMB_W, borderRadius: H / 2, alignItems: 'center', justifyContent: 'center' },
  label: { fontFamily: fonts.fontUi[700], fontSize: mkFont(14), lineHeight: mkLine(20), writingDirection: 'rtl', paddingStart: THUMB_W / 2 },
  arrow: { fontFamily: fonts.fontUi[800], fontSize: 28, lineHeight: 34, writingDirection: 'ltr' },
});
