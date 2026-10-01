import { describe, expect, it } from 'vitest';

import { BAD_RICH_RE, splitRich, stripRich } from './rich';

describe('splitRich', () => {
  it('splits Arabic and emphasis out of Hebrew text', () => {
    expect(splitRich('לפני {ar:يا} שם, {b:תמיד}.')).toEqual([
      { type: 'text', text: 'לפני ' },
      { type: 'ar', text: 'يا' },
      { type: 'text', text: ' שם, ' },
      { type: 'b', text: 'תמיד' },
      { type: 'text', text: '.' },
    ]);
  });
  it('returns plain text as one part and leaves gendered Hebrew alone', () => {
    expect(splitRich('שלום')).toEqual([{ type: 'text', text: 'שלום' }]);
    expect(splitRich('{תוכל|תוכלי}')).toEqual([{ type: 'text', text: '{תוכל|תוכלי}' }]);
    expect(splitRich('')).toEqual([]);
  });
  it('stripRich drops the markup', () => {
    expect(stripRich('{ar:يا} {b:כרים}')).toBe('يا כרים');
  });
  it('flags French quotes and broken markup', () => {
    expect(BAD_RICH_RE.test('«يا»')).toBe(true);
    expect(BAD_RICH_RE.test('{ar:يا')).toBe(true);
    expect(BAD_RICH_RE.test('{x:يا}')).toBe(true);
    expect(BAD_RICH_RE.test('{ar:يا} {תוכל|תוכלי}')).toBe(false);
  });
});
