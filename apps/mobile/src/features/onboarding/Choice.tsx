import { View } from 'react-native';

import { AppText, FocusPressable, useTheme } from '@/ui';

type Props = {
  testID: string;
  title: string;
  subtitle?: string;
  selected: boolean;
  onPress: () => void;
};

/**
 * Single-select option: a large list row with a radio at its start (docs/plans/2026-10-ui-redesign.md §6, R8). Selected =
 * soft sea face with a sea edge and a filled radio; otherwise a surface row with a hairline.
 */
export function Choice({ testID, title, subtitle, selected, onPress }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <FocusPressable
      ringRadius={theme.radius.lg}
      testID={testID}
      onPress={onPress}
      accessibilityRole="radio"
      accessibilityState={{ selected, checked: selected }}
      // React Native Web drops accessibilityState; the ARIA attribute is what the web reads.
      {...({ 'aria-checked': selected } as object)}
      style={({ pressed }) => ({
        minHeight: 64,
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s4,
        borderRadius: theme.radius.lg,
        borderWidth: selected ? 1.5 : 1,
        borderColor: selected ? c.primary : c.border,
        backgroundColor: selected ? c.primarySoft : c.surface,
        paddingHorizontal: theme.space.s5,
        paddingVertical: theme.space.s4,
        transform: [{ scale: pressed ? 0.99 : 1 }],
      })}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          borderWidth: 2,
          borderColor: selected ? c.primary : c.outline,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {selected ? <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} /> : null}
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong" color={selected ? 'onPrimarySoft' : 'text'}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="heSmall" color={selected ? 'onPrimarySoft' : 'textSecondary'}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
    </FocusPressable>
  );
}
