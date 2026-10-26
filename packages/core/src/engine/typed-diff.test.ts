import { describe, expect, it } from 'vitest';
import type { Exercise } from '@app/content-schema';

import { checkAnswer, type AnswerContext } from './index';

const ctx: AnswerContext = { addressGender: 'm', lexicon: {} };
const typeAr: Exercise = { kind: 'type_ar', promptHe: 'אני רוצה קפה', answers: ['بدي قهوة'] };
const typedAr = (text: string) => ({ kind: 'typed' as const, mode: 'ar' as const, text });

// A wrong typed answer says where it went wrong (Ben, 2026-10-26), without changing its grade.
describe('typedDiff on a wrong typed answer', () => {
  it('marks the word that differs from the nearest answer', () => {
    const r = checkAnswer(typeAr, typedAr('بدك قهوة'), ctx);
    expect(r.verdict).toBe('wrong');
    expect(r.typedDiff?.some((s) => s.type !== 'same')).toBe(true);
    expect(r.diff).toBeUndefined();
  });
  it('gives no diff when nothing is close', () => {
    const r = checkAnswer(typeAr, typedAr('مرحبا كيفك يا صاحبي'), ctx);
    expect(r.verdict).toBe('wrong');
    expect(r.typedDiff).toBeUndefined();
  });
  it('a right answer has none', () => {
    expect(checkAnswer(typeAr, typedAr('بدي قهوة'), ctx).typedDiff).toBeUndefined();
  });
});
