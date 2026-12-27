import { describe, expect, it } from 'vitest';

import { matchTyped } from './match';
import { wordDiff } from './word-diff';

describe('wordDiff: a word split in two or two words run together (learner report 2026-12-20)', () => {
  it('reads two typed words with the letters of one answer word as a split, not a change and an extra word', () => {
    expect(wordDiff('اربع مية', 'أربعمية', 'ar')).toEqual([{ type: 'split', typed: 'اربع مية', expected: 'أربعمية' }]);
    expect(wordDiff('عندي اربع مية شيكل', 'عندي أربعمية شيكل.', 'ar')!.map((w) => w.type)).toEqual(['same', 'split', 'same']);
  });

  it('reads one typed word with the letters of two answer words as joined, a ة inside it too', () => {
    expect(wordDiff('مابحب القهوة', 'ما بحب القهوة', 'ar')).toEqual([
      { type: 'joined', typed: 'مابحب', expected: 'ما بحب' },
      { type: 'same', typed: 'القهوة', expected: 'القهوة' },
    ]);
    expect(wordDiff('بدي قهوةسادة', 'بدي قهوة سادة', 'ar')!.map((w) => w.type)).toEqual(['same', 'joined']);
  });

  it('works on a transliteration too', () => {
    expect(wordDiff('אַרְבַּע מִיֶּה', 'אַרְבַּעְמִיֶּה', 'translit')).toEqual([{ type: 'split', typed: 'אַרְבַּע מִיֶּה', expected: 'אַרְבַּעְמִיֶּה' }]);
  });

  it('the reported answer is almost, so the sheet shows its word diff', () => {
    const r = matchTyped('اربع مية', ['أربعمية'], 'ar');
    expect(r.verdict).toBe('almost');
    expect(wordDiff('اربع مية', r.matched!, 'ar')!.map((w) => w.type)).toEqual(['split']);
  });
});

describe('wordDiff: the letters of a changed word (learner report 2026-12-20, "mark only the wrong letters")', () => {
  it('marks the one wrong letter on each side', () => {
    const d = wordDiff('ما بوخعني', 'ما بوجعني', 'ar')!;
    expect(d[1]).toEqual({
      type: 'changed',
      typed: 'بوخعني',
      expected: 'بوجعني',
      letters: {
        typed: [
          { text: 'بو', changed: false },
          { text: 'خ', changed: true },
          { text: 'عني', changed: false },
        ],
        expected: [
          { text: 'بو', changed: false },
          { text: 'ج', changed: true },
          { text: 'عني', changed: false },
        ],
      },
    });
  });

  it('keeps the course tashkeel and the learner spelling, and never marks what the normalization ignores', () => {
    const d = wordDiff('مبسوت', 'مَبسوط', 'ar')!;
    expect(d[0]).toMatchObject({
      type: 'changed',
      letters: {
        typed: [
          { text: 'مبسو', changed: false },
          { text: 'ت', changed: true },
        ],
        expected: [
          { text: 'مَبسو', changed: false },
          { text: 'ط', changed: true },
        ],
      },
    });
    expect(wordDiff('اكلت', 'أكلتي', 'ar')![0]).toMatchObject({
      letters: { typed: [{ text: 'اكلت', changed: false }], expected: [{ text: 'أكلت', changed: false }, { text: 'ي', changed: true }] },
    });
  });

  it('a left-out letter is marked on the answer side only', () => {
    expect(wordDiff('بوعني', 'بوجعني', 'ar')![0]).toMatchObject({
      letters: {
        typed: [{ text: 'بوعني', changed: false }],
        expected: [
          { text: 'بو', changed: false },
          { text: 'ج', changed: true },
          { text: 'عني', changed: false },
        ],
      },
    });
  });

  it('marks a transliteration word letter by letter, niqqud aside', () => {
    expect(wordDiff('מַבְּסוּת', 'מַבְּסוּט', 'translit')![0]).toMatchObject({
      letters: { typed: [{ text: 'מַבְּסוּ', changed: false }, { text: 'ת', changed: true }], expected: [{ text: 'מַבְּסוּ', changed: false }, { text: 'ט', changed: true }] },
    });
  });

  it('marks the whole word when the learner wrote another word: too many letters, or half the word', () => {
    const whole = (typed: string, expected: string) => wordDiff(typed, expected, 'ar')![0]!;
    expect(whole('شاي', 'قهوة')).toEqual({ type: 'changed', typed: 'شاي', expected: 'قهوة' });
    expect(whole('مش', 'ما')).toEqual({ type: 'changed', typed: 'مش', expected: 'ما' });
    expect(whole('بنت', 'بيت')).toHaveProperty('letters');
    expect(whole('كبيرة', 'كتير')).not.toHaveProperty('letters');
  });
});

describe('wordDiff: a word out of place (learner report 2026-12-27, u35.l8)', () => {
  it('keeps the right words and marks the moved one, instead of replacing every word by the next', () => {
    expect(wordDiff('العلبة دوّرت عليها بكلّ البيت', 'دوّرت على العلبة بكلّ البيت.', 'ar')).toEqual([
      { type: 'extra', typed: 'العلبة', moved: true },
      { type: 'same', typed: 'دوّرت', expected: 'دوّرت' },
      expect.objectContaining({ type: 'changed', typed: 'عليها', expected: 'على' }),
      { type: 'missing', expected: 'العلبة', moved: true },
      { type: 'same', typed: 'بكلّ', expected: 'بكلّ' },
      { type: 'same', typed: 'البيت', expected: 'البيت.' },
    ]);
  });

  it('two words swapped are one word out of place', () => {
    const d = wordDiff('قهوة بدي', 'بدي قهوة', 'ar')!;
    expect(d.filter((w) => w.type === 'same')).toHaveLength(1);
    expect(d.filter((w) => 'moved' in w)).toHaveLength(2);
  });

  it('never takes more edits to keep a right word, and an extra or a missing word alone is not moved', () => {
    expect(wordDiff('بدي شاي', 'بدي قهوة', 'ar')!.map((w) => w.type)).toEqual(['same', 'changed']);
    expect(wordDiff('بدي قهوة قهوة', 'بدي قهوة', 'ar')!.some((w) => 'moved' in w)).toBe(false);
  });
});
