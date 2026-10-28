import { describe, expect, it } from 'vitest';

import { parseAudioSpeed } from './deviceState';

describe('parseAudioSpeed', () => {
  it('reads the stored speed, and anything else as normal', () => {
    expect(parseAudioSpeed('slow')).toBe('slow');
    expect(parseAudioSpeed('fast')).toBe('fast');
    expect(parseAudioSpeed('normal')).toBe('normal');
    expect(parseAudioSpeed(null)).toBe('normal');
    expect(parseAudioSpeed('1.5')).toBe('normal');
  });
});
