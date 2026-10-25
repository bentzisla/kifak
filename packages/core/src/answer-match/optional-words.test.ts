import { describe, expect, it } from 'vitest';

import { optionalYomVariants, withOptionalYom } from './optional-words';

describe('optionalYomVariants', () => {
  it('adds يوم before a bare weekday and removes it from يوم + weekday', () => {
    expect(optionalYomVariants('الأربع', 'ar')).toEqual(['يوم الأربع']);
    expect(optionalYomVariants('يوم الأربع', 'ar')).toEqual(['الأربع']);
    expect(optionalYomVariants('رح أجي يوم الحد الساعة وحدة', 'ar')).toEqual(['رح أجي الحد الساعة وحدة']);
    expect(optionalYomVariants('بكرا الجمعة.', 'ar')).toEqual(['بكرا يوم الجمعة.']);
  });

  it('knows the spoken and written forms of every day', () => {
    for (const d of ['الحد', 'الأحد', 'الاثنين', 'التلات', 'الثلاثاء', 'الأربع', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت', 'الثلاثا', 'التلاتا', 'الأربعا']) {
      expect(optionalYomVariants(d, 'ar')).toEqual([`يوم ${d}`]);
    }
  });

  it('knows the spellings the course teaches since 1.9.59 (audit CB-01): الثلاثا, الأربعا', () => {
    expect(optionalYomVariants('الأربعا', 'ar')).toEqual(['يوم الأربعا']);
    expect(optionalYomVariants('يوم الثلاثا', 'ar')).toEqual(['الثلاثا']);
    expect(optionalYomVariants('رح أشوفك الأربعا الصبح.', 'ar')).toEqual(['رح أشوفك يوم الأربعا الصبح.']);
    expect(optionalYomVariants('אִתַּלַאתַא', 'translit')).toEqual(['יוֹם אִתַּלַאתַא']);
  });

  it('does not take the numbers (التلاتة, الأربعة) for weekdays', () => {
    expect(optionalYomVariants('الأربعة', 'ar')).toEqual([]);
    expect(optionalYomVariants('التلاتة', 'ar')).toEqual([]);
    expect(optionalYomVariants('אִלְאַרְבַּעַה', 'translit')).toEqual([]);
  });

  it('varies each weekday on its own', () => {
    expect(optionalYomVariants('يوم الحد أو الخميس', 'ar').sort()).toEqual(
      ['الحد أو الخميس', 'الحد أو يوم الخميس', 'يوم الحد أو يوم الخميس'].sort(),
    );
  });

  it('leaves other uses of يوم alone and gives nothing without a weekday', () => {
    expect(optionalYomVariants('رح أجي بعد يومين', 'ar')).toEqual([]);
    expect(optionalYomVariants('بشتغل كلّ يوم', 'ar')).toEqual([]);
    expect(optionalYomVariants('اليوم الصبح', 'ar')).toEqual([]);
  });

  it('works in transliteration', () => {
    expect(optionalYomVariants('אִלְאַרְבַּע', 'translit')).toEqual(['יוֹם אִלְאַרְבַּע']);
    expect(optionalYomVariants('יוֹם אִסַּבְּת', 'translit')).toEqual(['אִסַּבְּת']);
    expect(optionalYomVariants("אִלְח'ַמִיס", 'translit')).toEqual(["יוֹם אִלְח'ַמִיס"]);
  });
});

describe('withOptionalYom', () => {
  it('keeps the authored candidates first', () => {
    expect(withOptionalYom(['الأربع', 'شكرا'], 'ar')).toEqual(['الأربع', 'شكرا', 'يوم الأربع']);
  });
});
