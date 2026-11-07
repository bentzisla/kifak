import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Platform, StyleSheet, useColorScheme, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';

import { dark, light } from '@/ui';
import { useReduceMotion } from '@/ui/useReduceMotion';

import { launchMark } from './launchMark';

/** The native splash draws its 1024 canvas at this width (app.json, expo-splash-screen `imageWidth`). */
const MARK_SIZE = 180;

/**
 * The opening: the native splash shows كيفك؟ and its transliteration, centred, without the highlighter. This overlay
 * draws the same mark in the same place, hides the native splash under it, then pulls the highlighter across the word
 * from right to left (the way a new word is marked in a lesson), grows the mark and fades into the app (Ben, 2026-11-07).
 * About 1.3 s, after the app is ready, so it never delays the start. Reduce motion: the highlighter is there at once and
 * the overlay only fades. The colours follow the phone's scheme, like the native splash (not the in-app theme choice).
 */
export function LaunchSplash({ onDone }: { onDone: () => void }) {
  const scheme = useColorScheme() === 'dark' ? dark : light;
  const reduce = useReduceMotion();
  const band = useRef(new Animated.Value(0)).current;
  const onMark = useRef(new Animated.Value(0)).current;
  const out = useRef(new Animated.Value(0)).current;
  const [laidOut, setLaidOut] = useState(false);

  useEffect(() => {
    if (!laidOut || reduce === null) return;
    // The overlay is on screen in the native splash's place: hide the native one under it.
    SplashScreen.hideAsync().catch(() => {});
    const native = Platform.OS !== 'web';
    const anim = reduce
      ? Animated.sequence([
          Animated.parallel([
            Animated.timing(band, { toValue: 1, duration: 0, useNativeDriver: native }),
            Animated.timing(onMark, { toValue: 1, duration: 0, useNativeDriver: native }),
          ]),
          Animated.delay(350),
          Animated.timing(out, { toValue: 1, duration: 300, easing: Easing.out(Easing.quad), useNativeDriver: native }),
        ])
      : Animated.sequence([
          Animated.delay(150),
          Animated.parallel([
            Animated.timing(band, { toValue: 1, duration: 550, easing: Easing.bezier(0.3, 0.7, 0.2, 1), useNativeDriver: native }),
            Animated.timing(onMark, { toValue: 1, duration: 150, delay: 400, useNativeDriver: native }),
          ]),
          Animated.delay(250),
          Animated.timing(out, { toValue: 1, duration: 450, easing: Easing.in(Easing.cubic), useNativeDriver: native }),
        ]);
    anim.start(() => onDone());
    return () => anim.stop();
  }, [laidOut, reduce, band, onMark, out, onDone]);

  const c = scheme;
  const box = { width: MARK_SIZE, height: MARK_SIZE };
  const layer = (children: React.ReactNode) => (
    <Svg width={MARK_SIZE} height={MARK_SIZE} viewBox="0 0 1024 1024" style={StyleSheet.absoluteFill}>
      {children}
    </Svg>
  );
  const word = (fill: string) => <Path d={launchMark.word.d} transform={launchMark.word.transform} fill={fill} />;

  return (
    <Animated.View
      testID="launch-splash"
      pointerEvents="none"
      accessible={false}
      importantForAccessibility="no-hide-descendants"
      onLayout={() => setLaidOut(true)}
      style={[
        StyleSheet.absoluteFill,
        { backgroundColor: c.bg, alignItems: 'center', justifyContent: 'center', opacity: out.interpolate({ inputRange: [0, 1], outputRange: [1, 0] }) },
      ]}
    >
      <Animated.View style={[box, { transform: [{ scale: out.interpolate({ inputRange: [0, 1], outputRange: [1, 1.25] }) }] }]}>
        <Animated.View
          style={[StyleSheet.absoluteFill, { transformOrigin: `${launchMark.bandOriginX * 100}% 50%`, transform: [{ scaleX: band }] }]}
        >
          {layer(<Path d={launchMark.band.d} transform={launchMark.band.transform} fill={c.mark} />)}
        </Animated.View>
        <View style={StyleSheet.absoluteFill}>{layer(word(c.text))}</View>
        {/* On the dark highlighter the word turns to its on-mark ink (in light mode the two are the same ink). */}
        <Animated.View style={[StyleSheet.absoluteFill, { opacity: onMark }]}>{layer(word(c.onMark))}</Animated.View>
        <View style={StyleSheet.absoluteFill}>
          {layer(<Path d={launchMark.translit.d} transform={launchMark.translit.transform} fill={c.textSecondary} />)}
        </View>
      </Animated.View>
    </Animated.View>
  );
}
