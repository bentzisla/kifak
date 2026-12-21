import { describe, expect, it } from 'vitest';

import { addressNumberSwap } from './address-number';
import { matchTyped } from './match';
import { wordDiff } from './word-diff';

describe('singular and plural "you" (Ben, 2026-11-02)', () => {
  it('reads the other number of the same second-person form', () => {
    expect(addressNumberSwap('وانت', 'وانتو', 'ar')).toBe('sg');
    expect(addressNumberSwap('انتو', 'انت', 'ar')).toBe('pl');
    expect(addressNumberSwap('فيك', 'فيكم', 'ar')).toBe('sg');
    expect(addressNumberSwap('رحتو', 'رحت', 'ar')).toBe('pl');
    expect(addressNumberSwap('بتروحي', 'بتروحو', 'ar')).toBe('sg');
    expect(addressNumberSwap('תרוחו', 'תרוח', 'translit')).toBe('pl');
    expect(addressNumberSwap('ואנת', 'ואנתו', 'translit')).toBe('sg');
  });

  it('never reads another gender, another person or a noun', () => {
    expect(addressNumberSwap('انت', 'انتي', 'ar')).toBeUndefined();
    expect(addressNumberSwap('بتشتغل', 'بتشتغلي', 'ar')).toBeUndefined();
    expect(addressNumberSwap('بدي', 'بدك', 'ar')).toBeUndefined();
    expect(addressNumberSwap('بنت', 'بنتو', 'ar')).toBeUndefined();
    expect(addressNumberSwap('بيت', 'بيتو', 'ar')).toBeUndefined();
  });

  it('the reported answer is almost, with its number', () => {
    const r = matchTyped('لا مبروك للعرس للعيد كل عام وانت بخير', ['لأ، مبروك للعرس. للعيد كلّ عام وإنتو بخير!'], 'ar');
    expect(r.verdict).toBe('almost');
    expect(r.addressNumber).toBe('sg');
    expect(matchTyped('كل عام وانتو بخير', ['كل عام وانت بخير'], 'ar').verdict).toBe('almost');
    expect(matchTyped('وين رحتو امبارح', ['وين رحت امبارح'], 'ar').addressNumber).toBe('pl');
  });

  it('a typo elsewhere still counts against the allowance, and a plain typo carries no number', () => {
    expect(matchTyped('كل عام وانت بخير', ['كل عام وانتو بخير'], 'ar').verdict).toBe('almost');
    expect(matchTyped('كيف حالك اليون', ['كيف حالك اليوم'], 'ar').addressNumber).toBeUndefined();
    // the other gender stays wrong
    expect(matchTyped('انت بتشتغل في المستشفى', ['انتي بتشتغلي في المستشفى'], 'ar').verdict).toBe('wrong');
  });
});

describe('wordDiff', () => {
  it('marks the one word that differs, with the learner and the course spelling', () => {
    const d = wordDiff('لا مبروك للعرس للعيد كل عام وانت بخير', 'لأ، مبروك للعرس. للعيد كلّ عام وإنتو بخير!', 'ar')!;
    expect(d.filter((w) => w.type !== 'same')).toEqual([
      {
        type: 'changed',
        typed: 'وانت',
        expected: 'وإنتو',
        addressNumber: 'sg',
        letters: { typed: [{ text: 'وانت', changed: false }], expected: [{ text: 'وإنت', changed: false }, { text: 'و', changed: true }] },
      },
    ]);
    expect(d[0]).toEqual({ type: 'same', typed: 'لا', expected: 'لأ،' });
  });

  it('lists missing and extra words in the answer order', () => {
    expect(wordDiff('بدي قهوة سكر', 'بدي قهوة بدون سكر', 'ar')!.map((w) => w.type)).toEqual(['same', 'same', 'missing', 'same']);
    expect(wordDiff('بدي قهوة بدون سكر كتير', 'بدي قهوة بدون سكر', 'ar')!.map((w) => w.type)).toEqual(['same', 'same', 'same', 'same', 'extra']);
    expect(wordDiff('', 'بدي', 'ar')).toBeUndefined();
  });
});
