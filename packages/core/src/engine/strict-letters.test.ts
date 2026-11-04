import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { checkAnswer, type AnswerContext } from './index';

const bundle = course as unknown as CourseBundle;
const loose: AnswerContext = { addressGender: 'm', lexicon: bundle.lexicon };
const strict: AnswerContext = { ...loose, strictLetters: true };

// ADR 0025 §6: in a reading drill the letter is the point, so a one-letter slip is wrong, not "almost".
describe('strictLetters', () => {
  const ex: Exercise = { kind: 'type_translit', prompt: { ar: 'الحمد لله', heTranslit: 'אִלְחַמְדִלְלַה' }, answers: ['אלחמדללה'] };

  it('turns an almost typed answer into wrong and keeps the diff', () => {
    expect(checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'אלחמדלה' }, loose).verdict).toBe('almost');
    const r = checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'אלחמדלה' }, strict);
    expect(r.verdict).toBe('wrong');
    expect(r.diff).toBeDefined();
  });

  it('leaves correct and wrong answers alone', () => {
    expect(checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'אלחמדללה' }, strict).verdict).toBe('correct');
    expect(checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'שלום' }, strict).verdict).toBe('wrong');
  });

  it('leaves choices alone', () => {
    const choice: Exercise = { kind: 'read_select', prompt: { ar: 'لا', heTranslit: 'לַא' }, options: ['כן', 'לא'], answer: 1 };
    expect(checkAnswer(choice, { kind: 'choice', index: 1 }, strict).verdict).toBe('correct');
  });
});
