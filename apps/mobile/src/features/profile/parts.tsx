import { Pressable, Switch, View } from 'react-native';

import { AppText, useTheme } from '@/ui';

export function SectionTitle({ children }: { children: string }) {
  return (
    <AppText variant="heH3" accessibilityRole="header" style={{ marginTop: 8 }}>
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
  const { theme } = useTheme();
  return (
    <View style={{ paddingVertical: 8, gap: 8 }}>
      <AppText variant="heBody" accessibilityRole="header">
        {title}
      </AppText>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        {options.map((o) => {
          const selected = o.value === value;
          return (
            <Pressable
              key={String(o.value)}
              testID={o.testID}
              accessibilityRole="radio"
              accessibilityState={{ selected }}
              accessibilityLabel={`${title}: ${o.label}`}
              onPress={() => onChange(o.value)}
              style={{
                flex: 1,
                minHeight: 48,
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 12,
                borderWidth: 2,
                borderColor: selected ? theme.colors.primary : theme.colors.border,
                backgroundColor: selected ? theme.colors.primarySoft : theme.colors.surface,
              }}
            >
              <AppText variant="heBodyStrong" color={selected ? 'onPrimarySoft' : 'text'}>
                {o.label}
              </AppText>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export function Divider() {
  const { theme } = useTheme();
  return <View style={{ height: 1, backgroundColor: theme.colors.border }} />;
}
