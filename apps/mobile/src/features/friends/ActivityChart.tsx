import { View } from 'react-native';

import { AppText, Card, useTheme } from '@/ui';

import { copy } from './copy';
import { DayBars } from './DayBars';
import { activeDayCount, dayBarTotals, HE_WEEKDAY, type ActivityDay, type DayBar } from './display';

const WEEK_SQUARE = 32;
/** 10 of them and 9 gaps (236dp) fit a 320dp-wide phone inside the screen gutters and the card's own padding. */
const MONTH_SQUARE = 20;
const GAP = 4;
/** 30 squares in three rows of ten. */
const MONTH_PER_ROW = 10;
/** The ring of today (2) and a hair of air (1) on every side, kept on every square so the grid stays aligned. */
const RING = 3;

/**
 * One square per day. The state is told by shape and fill, not by colour alone: a day with activity is a filled square, a
 * day without is an empty one on a sunken fill with a thin outline, and today has one more ring around it. No XP, no
 * numbers per day: only whether the day had activity (docs/screens/friend-profile.md §3).
 */
function Square({ day, size, testID }: { day: ActivityDay; size: number; testID?: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View
      testID={testID}
      style={{
        width: size,
        height: size,
        borderRadius: 8,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderColor: day.today ? c.primary : 'transparent',
      }}
    >
      <View
        style={{
          width: size - 2 * RING,
          height: size - 2 * RING,
          borderRadius: 4,
          backgroundColor: day.active ? c.primary : c.bgSunken,
          // A fuller day is a darker square; never fainter than 40%, so "active" still reads as filled.
          opacity: day.active && day.level !== undefined ? 0.4 + 0.6 * Math.max(0, Math.min(1, day.level)) : 1,
          borderWidth: day.active ? 0 : 1.5,
          borderColor: c.outline,
        }}
      />
    </View>
  );
}

/**
 * The friend's activity of the last 7 and 30 days as rows of day squares (docs/screens/friend-profile.md §3), under the
 * stats card and next to the dots of the current week, which stay. `week` and `month` come from `activityDays`, oldest
 * first and ending today. Each chart is one element for a screen reader, with its count. `bars` (from `recentDayBars`,
 * ADR 0010) turns the 7-day row into bars of XP and sessions; without it (an older server) the row stays squares.
 * `title` and `legend` replace the friend wording: the learner's own practice calendar on Profile (ADR 0016 §4) uses them.
 */
export function ActivityChart({
  week,
  month,
  bars,
  title = copy.profile.activityTitle,
  legend = copy.profile.activityLegend,
  testID = 'friend-activity',
  showSessions = true,
}: {
  week: readonly ActivityDay[];
  month: readonly ActivityDay[];
  bars?: readonly DayBar[] | null;
  title?: string;
  legend?: string;
  testID?: string;
  /** False on the learner's own profile: the store keeps no sessions per day, so the bars show XP only. */
  showSessions?: boolean;
}) {
  const { theme } = useTheme();
  const weekActive = activeDayCount(week);
  const monthActive = activeDayCount(month);
  const showBars = !!bars && bars.length > 0 && bars.every((b) => b.known);
  const totals = showBars ? dayBarTotals(bars) : null;
  const rows = Array.from({ length: Math.ceil(month.length / MONTH_PER_ROW) }, (_, i) => month.slice(i * MONTH_PER_ROW, (i + 1) * MONTH_PER_ROW));

  return (
    <Card variant="flat" style={{ gap: theme.space.s5 }} testID={testID}>
      <AppText variant="heCaption" color="textSecondary" accessibilityRole="header">
        {title}
      </AppText>

      <View style={{ gap: theme.space.s3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: theme.space.s3 }}>
          <AppText variant="heBodyStrong">{copy.profile.activity7Title}</AppText>
          <AppText variant="heSmall" color="textSecondary" testID={`${testID}-7-count`}>
            {totals ? (showSessions ? copy.profile.weekTotals(totals.xp, totals.sessions) : `${totals.xp} XP`) : copy.profile.activityCount(weekActive, week.length)}
          </AppText>
        </View>
        {showBars ? (
          <>
            <DayBars days={bars} testID={`${testID}-7`} showSessions={showSessions} />
            {showSessions ? (
              <AppText variant="heCaption" color="textTertiary" testID={`${testID}-7-legend`}>
                {copy.profile.dayBarsLegend}
              </AppText>
            ) : null}
          </>
        ) : (
          <View
            testID={`${testID}-7`}
            accessible
            accessibilityRole="image"
            accessibilityLabel={copy.profile.activityA11y(weekActive, week.length)}
            style={{ flexDirection: 'row', gap: GAP, alignSelf: 'flex-start' }}
          >
            {week.map((day) => (
              <View key={day.day} style={{ width: WEEK_SQUARE, alignItems: 'center', gap: 2 }}>
                <Square day={day} size={WEEK_SQUARE} testID={`${testID}-7-${day.day}-${day.active ? 'active' : 'idle'}${day.today ? '-today' : ''}`} />
                <AppText variant="heCaption" color={day.today ? 'primary' : 'textTertiary'}>
                  {HE_WEEKDAY[day.weekday]}
                </AppText>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={{ gap: theme.space.s3 }}>
        <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: theme.space.s3 }}>
          <AppText variant="heBodyStrong">{copy.profile.activity30Title}</AppText>
          <AppText variant="heSmall" color="textSecondary" testID={`${testID}-30-count`}>
            {copy.profile.activityCount(monthActive, month.length)}
          </AppText>
        </View>
        <View
          testID={`${testID}-30`}
          accessible
          accessibilityRole="image"
          accessibilityLabel={copy.profile.activityA11y(monthActive, month.length)}
          style={{ gap: GAP, alignSelf: 'flex-start' }}
        >
          {rows.map((row, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: GAP }}>
              {row.map((day) => (
                <Square key={day.day} day={day} size={MONTH_SQUARE} testID={`${testID}-30-${day.day}-${day.active ? 'active' : 'idle'}${day.today ? '-today' : ''}`} />
              ))}
            </View>
          ))}
        </View>
      </View>

      <AppText variant="heCaption" color="textTertiary">
        {legend}
      </AppText>
    </Card>
  );
}
