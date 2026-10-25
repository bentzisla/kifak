import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { ttsClipFor } from '../tts/ttsKey';
import { checkAnswer, sayHeToArAsTypeAr, type AnswerContext } from './index';

/*
 * AUD-01: the feedback sheet's "correct answer" of a typing exercise is an ArText (with its heTranslit), so the clip the
 * exercise already has plays; choice and tile answers stay unresolved so the clip is keyed with the learner's gender form.
 */

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const kifak = { ar: 'كيفك؟', heTranslit: 'כִּיפַכּ', byGender: { m: { ar: 'كيفَك؟', heTranslit: 'כִּיפַכּ' }, f: { ar: 'كيفِك؟', heTranslit: 'כִּיפִכּ' } } };
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [item({ id: 'c.kifak', kind: 'chunk', text: kifak }), item({ id: 'w.shukran', text: { ar: 'شكرا', heTranslit: 'שֻׁכְּרַן' } })].map((i) => [i.id, i]),
);
const ctx = (g: 'm' | 'f'): AnswerContext => ({ addressGender: g, lexicon });
const dontKnow = { kind: 'dont_know' } as const;
const wrongTyped = { kind: 'typed', mode: 'ar', text: 'بيت' } as const;

describe('AUD-01: typing answers carry their text', () => {
  it('listen_type: the played text', () => {
    const audio = { ar: 'أنا طالب', heTranslit: 'אַנַא טַאלֶבּ' };
    const ex: Exercise = { kind: 'listen_type', audio, answers: ['انا طالب'] };
    expect(checkAnswer(ex, dontKnow, ctx('m')).correctAnswer).toEqual(audio);
    expect(checkAnswer(ex, wrongTyped, ctx('m')).correctAnswer).toEqual(audio);
    const byId: Exercise = { kind: 'listen_type', audio: 'w.shukran', answers: ['شكرا'] };
    expect(checkAnswer(byId, wrongTyped, ctx('m')).correctAnswer).toEqual(lexicon['w.shukran']!.text);
  });

  it('type_ar: the lexicon item whose form is the answer, unresolved', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'מה שלומך', answers: ['كيفك؟'], answersByGender: { m: ['كيفَك؟'], f: ['كيفِك؟'] } };
    for (const g of ['m', 'f'] as const) expect(checkAnswer(ex, wrongTyped, ctx(g)).correctAnswer).toEqual(kifak);
  });

  it('type_ar: a sentence with no source stays a string (the app hides its speaker)', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['بدي اروح عالبيت'], answersTranslit: ['בִּדִּי אְרוּח'] };
    expect(checkAnswer(ex, wrongTyped, ctx('m')).correctAnswer).toBe('بدي اروح عالبيت');
  });

  it('say_he_to_ar played as typing: its target', () => {
    const target = { ar: 'شكرا كتير', heTranslit: 'שֻׁכְּרַן כְּתִיר' };
    const typed = sayHeToArAsTypeAr({ kind: 'say_he_to_ar', promptHe: 'תודה רבה', target });
    expect(checkAnswer(typed, dontKnow, ctx('m')).correctAnswer).toEqual(target);
  });

  it('translit mode keeps the transliteration answer', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['شكرا'] };
    expect(checkAnswer(ex, { kind: 'typed', mode: 'translit', text: 'בית' }, ctx('m')).correctAnswer).toBe('שֻׁכְּרַן');
  });

  it('a female learner gets the female clip key for a gendered choice answer', () => {
    const ex: Exercise = { kind: 'what_would_you_say', situationHe: 'x', options: [kifak, { ar: 'شكرا', heTranslit: 'שֻׁכְּרַן' }], answer: 0 };
    const answer = checkAnswer(ex, dontKnow, ctx('f')).correctAnswer as typeof kifak;
    expect(ttsClipFor(answer, 'f').voice).toBe(ttsClipFor(kifak, 'f').voice);
    expect(ttsClipFor(answer, 'f').key).toBe(ttsClipFor(kifak, 'f').key);
  });
});

describe('AUD-01 on the real course', () => {
  const bundle = course as unknown as CourseBundle;
  it('every listen_type answer is an ArText with a transliteration', () => {
    const exercises = bundle.units.flatMap((u) => u.lessonsData.flatMap((l) => l.exercises)).filter((e) => e.kind === 'listen_type');
    expect(exercises.length).toBeGreaterThan(20);
    for (const ex of exercises) {
      for (const g of ['m', 'f'] as const) {
        const r = checkAnswer(ex, dontKnow, { addressGender: g, lexicon: bundle.lexicon });
        expect(typeof r.correctAnswer).toBe('object');
        expect((r.correctAnswer as { heTranslit: string }).heTranslit.length).toBeGreaterThan(0);
      }
    }
  });
});
