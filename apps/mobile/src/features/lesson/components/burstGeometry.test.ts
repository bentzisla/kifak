import { describe, expect, it } from 'vitest';

import { BURST_MAX_RISE, BURST_PARTICLES, BURST_SPREAD, particleOffset } from './burstGeometry';

describe('particleOffset', () => {
  it('starts every star at the badge centre', () => {
    for (let i = 0; i < BURST_PARTICLES; i++) {
      const { x, y } = particleOffset(i, 0);
      expect(Math.abs(x) + Math.abs(y)).toBe(0); // (-0 counts as 0)
    }
  });

  it('never leaves the title row vertically, whatever the progress', () => {
    for (let i = 0; i < BURST_PARTICLES; i++) {
      for (const p of [0, 0.25, 0.5, 0.75, 1]) {
        const { x, y } = particleOffset(i, p);
        expect(Math.abs(y)).toBeLessThanOrEqual(BURST_MAX_RISE);
        expect(Math.abs(x)).toBeLessThanOrEqual(BURST_SPREAD);
      }
    }
  });

  it('fans out to both sides', () => {
    const xs = Array.from({ length: BURST_PARTICLES }, (_, i) => particleOffset(i, 1).x);
    expect(xs.some((x) => x > 0)).toBe(true);
    expect(xs.some((x) => x < 0)).toBe(true);
  });
});
