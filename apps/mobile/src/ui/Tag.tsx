import React from 'react';
import { View, type ViewProps } from 'react-native';

import { AppText } from './AppText';
import { Icon, type IconName } from './Icon';
import { useTheme } from './theme';
import { space } from './tokens';

type Tone = 'primary' | 'neutral' | 'amber';

/**
 * Tag: a LABEL that only tells something ("חזרה קצרה", "חדש!", a level). No border, no arrow, no pressed state, so it can
 * never be mistaken for a button (Ben's report 2026-10-21: the warm-up label and the "previous card" button looked the
 * same). Anything tappable uses `PillButton` instead.
 */
export function Tag({ label, icon, tone = 'primary', style, ...props }: { label: string; icon?: IconName; tone?: Tone } & ViewProps) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bg = tone === 'primary' ? c.primarySoft : tone === 'amber' ? c.warningSoft : c.bgSunken;
  const fg = tone === 'primary' ? 'onPrimarySoft' : tone === 'amber' ? 'onWarningSoft' : 'textSecondary';
  return (
    <View
      accessible
      accessibilityLabel={label}
      {...props}
      style={[{ flexDirection: 'row', alignItems: 'center', gap: space.s2, alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: space.s4, paddingVertical: space.s1, backgroundColor: bg }, style]}
    >
      {icon ? <Icon name={icon} size={14} color={fg} /> : null}
      <AppText variant="heCaption" color={fg} maxFontSizeMultiplier={1.4}>
        {label}
      </AppText>
    </View>
  );
}
