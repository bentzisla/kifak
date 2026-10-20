import React from 'react';
import { Pressable } from 'react-native';

import { AppText } from './AppText';
import { Icon } from './Icon';
import { useTheme } from './theme';
import { fonts, space } from './tokens';

interface FilterChipProps {
  label: string;
  selected: boolean;
  onPress: () => void;
  /** `checkbox` for an on/off toggle, `radio` for one choice of a group (the e2e and screen readers read `aria-checked`). */
  role?: 'checkbox' | 'radio';
  testID?: string;
}

/**
 * FilterChip: one compact filter or toggle in a row of chips (the Words screen's filters, docs/plans/2026-10-ui-redesign.md
 * §6). Selected = deep sea fill with a check; not selected = surface with a hairline. Height 40 (hit 48 with the slop).
 */
export function FilterChip({ label, selected, onPress, role = 'radio', testID }: FilterChipProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole={role}
      accessibilityState={{ checked: selected }}
      // React Native Web drops accessibilityState; the ARIA attribute is what the web (and the e2e) reads.
      {...({ 'aria-checked': selected } as object)}
      hitSlop={4}
      style={({ pressed }) => ({
        minHeight: 40,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s2,
        paddingHorizontal: space.s4,
        borderRadius: 999,
        borderWidth: 1,
        borderColor: selected ? c.primaryFill : c.border,
        backgroundColor: selected ? c.primaryFill : c.surface,
        transform: [{ scale: pressed ? 0.97 : 1 }],
      })}
    >
      {selected ? <Icon name="check" size={16} color="onPrimaryFill" strokeWidth={3} /> : null}
      <AppText variant="heSmall" color={selected ? 'onPrimaryFill' : 'text'} style={{ fontFamily: fonts.fontUi[600] }}>
        {label}
      </AppText>
    </Pressable>
  );
}
