import { describe, expect, it } from 'vitest';

import { datesLine, earlyVsNowLine, unitLine, unitNumbers, VOICE_INTRO, VOICE_PRIVACY } from './voiceCopy';

describe('voice card copy', () => {
  it('numbers units like the Learn tab (section 0 has none)', () => {
    const n = unitNumbers([
      { id: 0, units: [{ id: 'u00' }] },
      { id: 1, units: [{ id: 'u01' }, { id: 'u02' }] },
      { id: 2, units: [{ id: 'u03' }] },
    ]);
    expect([...n.entries()]).toEqual([
      ['u00', undefined],
      ['u01', 1],
      ['u02', 2],
      ['u03', 3],
    ]);
    expect(unitLine(3, 'בשוק')).toBe('יחידה 3 · בשוק');
    expect(unitLine(undefined, 'צלילים')).toBe('צלילים');
  });

  it('dates and the early vs now line', () => {
    const a = new Date(2026, 9, 12, 10).getTime();
    const b = new Date(2026, 9, 18, 10).getTime();
    expect(datesLine(a, undefined)).toBe('הוקלט ב-12.10');
    expect(datesLine(a, b)).toBe('הראשונה 12.10 · האחרונה 18.10');
    expect(earlyVsNowLine('יחידה 1', 'יחידה 9')).toBe('ההקלטה הראשונה מיחידה 1, ליד האחרונה מיחידה 9');
  });

  it('says that the recordings stay on the device, without guillemets', () => {
    expect(VOICE_PRIVACY).toContain('רק במכשיר הזה');
    for (const t of [VOICE_INTRO, VOICE_PRIVACY]) expect(t).not.toMatch(/[«»]/);
  });
});
