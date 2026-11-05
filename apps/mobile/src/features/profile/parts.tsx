import { Switch, View } from 'react-native';

import { AppText, SegmentedControl, fonts, mk, useTheme } from '@/ui';

/** The mockup's settings row text (`.it`: 13 pt semibold) and its note (`.it small`). */
const rowTitle = { fontFamily: fonts.fontUi[600], fontSize: mk(13), lineHeight: mk(18) };
const rowNote = { fontSize: mk(11), lineHeight: mk(15) };

export function SectionTitle({ children }: { children: string }) {
  return (
    // The mockup's settings: a small grey label over each group, like a phone's settings.
    <AppText variant="heCaption" color="textTertiary" accessibilityRole="header" style={{ marginTop: 4, marginBottom: -8, paddingHorizontal: mk(6), fontFamily: fonts.fontUi[800], fontSize: mk(11.5), lineHeight: mk(16) }}>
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
    <View style={{ minHeight: mk(46), flexDirection: 'row', alignItems: 'center', gap: mk(8), paddingVertical: mk(6) }}>
      <View style={{ flex: 1 }}>
        <AppText variant="heBody" style={rowTitle}>{title}</AppText>
        {note ? (
          <AppText variant="heSmall" color="textSecondary" style={rowNote}>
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
        trackColor={{ true: theme.colors.success, false: theme.colors.border }}
        thumbColor={theme.colors.surface}
        ios_backgroundColor={theme.colors.border}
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
      <View style={{ minHeight: mk(46), flexDirection: 'row', alignItems: 'center', gap: mk(8), paddingVertical: mk(6) }}>
        <AppText variant="heBody" accessibilityRole="header" style={[rowTitle, { flex: 1, minWidth: 0 }]}>
          {title}
        </AppText>
        <SegmentedControl<T> compact label={title} options={options} value={value} onChange={onChange} />
      </View>
    );
  return (
    <View style={{ paddingVertical: mk(8), gap: mk(6) }}>
      <AppText variant="heBody" accessibilityRole="header" style={rowTitle}>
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
