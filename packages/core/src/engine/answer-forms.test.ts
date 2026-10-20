import { describe, expect, it } from 'vitest';
import type { ArText, Exercise, LexiconItem } from '@app/content-schema';
import { checkAnswer, sayHeToArAsTypeAr, type AnswerContext } from './index';

// Learner report u24.l5 (2026-10-20): a translation without the subject pronoun a marked verb makes redundant is right.

const ar = (text: string, heTranslit: string): ArText => ({ ar: text, heTranslit });
const ana: LexiconItem = { id: 'w.ana', kind: 'word', text: ar('أنا', 'אַנַא'), he: ['אני'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' };
const ctx: AnswerContext = { addressGender: 'm', lexicon: { [ana.id]: ana } };
const tired: ArText = {
  ...ar('أنا صرت تعبان بعد الشغل.', "אַנַא צִרְת תַּעְבַּאן בַּעְד אִשֻּׁע'וֹל."),
  byGender: {
    m: ar('أنا صرت تعبان بعد الشغل.', "אַנַא צִרְת תַּעְבַּאן בַּעְד אִשֻּׁע'וֹל."),
    f: ar('أنا صرت تعبانة بعد الشغل.', "אַנַא צִרְת תַּעְבַּאנֶה בַּעְד אִשֻּׁע'וֹל."),
  },
};
const say: Extract<Exercise, { kind: 'say_he_to_ar' }> = { kind: 'say_he_to_ar', promptHe: 'נהייתי עייף אחרי העבודה', target: tired };
const typed = (text: string, mode: 'ar' | 'translit' = 'ar') => ({ kind: 'typed' as const, text, mode });

describe('optional subject pronoun', () => {
  it('a typed translation is right without أنا before a first-person verb', () => {
    const ex = sayHeToArAsTypeAr(say);
    expect(checkAnswer(ex, typed('صرت تعبان بعد الشغل'), ctx).verdict).toBe('correct');
    expect(checkAnswer(ex, typed('أنا صرت تعبان بعد الشغل'), ctx).verdict).toBe('correct');
    expect(checkAnswer(ex, typed('صارت تعبان بعد الشغل'), ctx).verdict).toBe('wrong');
  });

  it('also in transliteration', () => {
    const ex = sayHeToArAsTypeAr(say);
    expect(checkAnswer(ex, typed("צרת תעבאן בעד אשע'ול", 'translit'), ctx).verdict).toBe('correct');
  });

  it('a spoken say_he_to_ar is right without the pronoun', () => {
    expect(checkAnswer(say, { kind: 'stt', transcript: 'صرت تعبان بعد الشغل' }, ctx).verdict).toBe('correct');
  });

  it('a nominal sentence keeps its pronoun', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'אני עייף', answers: ['أنا تعبان'] };
    expect(checkAnswer(ex, typed('تعبان'), ctx).verdict).toBe('wrong');
  });

  it('dictation still needs every word', () => {
    const ex: Exercise = { kind: 'listen_type', audio: ar('أنا صرت تعبان', 'אַנַא צִרְת תַּעְבַּאן'), answers: ['أنا صرت تعبان'] };
    expect(checkAnswer(ex, typed('صرت تعبان'), ctx).verdict).not.toBe('correct');
  });
});

describe('an answer written as "A / B" alternatives', () => {
  const hurt: ArText = ar('ما بوجعني / ما بتوجعني', "מַא בּוֹגַ'עְנִי / מַא בְּתוּגַ'עְנִי");
  const say: Exercise = { kind: 'say_he_to_ar', promptHe: 'לא כואב לי', target: hurt };

  it('accepts either alternative, spoken or typed', () => {
    expect(checkAnswer(say, { kind: 'stt', transcript: 'ما بوجعني' }, ctx).verdict).toBe('correct');
    expect(checkAnswer(say, { kind: 'stt', transcript: 'ما بتوجعني' }, ctx).verdict).toBe('correct');
    const typedEx = sayHeToArAsTypeAr(say as Extract<Exercise, { kind: 'say_he_to_ar' }>);
    expect(checkAnswer(typedEx, typed('ما بوجعني'), ctx).verdict).toBe('correct');
    expect(checkAnswer(typedEx, typed("מא בוג'עני", 'translit'), ctx).verdict).toBe('correct');
  });

  it('does not accept a different phrase', () => {
    expect(checkAnswer(say, { kind: 'stt', transcript: 'راسي بوجعني' }, ctx).verdict).toBe('wrong');
  });
});
