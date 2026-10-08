import { describe, expect, it } from 'vitest';

import { ownDayBars } from './ownDayBars';

const TODAY = '2026-10-07'; // a Wednesday

describe('ownDayBars', () => {
  it('gives seven days, oldest first, ending on today', () => {
    const bars = ownDayBars({}, TODAY);
    expect(bars.map((b) => b.day)).toEqual(['2026-10-01', '2026-10-02', '2026-10-03', '2026-10-04', '2026-10-05', '2026-10-06', '2026-10-07']);
    expect(bars.map((b) => b.today)).toEqual([false, false, false, false, false, false, true]);
    expect(bars.map((b) => b.weekday)).toEqual([4, 5, 6, 0, 1, 2, 3]);
  });
  it('takes the XP of each day and 0 for an idle one, ignoring days outside the week', () => {
    const bars = ownDayBars({ '2026-10-03': 25, '2026-10-07': 40, '2026-09-20': 99 }, TODAY);
    expect(bars.map((b) => b.xp)).toEqual([0, 0, 25, 0, 0, 0, 40]);
  });
  it('maps the sessions per day when given, else 0', () => {
    expect(ownDayBars({}, TODAY).every((b) => b.sessions === 0)).toBe(true);
    const bars = ownDayBars({ '2026-10-07': 40 }, TODAY, { '2026-10-07': 3, '2026-10-05': 1 });
    expect(bars.map((b) => b.sessions)).toEqual([0, 0, 0, 0, 1, 0, 3]);
  });
});
