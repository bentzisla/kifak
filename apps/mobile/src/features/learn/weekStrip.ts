import { addLocalDays, weekdaySun0, type LocalDay } from '@app/core';

export const WEEK_LETTERS = ['א', 'ב', 'ג', 'ד', 'ה', 'ו', 'ש'] as const;

export type WeekDayState = 'done' | 'missed' | 'today' | 'future';

/**
 * The seven days of the current week (Sunday first, as in Israel) for Today's week strip
 * (docs/plans/2026-11-redesign.md, screen 1): a past day is `done` when it has XP, else `missed`; today is `today` (its
 * ring shows the daily goal); the days after it are `future`. Time is passed in as the local day.
 */
export function weekStrip(today: LocalDay, xpByDay: Readonly<Record<string, number>>): { day: LocalDay; letter: string; state: WeekDayState }[] {
  const sunday = addLocalDays(today, -weekdaySun0(today));
  return WEEK_LETTERS.map((letter, i) => {
    const day = addLocalDays(sunday, i);
    const state: WeekDayState = day === today ? 'today' : day > today ? 'future' : (xpByDay[day] ?? 0) > 0 ? 'done' : 'missed';
    return { day, letter, state };
  });
}
