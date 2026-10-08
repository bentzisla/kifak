import { describe, expect, it } from 'vitest';

import { COUNT_UP_MS, countUpValue } from './countUp';

describe('countUpValue', () => {
  it('starts at 0, ends exactly on the target and stays there', () => {
    expect(countUpValue(35, 0)).toBe(0);
    expect(countUpValue(35, COUNT_UP_MS)).toBe(35);
    expect(countUpValue(35, COUNT_UP_MS * 3)).toBe(35);
  });
  it('rises monotonically with whole numbers and never overshoots', () => {
    let prev = 0;
    for (let ms = 0; ms <= COUNT_UP_MS; ms += 16) {
      const v = countUpValue(48, ms);
      expect(Number.isInteger(v)).toBe(true);
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeLessThanOrEqual(48);
      prev = v;
    }
  });
  it('is ahead of a straight line early on (ease-out)', () => {
    expect(countUpValue(100, COUNT_UP_MS / 2)).toBeGreaterThan(50);
  });
  it('shows 0 for an empty or invalid target', () => {
    expect(countUpValue(0, 300)).toBe(0);
    expect(countUpValue(-5, 300)).toBe(0);
    expect(countUpValue(Number.NaN, 300)).toBe(0);
  });
});
