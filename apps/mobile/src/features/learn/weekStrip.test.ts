import { describe, expect, it } from 'vitest';

import { weekStrip } from './weekStrip';

describe('weekStrip', () => {
  it('starts on Sunday and marks done, missed, today and future days', () => {
    // 2026-11-05 is a Thursday.
    const w = weekStrip('2026-11-05', { '2026-11-01': 12, '2026-11-03': 4, '2026-11-05': 9 });
    expect(w.map((d) => d.day)).toEqual(['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-11-05', '2026-11-06', '2026-11-07']);
    expect(w.map((d) => d.state)).toEqual(['done', 'missed', 'done', 'missed', 'today', 'future', 'future']);
    expect(w.map((d) => d.letter).join('')).toBe('אבגדהוש');
  });
  it('on a Sunday every later day is still ahead', () => {
    expect(weekStrip('2026-11-08', {}).map((d) => d.state)).toEqual(['today', 'future', 'future', 'future', 'future', 'future', 'future']);
  });
});
