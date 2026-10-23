import React from 'react';
import { View } from 'react-native';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { useTheme } from './theme';
import { space } from './tokens';

export type Stat = {
  value: string;
  label: string;
  /** Colour token of the number (e.g. `streakText`, `xpText`); default `text`. */
  color?: string;
  icon?: IconName;
  testID?: string;
};

/**
 * StatRow: two to four numbers in equal columns with hairline dividers (separate views: web does not flip borderStart), large digits and small labels (the "quiet row
 * of numbers" of Lesson Complete and Profile, docs/plans/2026-10-ui-redesign.md §3 C1). Numbers stay left-to-right.
 */
export function StatRow({ stats }: { stats: Stat[] }) {
  const { theme } = useTheme();
  return (
    <View style={{ flexDirection: 'row', paddingVertical: space.s3 }}>
      {stats.map((s, i) => (
        <React.Fragment key={s.label}>
        {i > 0 ? <View style={{ width: 1, alignSelf: 'stretch', marginVertical: space.s2, backgroundColor: theme.colors.border }} /> : null}
        <View
          testID={s.testID}
          accessible
          accessibilityLabel={`${s.value} ${s.label}`}
          style={{
            flex: 1,
            minWidth: 0,
            alignItems: 'center',
            paddingHorizontal: space.s2,
            gap: 2,
          }}
        >
          {/* The icon sits above the number, so a four-digit number plus its icon never outgrows a third of the card. */}
          {s.icon ? <Icon name={s.icon} size={18} color={s.color ?? 'text'} /> : null}
          <AppText
            variant="heNumber"
            color={s.color ?? 'text'}
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.6}
            maxFontSizeMultiplier={1.2}
            style={{ fontVariant: ['tabular-nums'], textAlign: 'center' }}
          >
            {`⁦${s.value}⁩`}
          </AppText>
          <AppText variant="heSmall" color="textSecondary" numberOfLines={2} style={{ textAlign: 'center' }}>
            {s.label}
          </AppText>
        </View>
        </React.Fragment>
      ))}
    </View>
  );
}
