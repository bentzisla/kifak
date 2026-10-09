import { daysEndingOn, weekdaySun0, type LocalDay } from '@app/core';

import type { DayBar } from '@/features/friends/display';

/**
 * The learner's own last seven local days as `DayBars` columns, oldest first, ending on `today`: the XP of each day from
 * the store's per-day XP, and the number of sessions when `sessionsByDay` is given (the store keeps none per day yet, so
 * the profile passes nothing and shows XP only; unknown sessions are 0 here and the chart hides that row).
 */
export function ownDayBars(
  xpByDay: Readonly<Record<string, number | undefined>>,
  today: LocalDay,
  sessionsByDay?: Readonly<Record<string, number | undefined>>,
): DayBar[] {
  return daysEndingOn(today, 7).map((day) => ({
    day,
    weekday: weekdaySun0(day),
    xp: xpByDay[day] ?? 0,
    sessions: sessionsByDay?.[day] ?? 0,
    today: day === today,
    known: true,
  }));
}
