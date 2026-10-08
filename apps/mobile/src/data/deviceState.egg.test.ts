import { describe, expect, it } from 'vitest';

import { parseEggDiscoveries } from './deviceState';

describe('parseEggDiscoveries', () => {
  it('reads a stored count and treats anything else as 0', () => {
    expect(parseEggDiscoveries('3')).toBe(3);
    expect(parseEggDiscoveries(null)).toBe(0);
    expect(parseEggDiscoveries('')).toBe(0);
    expect(parseEggDiscoveries('abc')).toBe(0);
    expect(parseEggDiscoveries('-2')).toBe(0);
    expect(parseEggDiscoveries('1.5')).toBe(0);
  });
});
