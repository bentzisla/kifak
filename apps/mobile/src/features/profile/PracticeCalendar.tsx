import { useMemo } from 'react';

import { ActivityChart } from '@/features/friends/ActivityChart';
import { activityDays } from '@/features/friends/display';

import { PRACTICE_CALENDAR_LEGEND, PRACTICE_CALENDAR_TITLE } from './knowledgeCopy';
import type { ProfileMeasuresData } from './useProfileMeasures';

/**
 * The practice calendar beside the streak (ADR 0016 §4): the friend profile's 7- and 30-day squares ("N מתוך 7 ימים"),
 * fed with the learner's own active days, the same days `recordActivity` counts for the streak. Regularity, not XP.
 */
export function PracticeCalendar({ data }: { data: ProfileMeasuresData | undefined }) {
  const days = useMemo(() => {
    if (!data) return undefined;
    const summary = { activity30: data.activeDays };
    return { week: activityDays(summary, data.today, 7) ?? [], month: activityDays(summary, data.today, 30) ?? [] };
  }, [data]);
  if (!days) return null;
  return (
    <ActivityChart
      week={days.week}
      month={days.month}
      title={PRACTICE_CALENDAR_TITLE}
      legend={PRACTICE_CALENDAR_LEGEND}
      testID="profile-practice-calendar"
    />
  );
}
