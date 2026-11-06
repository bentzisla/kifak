import React from 'react';
import { View } from 'react-native';

import { AppText } from './AppText';
import { FocusPressable } from './FocusRing';
import { useTheme } from './theme';
import { fonts, radius } from './tokens';
import { mk } from './mockScale';

export type SegmentOption<T> = { value: T; label: string; testID?: string };

interface SegmentedControlProps<T> {
  options: SegmentOption<T>[];
  value: T;
  onChange: (value: T) => void;
  /** Prefix of each option's accessibility label ("מצב תצוגה: בהיר"). */
  label: string;
  /** Short pills sized to their labels (a settings row puts them beside its title), not a full-width track. */
  compact?: boolean;
}

/**
 * SegmentedControl: one pill track with the selected option in ink (the 2026-11 mockups' settings; it replaced rows of
 * separate outlined boxes, docs/plans/2026-10-ui-redesign.md §6 Settings). Options are radios with at least a 44 dp touch
 * target (`compact` pills are 36 dp high with a 4 dp hit slop).
 */
export function SegmentedControl<T extends string | number | boolean | null>({
  options,
  value,
  onChange,
  label,
  compact = false,
}: SegmentedControlProps<T>) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      accessibilityRole="radiogroup"
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        gap: compact ? 0 : 4,
        padding: compact ? 2 : 4,
        // compact: the mockup's `.sg` (12 pt corners, 2 pt inset on its 284 pt screen).
        borderRadius: compact ? mk(12) : radius.md,
        backgroundColor: c.bg,
        borderWidth: 1,
        borderColor: c.border,
        ...(compact ? { alignSelf: 'flex-start' as const } : null),
      }}
    >
      {options.map((o) => {
        const selected = o.value === value;
        return (
          <FocusPressable
            key={String(o.value)}
            ringRadius={compact ? mk(10) : radius.sm}
            hitSlop={compact ? 4 : undefined}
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
                ...(compact ? { minHeight: 34, paddingHorizontal: mk(9), paddingVertical: mk(4) } : { flexGrow: 1, flexBasis: 0, minHeight: 44, paddingHorizontal: 8 }),
                minWidth: compact ? 38 : 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: compact ? mk(10) : radius.sm,
              },
              selected ? { backgroundColor: c.text } : null,
            ]}
          >
            <AppText
              variant={compact ? 'heSmall' : selected ? 'heBodyStrong' : 'heBody'}
              color={selected ? 'bg' : 'textSecondary'}
              maxFontSizeMultiplier={1.4}
              style={[{ textAlign: 'center' }, compact ? { fontFamily: fonts.fontUi[800], fontSize: mk(11.5), lineHeight: mk(16) } : null]}
            >
              {o.label}
            </AppText>
          </FocusPressable>
        );
      })}
    </View>
  );
}
