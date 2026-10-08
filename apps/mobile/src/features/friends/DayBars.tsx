import { View } from 'react-native';

import { AppText, Icon, useTheme } from '@/ui';

import { DAY_BAR_TRACK, dayBarHeight, dayBarScale, dayBarsLabel, HE_WEEKDAY, type DayBar } from './display';

const TRACK = DAY_BAR_TRACK;
const BAR_WIDTH = 28;
const GAP = 4;
const RADIUS = 8;

/**
 * The last seven days of one person as bars (ADR 0010, docs/screens/friend-profile.md §3), oldest first and ending on
 * the viewer's today, in the same order as the week dots. Each column: the XP on top (empty for 0), a bar in a sunken
 * track (today's track has a `primary` ring, so the state is told by shape and not by colour alone), the weekday letter and the
 * number of sessions with a small book. The whole chart is ONE element for a screen reader, which hears the days with
 * activity. Self-contained: it takes only the bars, so the learner's own profile can reuse it; there `showSessions` is false when the
 * numbers of sessions are not known per day, and the row of session counts is left out.
 */
export function DayBars({ days, testID = 'day-bars', showSessions = true }: { days: readonly DayBar[]; testID?: string; showSessions?: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const scaleXp = dayBarScale(days);

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="image"
      accessibilityLabel={dayBarsLabel(days, showSessions)}
      style={{ flexDirection: 'row', gap: GAP }}
    >
      {days.map((day) => {
        const height = dayBarHeight(day.xp, scaleXp);
        return (
          <View key={day.day} testID={`${testID}-${day.day}${day.today ? '-today' : ''}`} style={{ flex: 1, alignItems: 'center', gap: 2 }}>
            <AppText variant="heCaption" color="textSecondary" numberOfLines={1} style={{ fontVariant: ['tabular-nums'], minHeight: 18 }} testID={`${testID}-${day.day}-xp`}>
              {day.xp > 0 ? String(day.xp) : ''}
            </AppText>
            <View
              style={{
                width: BAR_WIDTH,
                height: TRACK,
                borderRadius: RADIUS,
                backgroundColor: c.bgSunken,
                justifyContent: 'flex-end',
                overflow: 'hidden',
              }}
            >
              {height > 0 ? <View style={{ height, backgroundColor: c.primary }} /> : null}
              {day.today ? (
                <View pointerEvents="none" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0, borderRadius: RADIUS, borderWidth: 2, borderColor: c.primary }} />
              ) : null}
            </View>
            <AppText variant="heCaption" color={day.today ? 'primary' : 'textTertiary'}>
              {HE_WEEKDAY[day.weekday]}
            </AppText>
            {showSessions ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }} testID={`${testID}-${day.day}-n`}>
                {day.sessions > 0 ? <Icon name="book" size={12} color="textSecondary" strokeWidth={2} /> : null}
                <AppText variant="heCaption" color="textSecondary" style={{ fontVariant: ['tabular-nums'] }}>
                  {day.sessions > 0 ? String(day.sessions) : '·'}
                </AppText>
              </View>
            ) : null}
          </View>
        );
      })}
    </View>
  );
}
