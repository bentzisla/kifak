import { describe, expect, it } from 'vitest';

import { isNewWord, newWordKeys } from './newWords';

describe('new words of a lesson', () => {
  const keys = newWordKeys([
    { text: { ar: 'مرحبا', arVocalized: 'مَرْحَبا', heTranslit: 'מַרְחַבַּא' } },
    { text: { ar: 'مع السلامة', arVocalized: 'مَعَ السَّلامَة', heTranslit: 'מַע אִסַּלַאמֶה' } },
    {
      text: {
        ar: 'منيح / منيحة',
        heTranslit: 'מְנִיח / מְנִיחַה',
        byGender: { m: { ar: 'منيح', heTranslit: 'מְנִיח' }, f: { ar: 'منيحة', heTranslit: 'מְנִיחַה' } },
      },
    },
  ]);

  it('matches every word of a new item, vocalized or not, with punctuation', () => {
    expect(isNewWord(keys, 'مرحبا')).toBe(true);
    expect(isNewWord(keys, 'مَرْحَبا')).toBe(true);
    expect(isNewWord(keys, 'السَّلامَة')).toBe(true);
    expect(isNewWord(keys, 'مرحبا،')).toBe(true);
  });

  it('matches both gendered forms', () => {
    expect(isNewWord(keys, 'منيح')).toBe(true);
    expect(isNewWord(keys, 'منيحة')).toBe(true);
  });

  it('leaves other words plain', () => {
    expect(isNewWord(keys, 'كيفك')).toBe(false);
    expect(isNewWord(keys, '؟')).toBe(false);
    expect(isNewWord(new Set(), 'مرحبا')).toBe(false);
  });
});
