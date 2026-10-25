import { describe, expect, it } from 'vitest';
import type { ArText, Exercise, LexiconItem } from '@app/content-schema';
import { checkAnswer, type Answer, type AnswerContext } from './index';

// Audit ENG-01 / ENG-03: the other addressee gender's form is graded wrong, typed or spoken, not "almost" or correct.

const lexicon: Record<string, LexiconItem> = {};
const ctxM: AnswerContext = { addressGender: 'm', lexicon };
const ctxF: AnswerContext = { addressGender: 'f', lexicon };
const stt = (transcript: string): Answer => ({ kind: 'stt', transcript });
const typedAr = (text: string): Answer => ({ kind: 'typed', mode: 'ar', text });

const taal: ArText = {
  ar: 'تعال لهون',
  heTranslit: 'תַעַאל לְהוֹן',
  byGender: { m: { ar: 'تعال لهون', heTranslit: 'תַעַאל לְהוֹן' }, f: { ar: 'تعالي لهون', heTranslit: 'תַעַאלִי לְהוֹן' } },
};
const work: ArText = {
  ar: 'وين بتشتغل؟',
  heTranslit: 'וֵין בְּתִשְׁתְע\'ל',
  byGender: { m: { ar: 'وين بتشتغل؟', heTranslit: 'וֵין בְּתִשְׁתְע\'ל' }, f: { ar: 'وين بتشتغلي؟', heTranslit: 'וֵין בְּתִשְׁתְע\'לִי' } },
};

describe('spoken: the other gender form is wrong', () => {
  it('speak', () => {
    const ex: Exercise = { kind: 'speak', target: taal };
    expect(checkAnswer(ex, stt('تعال لهون'), ctxM).verdict).toBe('correct');
    expect(checkAnswer(ex, stt('تعالي لهون'), ctxF).verdict).toBe('correct');
    expect(checkAnswer(ex, stt('تعال لهون'), ctxF).verdict).toBe('wrong');
    expect(checkAnswer(ex, stt('تعالي لهون'), ctxM).verdict).toBe('wrong');
  });

  it('say_he_to_ar', () => {
    const ex: Exercise = { kind: 'say_he_to_ar', promptHe: '{איפה אתה עובד|איפה את עובדת}?', target: work };
    expect(checkAnswer(ex, stt('وين بتشتغلي'), ctxF).verdict).toBe('correct');
    expect(checkAnswer(ex, stt('وين بتشتغل'), ctxF).verdict).toBe('wrong');
    expect(checkAnswer(ex, stt('وين بتشتغلي'), ctxM).verdict).toBe('wrong');
  });

  it('a form the exercise also accepts stays correct', () => {
    const ex: Exercise = { kind: 'say_he_to_ar', promptHe: 'בוא לכאן', target: taal, alsoAccept: [{ ar: 'تعال لهون', heTranslit: 'תַעַאל לְהוֹן' }] };
    expect(checkAnswer(ex, stt('تعال لهون'), ctxF).verdict).toBe('correct');
  });
});

describe('typed: the other gender answer is wrong, not almost', () => {
  it('type_ar with answersByGender', () => {
    const ex: Exercise = {
      kind: 'type_ar',
      promptHe: '{אתה עובד בבית החולים|את עובדת בבית החולים}',
      answers: ['انت بتشتغل في المستشفى'],
      answersByGender: { m: ['انت بتشتغل في المستشفى'], f: ['انتي بتشتغلي في المستشفى'] },
    };
    expect(checkAnswer(ex, typedAr('انتي بتشتغلي في المستشفى'), ctxF).verdict).toBe('correct');
    expect(checkAnswer(ex, typedAr('انت بتشتغل في المستشفى'), ctxF).verdict).toBe('wrong');
    expect(checkAnswer(ex, typedAr('انتي بتشتغلي في المستشفى'), ctxM).verdict).toBe('wrong');
    // a real typo of the learner's own form is still almost
    expect(checkAnswer(ex, typedAr('انتي بتشتغلي في المستشفا'), ctxF).verdict).not.toBe('correct');
    expect(checkAnswer(ex, typedAr('انتي بتشتغلي في المصتشفى'), ctxF).verdict).toBe('almost');
  });
});

describe('typed: a slip in a short word that makes a course word is wrong (known words)', () => {
  const ex: Exercise = { kind: 'type_ar', promptHe: 'תודה רבה', answers: ['شكرا كتير'] };
  it('شكار for شكرا is almost; كبير for كتير is wrong when the course teaches كبير', () => {
    const ctx: AnswerContext = { addressGender: 'm', lexicon, knownWords: new Set(['شكرا', 'كتير', 'كبير']) };
    expect(checkAnswer(ex, typedAr('شكار كتير'), ctx).verdict).toBe('almost');
    expect(checkAnswer(ex, typedAr('شكرا كبير'), ctx).verdict).toBe('wrong');
  });
});
