import type { ArText } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { exampleRowGloss, splitExamples } from './introExamples';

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
describe('splitExamples: Hebrew meaning of each example', () => {
  const text = t('أ · ب · ج', 'א · ב · ג');

  it('returns one Hebrew line per example when the counts match', () => {
    expect(splitExamples(text, 'm', ['אחד', 'שניים', 'שלושה'])!.he).toEqual(['אחד', 'שניים', 'שלושה']);
  });

  it('ignores the list silently when the counts do not match', () => {
    expect(splitExamples(text, 'm', ['אחד', 'שניים'])!.he).toBeUndefined();
    expect(splitExamples(text, 'm', ['א', 'ב', 'ג', 'ד'])!.he).toBeUndefined();
    expect(splitExamples(text, 'm', [])!.he).toBeUndefined();
  });

  it('has no Hebrew when the item has none (rows render as before)', () => {
    expect(splitExamples(text, 'm')!.he).toBeUndefined();
    expect(splitExamples(text, 'm', undefined)).toEqual(splitExamples(text, 'm'));
  });

  it('keeps the Hebrew when the transliteration does not line up', () => {
    const split = splitExamples(t('أ · ب', 'א'), 'm', ['אחד', 'שניים'])!;
    expect(split.translitJoined).toBe('א');
    expect(split.he).toEqual(['אחד', 'שניים']);
  });

  it('serves both gendered variants with one list of the same length', () => {
    const gendered = t('x · y', 'x · y', {
      byGender: { m: t('أنا تعبان · أنا مبسوط', 'א · ב'), f: t('أنا تعبانة · أنا مبسوطة', 'ג · ד') },
    });
    const he = ['אני עייף', 'אני שמח'];
    expect(splitExamples(gendered, 'm', he)!.he).toEqual(he);
    expect(splitExamples(gendered, 'f', he)!.he).toEqual(he);
    expect(splitExamples(gendered, 'f', ['אני עייפה'])!.he).toBeUndefined();
  });

  it('is undefined for a single phrase even with Hebrew examples given', () => {
    expect(splitExamples(t('مرحبا', 'מרחבא'), 'm', ['שלום'])).toBeUndefined();
  });
});

describe('exampleRowGloss: the popup of a single-word example row', () => {
  const paradigm = t('كتبت · كتبتي · كتب · كتبت', 'כַּתַבְּת · כַּתַבְּתִי · כַּתַב · כַּתְבַת');
  const he = ['אני כתבתי / אתה כתבת', 'את כתבת', 'הוא כתב', 'היא כתבה'];

  it('takes the Arabic, the Hebrew and the transliteration from the row itself, so homographs stay apart', () => {
    const split = splitExamples(paradigm, 'm', he)!;
    const first = exampleRowGloss(split.examples[0]!, split.he![0], 'm', 'g.past_sound');
    const fourth = exampleRowGloss(split.examples[3]!, split.he![3], 'm', 'g.past_sound');
    expect(first).toEqual({ itemId: 'g.past_sound', ar: 'كتبت', he: 'אני כתבתי / אתה כתבת', heTranslit: 'כַּתַבְּת' });
    expect(fourth).toEqual({ itemId: 'g.past_sound', ar: 'كتبت', he: 'היא כתבה', heTranslit: 'כַּתְבַת' });
  });

  it('counts a slash pair as one word', () => {
    const split = splitExamples(t('رايح/رايحة · جاي', 'רַאיִח/רַאיְחַה · גַ\'אי'), 'm', ['הולך/ת', 'בא'])!;
    expect(exampleRowGloss(split.examples[0]!, split.he![0], 'm', 'g.x')).toMatchObject({ ar: 'رايح/رايحة', he: 'הולך/ת' });
  });

  it('leaves a multi-word row to the per-word lexicon lookup', () => {
    const split = splitExamples(t('أنا تعبان · هو مبسوط', 'א · ב'), 'm', ['אני עייף', 'הוא שמח'])!;
    expect(exampleRowGloss(split.examples[0]!, split.he![0], 'm', 'g.x')).toBeUndefined();
  });

  it('has no row gloss without a Hebrew line for the row', () => {
    const split = splitExamples(paradigm, 'm')!;
    expect(split.he).toBeUndefined();
    expect(exampleRowGloss(split.examples[0]!, undefined, 'm', 'g.x')).toBeUndefined();
    expect(exampleRowGloss(split.examples[0]!, '  ', 'm', 'g.x')).toBeUndefined();
  });

  it('omits the transliteration when it did not line up with the rows', () => {
    const split = splitExamples(t('أ · ب', 'א'), 'm', ['אחד', 'שניים'])!;
    expect(exampleRowGloss(split.examples[0]!, split.he![0], 'm', 'g.x')).toEqual({ itemId: 'g.x', ar: 'أ', he: 'אחד', heTranslit: undefined });
  });

  it('resolves the learner gender in the Hebrew and in the Arabic row', () => {
    const text = t('x · y', 'x · y', {
      byGender: { m: t('أنا تعبان · أنا مبسوط', 'תַּעְבַּאן · מַבְּסוּט'), f: t('أنا تعبانة · أنا مبسوطة', 'תַּעְבַּאנֶה · מַבְּסוּטַה') },
    });
    const he2 = ['אני {עייף|עייפה}', 'אני {שמח|שמחה}'];
    const f = splitExamples(text, 'f', he2)!;
    expect(exampleRowGloss({ ar: 'تعبانة', heTranslit: 'תַּעְבַּאנֶה' }, f.he![0], 'f', 'g.x')).toMatchObject({ he: 'אני עייפה' });
    expect(exampleRowGloss({ ar: 'تعبان', heTranslit: 'תַּעְבַּאן' }, f.he![0], 'm', 'g.x')).toMatchObject({ he: 'אני עייף' });
  });
});
