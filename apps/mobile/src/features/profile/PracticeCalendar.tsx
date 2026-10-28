import { useMemo } from 'react';

import { useAppStore } from '@/data';
import { ActivityChart } from '@/features/friends/ActivityChart';
import { activityDays } from '@/features/friends/display';

import { PRACTICE_CALENDAR_LEGEND, PRACTICE_CALENDAR_TITLE } from './knowledgeCopy';
import { ownDayBars } from './ownDayBars';
import type { ProfileMeasuresData } from './useProfileMeasures';

/**
 * The learner's one activity card on Profile (ADR 0016 §4; vibe-coded audit, finding 5): the last 7 days as bars of XP and
 * the last 30 as day squares, darker the more XP the day had. It replaced the separate "XP לפי יום" chart and the plain
 * practice calendar, which showed the same days twice. Active days are the ones `recordActivity` counts for the streak.
 */
export function PracticeCalendar({ data }: { data: ProfileMeasuresData | undefined }) {
  const xpHistory = useAppStore((s) => s.xpHistory);
  const todayXp = useAppStore((s) => s.todayXp);
  const days = useMemo(() => {
    if (!data) return undefined;
    const summary = { activity30: data.activeDays };
    const month = activityDays(summary, data.today, 30) ?? [];
    const max = Math.max(0, ...month.map((d) => xpHistory[d.day] ?? 0));
    return {
      week: activityDays(summary, data.today, 7) ?? [],
      month: month.map((d) => ({ ...d, level: max > 0 ? (xpHistory[d.day] ?? 0) / max : undefined })),
      bars: ownDayBars(xpHistory, data.today),
    };
    // todayXp: today's XP changes without a new xpHistory object on some paths.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- todayXp is that re-run trigger
  }, [data, xpHistory, todayXp]);
  if (!days) return null;
  return (
    <ActivityChart
      week={days.week}
      month={days.month}
      bars={days.bars}
      showSessions={false}
      title={PRACTICE_CALENDAR_TITLE}
      legend={PRACTICE_CALENDAR_LEGEND}
      testID="profile-practice-calendar"
    />
  );
}
