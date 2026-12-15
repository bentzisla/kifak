import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useTheme } from '@/ui';

/**
 * The tab bar of the 2026-11 redesign (docs/plans/2026-11-redesign.md, the mockups' tab bar): one row of icons, the active
 * tab an ink pill with its name beside the icon. Every tab keeps its name for screen readers, and its testID
 * (`tabBarButtonTestID`). A route hidden with `href: null` (Friends in a build without accounts) is left out.
 */
export function PillTabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  // The mockup's `.tabbar`: a floating pill 16 dp in from the edges, a hairline and a soft shadow, on the page colour.
  // It stays in the layout (not absolute), so no screen's last row hides under it.
  return (
    <View style={{ backgroundColor: c.bg, paddingHorizontal: 16, paddingTop: 6, paddingBottom: Math.max(insets.bottom, 12) + 4 }}>
    {/* A 24 dp fade above the bar: a scrolled list melts into the page instead of being cut on a hard line (review of
        1.10.99). It draws over the screen's last pixels and never takes a touch. */}
    <View pointerEvents="none" style={styles.fade}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="tabbar-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={c.bg} stopOpacity={0} />
            <Stop offset="1" stopColor={c.bg} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#tabbar-fade)" />
      </Svg>
    </View>
    <View
      style={[
        styles.bar,
        {
          backgroundColor: c.bg,
          borderColor: c.border,
          ...(colorScheme === 'dark' ? null : { shadowColor: '#000', shadowOpacity: 0.12, shadowRadius: 24, shadowOffset: { width: 0, height: 6 }, elevation: 8 }),
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const { options } = descriptors[route.key]!;
        const itemStyle = StyleSheet.flatten(options.tabBarItemStyle);
        if (itemStyle?.display === 'none') return null;
        const focused = state.index === index;
        const label = typeof options.title === 'string' ? options.title : route.name;
        const tint = focused ? c.bg : c.textTertiary;
        const onPress = () => {
          const event = navigation.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !event.defaultPrevented) navigation.navigate(route.name, route.params);
        };
        return (
          <Pressable
            key={route.key}
            testID={options.tabBarButtonTestID}
            accessibilityRole="tab"
            accessibilityState={{ selected: focused }}
            accessibilityLabel={label}
            onPress={onPress}
            onLongPress={() => navigation.emit({ type: 'tabLongPress', target: route.key })}
            style={styles.slot}
          >
            {({ pressed }) => (
              <View style={[styles.pill, pressed && styles.pressed]}>
                {/* The ink pill is its own view, mounted with its corners: on Android a view whose background colour is
                    switched on after it was drawn kept square corners (Ben's report, 2026-11-06). */}
                {focused ? <View key={route.key} pointerEvents="none" style={[StyleSheet.absoluteFill, styles.ink, { backgroundColor: c.text }]} /> : null}
                <View style={styles.face}>
                  {options.tabBarIcon?.({ focused, color: tint, size: 24 })}
                  {focused ? (
                    <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.label, { color: tint }]}>
                      {label}
                    </Text>
                  ) : null}
                </View>
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Row direction follows the layout: under RTL the first tab (Today) sits at the right edge.
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', height: 72, borderRadius: 36, paddingHorizontal: 8, borderWidth: 1 },
  fade: { position: 'absolute', left: 0, right: 0, top: -24, height: 24 },
  slot: { alignItems: 'center', justifyContent: 'center', minHeight: 52 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 54, minWidth: 54, paddingHorizontal: 16, borderRadius: 27, justifyContent: 'center' },
  ink: { borderRadius: 27 },
  // Above the ink pill (on the web a positioned sibling is painted over plain ones).
  face: { flexDirection: 'row', alignItems: 'center', gap: 8, zIndex: 1 },
  pressed: { opacity: 0.7 },
  label: { fontFamily: 'Heebo_800ExtraBold', fontSize: 16 },
});
