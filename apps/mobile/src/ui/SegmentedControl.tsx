import React from 'react';
import { View } from 'react-native';

import { AppText } from './AppText';
import { FocusPressable } from './FocusRing';
import { useTheme } from './theme';
import { fonts } from './tokens';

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
        padding: 4,
        // compact: the mockup's `.sg` (12 pt corners, 2 pt inset on its 284 pt screen).
        borderRadius: 12,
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
            ringRadius={8}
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
                ...(compact ? { minHeight: 36, paddingHorizontal: 12 } : { flexGrow: 1, flexBasis: 0, minHeight: 40, paddingHorizontal: 8 }),
                minWidth: compact ? 38 : 44,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 8,
              },
              // Transparent rather than none: a fill added to a rounded view after mount can be drawn square on Android.
              { backgroundColor: selected ? c.text : 'transparent' },
            ]}
          >
            <AppText
              variant={compact ? 'heSmall' : selected ? 'heBodyStrong' : 'heBody'}
              color={selected ? 'bg' : 'textSecondary'}
              maxFontSizeMultiplier={1.4}
              style={[{ textAlign: 'center' }, compact ? { fontFamily: fonts.fontUi[700], fontSize: 14, lineHeight: 20 } : null]}
            >
              {o.label}
            </AppText>
          </FocusPressable>
        );
      })}
    </View>
  );
}
