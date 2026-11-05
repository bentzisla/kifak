import { Switch, View } from 'react-native';

import { AppText, SegmentedControl, useTheme } from '@/ui';

export function SectionTitle({ children }: { children: string }) {
  return (
    // The mockup's settings: a small grey label over each group, like a phone's settings.
    <AppText variant="heCaption" color="textTertiary" accessibilityRole="header" style={{ marginTop: 4, marginBottom: -8, paddingHorizontal: 6, fontWeight: '700' }}>
      {children}
    </AppText>
  );
}

export function SwitchRow({
  title,
  note,
  value,
  onChange,
  testID,
  disabled,
}: {
  title: string;
  note?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  testID?: string;
  disabled?: boolean;
}) {
  const { theme } = useTheme();
  return (
    <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
      <View style={{ flex: 1 }}>
        <AppText variant="heBody">{title}</AppText>
        {note ? (
          <AppText variant="heSmall" color="textSecondary">
            {note}
          </AppText>
        ) : null}
      </View>
      <Switch
        testID={testID}
        value={value}
        disabled={disabled}
        onValueChange={onChange}
        accessibilityLabel={`${title}, ${value ? 'מופעל' : 'כבוי'}`}
        trackColor={{ true: theme.colors.primary, false: theme.colors.outline }}
        thumbColor={theme.colors.surface}
        ios_backgroundColor={theme.colors.outline}
        // The native thumb translate is not mirrored in RTL: keep the switch itself left-to-right.
        style={{ direction: 'ltr' }}
      />
    </View>
  );
}

export type SegOption<T> = { value: T; label: string; testID?: string };

export function SegmentedRow<T extends string | number | boolean | null>({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
}) {
  // A short choice sits beside its title (the mockup's settings rows); a long one (the daily goal, the reminder times)
  // goes under it.
  const inline = options.length <= 3 && options.reduce((n, o) => n + o.label.length, 0) <= 20;
  if (inline)
    return (
      <View style={{ minHeight: 56, flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 }}>
        <AppText variant="heBody" accessibilityRole="header" style={{ flex: 1, minWidth: 0 }}>
          {title}
        </AppText>
        <SegmentedControl<T> compact label={title} options={options} value={value} onChange={onChange} />
      </View>
    );
  return (
    <View style={{ paddingVertical: 8, gap: 8 }}>
      <AppText variant="heBody" accessibilityRole="header">
        {title}
      </AppText>
      <SegmentedControl<T> compact label={title} options={options} value={value} onChange={onChange} />
    </View>
  );
}

export function Divider() {
  const { theme } = useTheme();
  return <View style={{ height: 1, backgroundColor: theme.colors.border }} />;
}
