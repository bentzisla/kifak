import { describe, expect, it } from 'vitest';

import { apartEms, fitSize, joinedEms } from './readingFit';

describe('reading drill word size', () => {
  it('keeps the full size before the first layout', () => {
    expect(fitSize(72, 0, apartEms(5))).toBe(72);
  });
  it('keeps a short word at the full size', () => {
    expect(fitSize(72, 345, joinedEms(3))).toBe(72);
  });
  it('shrinks a word pulled apart so its letters fit one line (r03.l2: فلوس)', () => {
    const size = fitSize(72, 345, apartEms(4));
    expect(size).toBeLessThan(72);
    expect(size * apartEms(4)).toBeLessThanOrEqual(345);
  });
  it('never goes below a readable floor', () => {
    expect(fitSize(72, 100, apartEms(20))).toBe(16);
  });
});
