import { describe, expect, it } from 'vitest';

import { isArabicAnswer } from './arabicAnswer';

describe('isArabicAnswer', () => {
  it('is true for Arabic answers only', () => {
    expect(isArabicAnswer('مش رح')).toBe(true);
    expect(isArabicAnswer('كيفِك يا سميرة؟')).toBe(true);
  });
  it('is false for Hebrew copy, also when it quotes Arabic', () => {
    expect(isArabicAnswer('לא אעשה (שלילת העתיד: {ar:مش رح} לפני פועל)')).toBe(false);
    expect(isArabicAnswer('לא אעשה مش رح')).toBe(false);
    expect(isArabicAnswer('שלום')).toBe(false);
    expect(isArabicAnswer('{ar:مش رح}')).toBe(false);
  });
});
