import { describe, expect, it } from 'vitest';

import { heG, SLASH_GENDER_RE } from './gendered';

describe('heG', () => {
  it('picks the form for the learner gender', () => {
    expect(heG('אחרי היחידה {תוכל|תוכלי} לברך', 'm')).toBe('אחרי היחידה תוכל לברך');
    expect(heG('אחרי היחידה {תוכל|תוכלי} לברך', 'f')).toBe('אחרי היחידה תוכלי לברך');
    expect(heG('{אתה|את} {עוזב|עוזבת}', 'f')).toBe('את עוזבת');
  });
  it('leaves plain text alone', () => {
    expect(heG('שלום', 'f')).toBe('שלום');
  });
});

describe('SLASH_GENDER_RE', () => {
  it('finds slash forms', () => {
    for (const s of ['תוכל/י', 'את/ה עוזב/ת', 'לא יודע/ת']) expect(SLASH_GENDER_RE.test(s)).toBe(true);
    for (const s of ['מסא/צבאח', 'שלום / להתראות', '1/2']) expect(SLASH_GENDER_RE.test(s)).toBe(false);
  });
});
