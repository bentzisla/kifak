import { addLocalDays, weekdaySun0, type LocalDay } from '@app/core';

export interface HeatCell {
  day: LocalDay;
  /** 0 (no practice) to 4 (the busiest day of the period), by the day's XP; undefined for a day still to come. */
  level?: 0 | 1 | 2 | 3 | 4;
}

/**
 * The mockup's practice calendar on Me: the last `weeks` weeks as columns of seven days (Sunday first), oldest week
 * first, this week last. A day is shaded by its XP against the period's busiest day; days after today are blank.
 */
export function heatmap(today: LocalDay, xpByDay: Readonly<Record<string, number>>, weeks = 15): { columns: HeatCell[][]; activeDays: number } {
  const start = addLocalDays(today, -weekdaySun0(today) - 7 * (weeks - 1));
  const days = Array.from({ length: weeks * 7 }, (_, i) => addLocalDays(start, i));
  const max = Math.max(0, ...days.filter((d) => d <= today).map((d) => xpByDay[d] ?? 0));
  let activeDays = 0;
  const cells = days.map((day): HeatCell => {
    if (day > today) return { day };
    const xp = xpByDay[day] ?? 0;
    if (xp > 0) activeDays++;
    return { day, level: xp <= 0 || max === 0 ? 0 : (Math.max(1, Math.ceil((4 * xp) / max)) as 1 | 2 | 3 | 4) };
  });
  return { columns: Array.from({ length: weeks }, (_, w) => cells.slice(w * 7, w * 7 + 7)), activeDays };
}
