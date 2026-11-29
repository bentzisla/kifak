import { describe, expect, it } from 'vitest';

import { lexicon } from '@/data/content';

import { chunkWordTranslit, formTranslit, isHomograph } from './formTranslit';

describe('lexiconTranslit follows the shown form, not the learner gender', () => {
  const cases: [string, string, string][] = [
    ['مهندس', 'm', 'f'],
    ['مهندسة', 'f', 'm'],
    ['طالب', 'm', 'f'],
    ['طالبة', 'f', 'm'],
  ];
  for (const [ar] of cases) {
    it(`${ar} is the same for both learners`, () => {
      expect(formTranslit(ar, 'm', lexicon)).toBeDefined();
      expect(formTranslit(ar, 'm', lexicon)).toBe(formTranslit(ar, 'f', lexicon));
    });
  }

  it('masculine and feminine forms differ', () => {
    expect(formTranslit('مهندسة', 'm', lexicon)).not.toBe(formTranslit('مهندس', 'm', lexicon));
    expect(formTranslit('طالبة', 'm', lexicon)).not.toBe(formTranslit('طالب', 'm', lexicon));
  });

  it('diacritics decide إنتَ / إنتِ', () => {
    for (const g of ['m', 'f'] as const) {
      expect(formTranslit('إنتَ', g, lexicon)).toBe('אִנְתֶה');
      expect(formTranslit('إنتِ', g, lexicon)).toBe('אִנְתִ');
    }
  });

  it('the prefixed وإنتَ / وإنتِ (u01 l4 fill_gap options) resolve to their own gender', () => {
    for (const g of ['m', 'f'] as const) {
      expect(formTranslit('وإنتَ', g, lexicon)).toBe('וּאִנְתֶה?');
      expect(formTranslit('وإنتِ', g, lexicon)).toBe('וּאִנְתִ?');
    }
  });

  it('an unvowelled spelling falls back to the learner gender', () => {
    expect(formTranslit('انت', 'm', lexicon)).toBe('אִנְתֶה');
    expect(formTranslit('انت', 'f', lexicon)).toBe('אִנְתִ');
  });
});

describe('an item written as two forms gives the one shown (Ben 2026-11-28: «נְצ\'ִיף / נְצ\'ִיפֶה» beside one word)', () => {
  it('נקי / נקייה, בתוכה / בתוכו', () => {
    for (const g of ['m', 'f'] as const) {
      expect(formTranslit('نضيف', g, lexicon)).toBe("נְצ'ִיף");
      expect(formTranslit('نضيفة', g, lexicon)).toBe("נְצ'ִיפֶה");
      expect(formTranslit('فيها', g, lexicon)).toBe('פִיהַא');
      expect(formTranslit('فيه', g, lexicon)).toBe('פִיה');
    }
  });

  it('the vowels decide כִּיפַכּ / כִּיפִכּ, and the learner gender a spelling without them', () => {
    expect(formTranslit('كيفِك؟', 'm', lexicon)).toBe('כִּיפִכּ');
    expect(formTranslit('كيفَك؟', 'f', lexicon)).toBe('כִּיפַכּ');
    expect(formTranslit('كيفك؟', 'm', lexicon)).toBe('כִּיפַכּ');
    expect(formTranslit('كيفك؟', 'f', lexicon)).toBe('כִּיפִכּ');
  });

  it('the pair itself keeps both', () => {
    expect(formTranslit('نضيف / نضيفة', 'm', lexicon)).toBe("נְצ'ִיף / נְצ'ִיפֶה");
  });
});

describe('isHomograph', () => {
  it('سكّر is sugar (u03) and close! (u14); بيت is one word', () => {
    expect(isHomograph('سكّر', lexicon)).toBe(true);
    expect(isHomograph('بيت', lexicon)).toBe(false);
  });
});

describe('chunkWordTranslit: a word the lexicon has only inside its chunks', () => {
  it('بدّي, عندي, مش', () => {
    expect(chunkWordTranslit('بدّي', 'm', lexicon)).toBe('בִּדִּי');
    expect(chunkWordTranslit('عندي', 'm', lexicon)).toBe('עִנְדִי');
    expect(chunkWordTranslit('مش', 'm', lexicon)).toBe('מִש');
  });

  it('a word written with its vowels reads as spelled, whatever the learner gender', () => {
    expect(chunkWordTranslit('حالِك', 'm', lexicon)).toBe('חַאלִכּ');
    expect(chunkWordTranslit('الضُّهر', 'm', lexicon)).toBeUndefined();
  });
});
