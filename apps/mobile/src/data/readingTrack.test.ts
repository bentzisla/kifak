import { describe, expect, it } from 'vitest';

import { effectiveIncludeSection0 } from './readingTrack';

describe('effectiveIncludeSection0 (ADR 0025 §3)', () => {
  it('keeps off as off', () => {
    expect(effectiveIncludeSection0(false, [])).toBe(false);
    expect(effectiveIncludeSection0(false, ['lesson:r01.l1'])).toBe(false);
  });
  it('keeps on for a new learner and for one who played a reading unit', () => {
    expect(effectiveIncludeSection0(true, [])).toBe(true);
    expect(effectiveIncludeSection0(true, ['lesson:r01.l1', 'lesson:u01.l1'])).toBe(true);
  });
  it('reads an old "on" as off for a learner already past the start of U01', () => {
    expect(effectiveIncludeSection0(true, ['lesson:u01.l1'])).toBe(false);
    expect(effectiveIncludeSection0(true, ['checkpoint:u03'])).toBe(false);
  });
});
