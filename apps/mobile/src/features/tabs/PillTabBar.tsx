import type { BottomTabBarProps } from 'expo-router/tabs';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/ui';

/**
 * The tab bar of the 2026-11 redesign (docs/plans/2026-11-redesign.md, the mockups' tab bar): one row of icons, the active
 * tab an ink pill with its name beside the icon. Every tab keeps its name for screen readers, and its testID
 * (`tabBarButtonTestID`). A route hidden with `href: null` (Friends in a build without accounts) is left out.
 */
export function PillTabBar({ state, descriptors, navigation, insets }: BottomTabBarProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.bar, { backgroundColor: c.surface, borderTopColor: c.border, paddingBottom: insets.bottom + 8 }]}>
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
              <View style={[styles.pill, focused && { backgroundColor: c.text }, pressed && styles.pressed]}>
                {options.tabBarIcon?.({ focused, color: tint, size: 22 })}
                {focused ? (
                  <Text maxFontSizeMultiplier={1.2} numberOfLines={1} style={[styles.label, { color: tint }]}>
                    {label}
                  </Text>
                ) : null}
              </View>
            )}
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  // Row direction follows the layout: under RTL the first tab (Today) sits at the right edge.
  bar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingTop: 8, paddingHorizontal: 8, borderTopWidth: 1 },
  slot: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', minHeight: 48 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 44, minWidth: 44, paddingHorizontal: 12, borderRadius: 22, justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  label: { fontFamily: 'Heebo_700Bold', fontSize: 14 },
});
