import React from 'react';
import { View } from 'react-native';

import { AppText } from './AppText';
import { FocusPressable } from './FocusRing';
import { Icon, type IconName } from './Icon';
import { useTheme } from './theme';
import { space } from './tokens';

interface ListRowProps {
  title: string;
  subtitle?: string;
  icon?: IconName;
  /** Text at the end edge (a version, a count); a chevron is drawn instead when the row navigates and has no value. */
  value?: string;
  onPress?: () => void;
  /** A hairline under the row (all rows of a group but the last). */
  divider?: boolean;
  testID?: string;
}

/**
 * ListRow: one row of a grouped list (account, settings, What's new). Put rows inside a `Card` with no padding; rows
 * replace a box per item (docs/plans/2026-10-ui-redesign.md §4.3). Minimum height 56 dp.
 */
export function ListRow({ title, subtitle, icon, value, onPress, divider, testID }: ListRowProps) {
  const { theme } = useTheme();
  const body = (
    <View
      style={{
        minHeight: 56,
        flexDirection: 'row',
        alignItems: 'center',
        gap: space.s4,
        paddingHorizontal: space.s5,
        paddingVertical: space.s3,
        borderBottomWidth: divider ? 1 : 0,
        borderBottomColor: theme.colors.border,
      }}
    >
      {icon ? <Icon name={icon} size={22} color="primary" /> : null}
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong">{title}</AppText>
        {subtitle ? (
          <AppText variant="heSmall" color="textSecondary">
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {value ? (
        <AppText variant="heSmall" color="textSecondary">
          {value}
        </AppText>
      ) : onPress ? (
        <Icon name="chevron" size={18} color="textTertiary" />
      ) : null}
    </View>
  );
  if (!onPress) return <View testID={testID}>{body}</View>;
  return (
    <FocusPressable ringRadius={0} ringInset={-3} testID={testID} onPress={onPress} accessibilityRole="button" accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}>
      {body}
    </FocusPressable>
  );
}
