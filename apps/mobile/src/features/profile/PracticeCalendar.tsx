import { toLocalDay } from '@app/core';
import { useMemo } from 'react';
import { View } from 'react-native';

import { deviceTimeZone, useAppStore } from '@/data';
import { AppText, useNow, useTheme } from '@/ui';

import { heatmap } from './heatmap';
import type { ProfileMeasuresData } from './useProfileMeasures';

const WEEKS = 15;
const OPACITY = [0, 0.28, 0.5, 0.75, 1] as const;

/**
 * The learner's practice calendar on Me, as in the mockup: the last 15 weeks as a grid of days in the colour of the unit
 * being learned, darker the more XP the day had, with the number of days practised. (It replaced the 7-day bars and the
 * 30-day squares; the active days are the ones `recordActivity` counts for the streak.)
 */
export function PracticeCalendar({ data: _data }: { data: ProfileMeasuresData | undefined }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const xpHistory = useAppStore((s) => s.xpHistory);
  const todayXp = useAppStore((s) => s.todayXp);
  const now = useNow(60_000);
  const today = toLocalDay(new Date(now), deviceTimeZone());
  const { columns, activeDays } = useMemo(
    () => heatmap(today, { ...xpHistory, [today]: Math.max(xpHistory[today] ?? 0, todayXp) }, WEEKS),
    [today, xpHistory, todayXp],
  );
  const empty = colorScheme === 'dark' ? c.surface : c.bgSunken;
  return (
    <View testID="profile-practice-calendar" style={{ gap: theme.space.s3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: theme.space.s3 }}>
        <AppText variant="heBodyStrong" style={{ fontFamily: 'Heebo_800ExtraBold' }} accessibilityRole="header">
          {`${WEEKS} השבועות האחרונים`}
        </AppText>
        <AppText variant="heSmall" color="textSecondary" style={{ fontFamily: 'Heebo_700Bold' }} testID="profile-active-days">
          {activeDays === 1 ? 'יום תרגול אחד' : `${activeDays} ימי תרגול`}
        </AppText>
      </View>
      <View
        accessible
        accessibilityLabel={`${activeDays} ימי תרגול ב-${WEEKS} השבועות האחרונים`}
        style={{ flexDirection: 'row', gap: 4, justifyContent: 'space-between' }}
      >
        {columns.map((week, w) => (
          <View key={w} style={{ flex: 1, gap: 4 }}>
            {week.map((cell) => (
              <View
                key={cell.day}
                style={{ aspectRatio: 1, borderRadius: 4, backgroundColor: cell.level === undefined ? 'transparent' : empty, overflow: 'hidden' }}
              >
                {cell.level ? <View style={{ flex: 1, backgroundColor: c.primaryFill, opacity: OPACITY[cell.level] }} /> : null}
              </View>
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}
