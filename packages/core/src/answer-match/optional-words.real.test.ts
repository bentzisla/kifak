import { describe, expect, it } from 'vitest';
import type { CourseBundle, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';

import { optionalYomVariants } from './optional-words';

/**
 * Audit CB-01: the optional يوم before a weekday broke when the lexicon respelled الثلاثا / الأربعا. Every weekday form
 * the compiled course teaches or accepts (text, acceptedVariants, hearAlso; Arabic and transliteration) must take يوم.
 */
const lexicon = (course as unknown as CourseBundle).lexicon;
const WEEKDAY_HE = /^יום (ראשון|שני|שלישי|רביעי|חמישי|שישי)$|^(יום )?שבת$/;
const weekdays = Object.values(lexicon).filter((i: LexiconItem) => i.kind === 'word' && i.he.some((h) => WEEKDAY_HE.test(h)));

describe('optional يوم on the real course', () => {
  it('finds the seven weekday items', () => {
    expect(weekdays.length).toBeGreaterThanOrEqual(7);
  });

  it('adds يوم to every Arabic and transliterated form of every weekday item', () => {
    const missing: string[] = [];
    for (const item of weekdays) {
      const ar = [item.text.ar, ...(item.acceptedVariants ?? []), ...(item.hearAlso ?? []).map((h) => h.ar)];
      const he = [item.text.heTranslit, ...(item.hearAlso ?? []).map((h) => h.heTranslit)];
      for (const a of ar) if (optionalYomVariants(a, 'ar').length !== 1) missing.push(`${item.id} ar ${a}`);
      for (const h of he) if (optionalYomVariants(h, 'translit').length !== 1) missing.push(`${item.id} translit ${h}`);
    }
    expect(missing).toEqual([]);
  });
});
