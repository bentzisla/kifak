import { describe, expect, it } from 'vitest';

import { compareVersions, packsOlderThanApp } from './version';

describe('compareVersions', () => {
  it('compares numerically, part by part', () => {
    expect(compareVersions('1.8.0', '1.8.0')).toBe(0);
    expect(compareVersions('1.7.1', '1.8.0')).toBeLessThan(0);
    expect(compareVersions('1.10.0', '1.9.9')).toBeGreaterThan(0);
    expect(compareVersions('2', '1.99.99')).toBeGreaterThan(0);
    expect(compareVersions('1.8', '1.8.0')).toBe(0);
  });
  it('counts an empty or malformed version as the oldest', () => {
    expect(compareVersions('', '0.0.1')).toBeLessThan(0);
    expect(compareVersions('abc', '1.0.0')).toBeLessThan(0);
    expect(compareVersions('1.0.0', undefined)).toBeGreaterThan(0);
    expect(compareVersions('', 'x')).toBe(0);
  });
});

describe('packsOlderThanApp', () => {
  it('is true only when the packs are strictly older', () => {
    expect(packsOlderThanApp('1.7.1', '1.8.0')).toBe(true);
    expect(packsOlderThanApp('', '1.8.0')).toBe(true);
    expect(packsOlderThanApp('1.8.0', '1.8.0')).toBe(false);
    expect(packsOlderThanApp('1.9.0', '1.8.0')).toBe(false);
  });
  it('never blocks when the app version is unknown', () => {
    expect(packsOlderThanApp('1.0.0', undefined)).toBe(false);
  });
});
