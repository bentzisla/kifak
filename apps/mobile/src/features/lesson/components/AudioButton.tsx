import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon, type, useTheme } from '@/ui';

interface Props {
  onPress: () => void;
  size?: 'xl' | 'lg' | 'md' | 'sm';
  slow?: boolean;
  playing?: boolean;
  /** Audio disabled in prefs: shown muted, press does nothing. */
  muted?: boolean;
  testID?: string;
  label?: string;
  /** The main (normal speed) clip of a card: a filled sea disc, beside the soft slow one (R7). */
  strong?: boolean;
}

const SIZES = { xl: 96, lg: 64, md: 48, sm: 40 } as const;

/**
 * Round speaker / slow button: a soft disc in the unit colour with its icon, a deep fill while playing
 * (docs/plans/2026-10-ui-redesign.md §6). The slow one says "×0.7" instead of a snail (docs/plans/2026-11-redesign.md §1). Hit area is at least 48dp (the `sm` visual is padded by hitSlop).
 */
export function AudioButton({ onPress, size = 'lg', slow, playing, muted, testID, label, strong }: Props) {
  const { theme } = useTheme();
  const d = SIZES[size];
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={muted ? undefined : onPress}
      accessibilityRole="button"
      accessibilityLabel={label ?? (slow ? 'השמעה איטית' : 'השמעה')}
      hitSlop={size === 'sm' ? 8 : 0}
      style={({ pressed }) => [
        styles.base,
        {
          width: d,
          height: d,
          borderRadius: d / 2,
          backgroundColor: strong ? (playing ? c.primaryDepth : c.primaryFill) : playing ? c.primaryFill : c.primarySoft,
          opacity: muted ? 0.45 : 1,
          transform: [{ scale: pressed && !muted ? 0.95 : 1 }],
        },
      ]}
    >
      {slow && !muted ? (
        <Text
          style={[styles.slow, { fontSize: Math.round(d * 0.3), color: strong || playing ? c.onPrimaryFill : c.primary }]}
          // The digits stay left to right inside the Hebrew UI.
          accessibilityElementsHidden
          importantForAccessibility="no"
        >
          {'\u00D70.7'}
        </Text>
      ) : (
        <Icon name={muted ? 'muted' : 'speaker'} size={Math.round(d * 0.48)} color={strong || playing ? 'onPrimaryFill' : 'primary'} />
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center' },
  slow: { fontFamily: type.heDisplay.fontFamily, writingDirection: 'ltr', includeFontPadding: false },
});
