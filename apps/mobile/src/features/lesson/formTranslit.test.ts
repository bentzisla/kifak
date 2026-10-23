import { describe, expect, it } from 'vitest';

import { lexicon } from '@/data/content';

import { formTranslit } from './formTranslit';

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
