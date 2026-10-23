import React from 'react';
import { View } from 'react-native';

import { AppText } from './AppText';
import { FocusPressable } from './FocusRing';
import { useTheme } from './theme';
import { elevation, radius, surfaceShadow } from './tokens';

export type SegmentOption<T> = { value: T; label: string; testID?: string };

interface SegmentedControlProps<T> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Prefix of each option's accessibility label ("מצב תצוגה: בהיר"). */
  label: string;
}

/**
 * SegmentedControl: one pill track with the selected option raised on a surface (replaces rows of separate outlined
 * boxes, docs/plans/2026-10-ui-redesign.md §6 Settings). Options are radios; each keeps a 44 dp minimum height.
 */
export function SegmentedControl<T extends string | number | boolean | null>({
  options,
  value,
  onChange,
  label,
}: SegmentedControlProps<T>) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: 4,
        padding: 4,
        borderRadius: radius.md,
        backgroundColor: c.bgSunken,
        borderWidth: 1,
        borderColor: c.border,
      }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <FocusPressable
            key={String(o.value)}
            ringRadius={radius.sm}
            ringInset={-1}
            testID={o.testID}
            accessibilityRole="radio"
            // The radio state as aria props: React Native Web drops `accessibilityState` here, and native reads both.
            aria-checked={selected}
            aria-selected={selected}
            accessibilityLabel={`${label}: ${o.label}`}
            onPress={() => onChange(o.value)}
            style={[
              {
                flexGrow: 1,
                flexBasis: 0,
                minWidth: 44,
                minHeight: 44,
                paddingHorizontal: 8,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: radius.sm,
              },
              selected
                ? {
                    backgroundColor: colorScheme === 'dark' ? c.primaryFill : c.surface,
                    ...surfaceShadow(elevation.shadowSm, colorScheme),
                  }
                : null,
            ]}
          >
            <AppText
              variant={selected ? 'heBodyStrong' : 'heBody'}
              color={selected ? (colorScheme === 'dark' ? 'onPrimaryFill' : 'primary') : 'textSecondary'}
              maxFontSizeMultiplier={1.4}
              style={{ textAlign: 'center' }}
            >
              {o.label}
            </AppText>
          </FocusPressable>
        );
      })}
    </View>
  );
}
