import { describe, expect, it } from 'vitest';

import { parseSpokenByDay } from './deviceState';

describe('parseSpokenByDay', () => {
  it('reads stored day counts and drops anything unusable', () => {
    expect(parseSpokenByDay('{"2026-10-18":3,"2026-10-17":1}')).toEqual({ '2026-10-18': 3, '2026-10-17': 1 });
    expect(parseSpokenByDay('{"2026-10-18":-1,"x":2,"2026-10-17":1.5,"2026-10-16":"2"}')).toEqual({});
    expect(parseSpokenByDay(null)).toEqual({});
    expect(parseSpokenByDay('not json')).toEqual({});
    expect(parseSpokenByDay('[1]')).toEqual({});
  });
});
