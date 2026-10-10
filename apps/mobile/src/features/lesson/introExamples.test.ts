import type { ArText } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { splitExamples } from './introExamples';

const t = (ar: string, heTranslit: string, extra: Partial<ArText> = {}): ArText => ({ ar, heTranslit, ...extra });

describe('splitExamples', () => {
  it('is undefined without the separator, so the card renders as before', () => {
    expect(splitExamples(t('مرحبا', 'מַרְחַבָּא'), 'm')).toBeUndefined();
    // A dot without the surrounding spaces is not the list separator.
    expect(splitExamples(t('أ·ب', 'א·ב'), 'm')).toBeUndefined();
  });

  it('splits Arabic and transliteration one to one when the counts match', () => {
    const split = splitExamples(t('راسي بوجعني · إيدي بتوجعني', 'רַאסִי בּוֹגַ\'עְנִי · אִידִי בְּתוּגַ\'עְנִי'), 'm')!;
    expect(split.translitJoined).toBeUndefined();
    expect(split.examples).toEqual([
      { ar: 'راسي بوجعني', heTranslit: 'רַאסִי בּוֹגַ\'עְנִי' },
      { ar: 'إيدي بتوجعني', heTranslit: 'אִידִי בְּתוּגַ\'עְנִי' },
    ]);
  });

  it('keeps the joined transliteration when the counts do not match', () => {
    const split = splitExamples(t('أ · ب · ج', 'א · ב'), 'm')!;
    expect(split.examples.map((e) => e.ar)).toEqual(['أ', 'ب', 'ج']);
    expect(split.examples.every((e) => e.heTranslit === '')).toBe(true);
    expect(split.translitJoined).toBe('א · ב');
  });

  it('splits the vocalized text too when it lines up, and drops it when it does not', () => {
    const lined = splitExamples(t('أ · ب', 'א · ב', { arVocalized: 'أَ · بَ' }), 'm')!;
    expect(lined.examples.map((e) => e.arVocalized)).toEqual(['أَ', 'بَ']);
    const off = splitExamples(t('أ · ب', 'א · ב', { arVocalized: 'أَ' }), 'm')!;
    expect(off.examples.map((e) => e.arVocalized)).toEqual([undefined, undefined]);
  });

  it('resolves the learner gender before splitting', () => {
    const text = t('x · y', 'x · y', {
      byGender: { m: t('أنا تعبان · أنا مبسوط', 'תַּעְבַּאן · מַבְּסוּט'), f: t('أنا تعبانة · أنا مبسوطة', 'תַּעְבַּאנֶה · מַבְּסוּטַה') },
    });
    expect(splitExamples(text, 'm')!.examples.map((e) => e.ar)).toEqual(['أنا تعبان', 'أنا مبسوط']);
    expect(splitExamples(text, 'f')!.examples.map((e) => e.heTranslit)).toEqual(['תַּעְבַּאנֶה', 'מַבְּסוּטַה']);
  });

  it('ignores empty pieces from a stray separator', () => {
    expect(splitExamples(t('أ · ', 'א · '), 'm')).toBeUndefined();
  });
});
