import { describe, expect, it } from 'vitest';

import { parseExtrasInPath, parseLevelEndsSeen } from './deviceState';

describe('parseExtrasInPath (ADR 0036 §6)', () => {
  it('reads the levels whose extension lessons are in the path, each once, in line order', () => {
    expect(parseExtrasInPath('["B1","A2","A2"]')).toEqual(['A2', 'B1']);
  });

  it('reads anything else as none: every level beside the path, the default', () => {
    expect(parseExtrasInPath(null)).toEqual([]);
    expect(parseExtrasInPath('not json')).toEqual([]);
    expect(parseExtrasInPath('{"A2":true}')).toEqual([]);
    expect(parseExtrasInPath('["A2","C1",3]')).toEqual(['A2']);
  });
});

describe('parseLevelEndsSeen (ADR 0036 §7)', () => {
  it('reads the levels whose end was shown', () => {
    expect(parseLevelEndsSeen('["A1","A2"]')).toEqual(['A1', 'A2']);
    expect(parseLevelEndsSeen(null)).toEqual([]);
    expect(parseLevelEndsSeen('["A1","deep",""]')).toEqual(['A1']);
  });
});
