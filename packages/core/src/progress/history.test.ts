import { describe, expect, it } from 'vitest';

import { addLocalDays, daysEndingOn, weekdaySun0 } from './localDay';
import { dailyXpSeries, HISTORY_RANGES, historyXpSeries, XP_HISTORY_DAYS } from './xp';

describe('daysEndingOn / addLocalDays', () => {
  it('returns oldest-first inclusive windows ending on the given day', () => {
    expect(daysEndingOn('2026-10-02', 7)).toEqual([
      '2026-09-26',
      '2026-09-27',
      '2026-09-28',
      '2026-09-29',
      '2026-09-30',
      '2026-10-01',
      '2026-10-02',
    ]);
    expect(daysEndingOn('2026-03-01', 1)).toEqual(['2026-03-01']);
    expect(daysEndingOn('2026-03-01', 0)).toEqual([]);
  });

  it('crosses month, year and leap-day boundaries', () => {
    expect(addLocalDays('2026-01-31', 1)).toBe('2026-02-01');
    expect(addLocalDays('2026-01-01', -1)).toBe('2025-12-31');
    expect(addLocalDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(addLocalDays('2028-02-29', 1)).toBe('2028-03-01');
    expect(daysEndingOn('2026-01-02', 5)[0]).toBe('2025-12-29');
  });

  it('weekdaySun0 is Sunday=0 and ignores the clock', () => {
    expect(weekdaySun0('2026-10-02')).toBe(5); // Friday
    expect(weekdaySun0('2026-10-04')).toBe(0); // Sunday
    expect(weekdaySun0('2026-10-03')).toBe(6); // Saturday
  });
});

describe('dailyXpSeries / historyXpSeries', () => {
  it('fills missing days with 0 so the series has no gaps', () => {
    const byDay = { '2026-10-01': 15, '2026-10-02': 30 };
    const series = historyXpSeries(byDay, '2026-10-02', 7);
    expect(series).toHaveLength(7);
    expect(series.map((p) => p.xp)).toEqual([0, 0, 0, 0, 0, 15, 30]);
    expect(series[0]).toEqual({ day: '2026-09-26', xp: 0 });
    expect(series[6]).toEqual({ day: '2026-10-02', xp: 30 });
  });

  it('treats an empty log as a flat zero series, not a missing range', () => {
    expect(historyXpSeries({}, '2026-05-10', 7).every((p) => p.xp === 0)).toBe(true);
    expect(historyXpSeries({}, '2026-05-10', 30)).toHaveLength(30);
    expect(dailyXpSeries({}, daysEndingOn('2026-05-10', 30)).map((p) => p.xp)).toEqual(Array(30).fill(0));
  });

  it('sums only the mapped day and ignores leftover keys outside the window', () => {
    const byDay = {
      '2026-08-01': 99,
      '2026-09-20': 10,
      '2026-10-02': 20,
      '2026-10-03': 40,
    };
    const series = historyXpSeries(byDay, '2026-10-02', 30);
    expect(series).toHaveLength(XP_HISTORY_DAYS);
    expect(series.find((p) => p.day === '2026-08-01')).toBeUndefined();
    expect(series.find((p) => p.day === '2026-09-20')?.xp).toBe(10);
    expect(series.at(-1)).toEqual({ day: '2026-10-02', xp: 20 });
    expect(series.filter((p) => p.xp > 0)).toHaveLength(2);
  });

  it('exposes the 7 and 30 day ranges the profile control uses', () => {
    expect(HISTORY_RANGES).toEqual([7, 30]);
  });
});
