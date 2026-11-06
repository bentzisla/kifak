import { describe, expect, it } from 'vitest';

import { heatmap } from './heatmap';

describe('heatmap', () => {
  it('lays out 15 Sunday-first weeks ending with this week, shaded by XP against the busiest day', () => {
    // 2026-11-05 is a Thursday.
    const { columns, activeDays } = heatmap('2026-11-05', { '2026-11-05': 40, '2026-11-02': 10, '2026-07-01': 5 });
    expect(columns).toHaveLength(15);
    expect(columns[14]![0]!.day).toBe('2026-11-01');
    expect(columns[14]![4]).toEqual({ day: '2026-11-05', level: 4 });
    expect(columns[14]![1]).toEqual({ day: '2026-11-02', level: 1 });
    expect(columns[14]![5]!.level).toBeUndefined();
    expect(activeDays).toBe(2);
  });
});
