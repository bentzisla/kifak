import { describe, expect, it } from 'vitest';

import { answerCardSize } from './answerCardSize';

describe('answerCardSize', () => {
  it('keeps a word or a short phrase at arXL', () => {
    expect(answerCardSize('مرحبا')).toBe('XL');
    expect(answerCardSize('شو اسمك؟')).toBe('XL');
  });
  it('takes arL for a phrase', () => {
    expect(answerCardSize('ما بحبّ البصل')).toBe('L');
  });
  it('takes arM for a sentence (u26.l4: the answer that pushed "שמענו" off the screen)', () => {
    expect(answerCardSize('قهوة سادة، لو سمحت.')).toBe('M');
    expect(answerCardSize('لأ، ما بصير! والله لازم تاكل.')).toBe('M');
  });
  it('does not count vowel marks or shadda', () => {
    expect(answerCardSize('مَرْحَبًا')).toBe(answerCardSize('مرحبا'));
    expect(answerCardSize('بحبّ')).toBe('XL');
  });
});
