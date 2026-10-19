import React from 'react';
import { View } from 'react-native';

import { AppText } from './AppText';
import { space } from './tokens';

interface SectionHeaderProps {
  title: string;
  /** Small line above the title ("סקשן 1", "יחידה 1"). */
  eyebrow?: string;
  /** Short text at the end edge ("1/6", "1 מתוך 7 ימים"). */
  trailing?: string;
}

/** SectionHeader: a heading in plain type instead of a coloured box (docs/plans/2026-10-ui-redesign.md §6). */
export function SectionHeader({ title, eyebrow, trailing }: SectionHeaderProps) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.s4 }}>
      <View style={{ flex: 1 }}>
        {eyebrow ? (
          <AppText variant="heSmall" color="textSecondary">
            {eyebrow}
          </AppText>
        ) : null}
        <AppText variant="heH2" accessibilityRole="header">
          {title}
        </AppText>
      </View>
      {trailing ? (
        <AppText variant="heSmall" color="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
          {trailing}
        </AppText>
      ) : null}
    </View>
  );
}
