import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Gender, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { checkAnswer, translitAnswerable, type AnswerContext } from './index';

/**
 * C1 / C16: every authored `type_ar` / `listen_type` exercise that claims to be answerable in Hebrew letters must be
 * graded `correct` when the learner types its transliteration; the others must say so (the mobile UI then hides the
 * transliteration toggle instead of offering a mode that always grades wrong).
 */

const bundle = course as unknown as CourseBundle;
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);

type Typing = Extract<Exercise, { kind: 'type_ar' | 'listen_type' }>;
const typings: { where: string; exercise: Typing }[] = lessons.flatMap((lesson) =>
  lesson.exercises.flatMap((exercise, i) =>
    exercise.kind === 'type_ar' || exercise.kind === 'listen_type' ? [{ where: `${lesson.id} #${i + 1}`, exercise }] : [],
  ),
);

const ctx = (g: Gender): AnswerContext => ({ addressGender: g, lexicon: bundle.lexicon });
const GENDERS: Gender[] = ['m', 'f'];

/** The transliteration the checker wants: what it shows as the correct answer in transliteration mode. */
function wantedTranslit(exercise: Typing, g: Gender): string {
  const r = checkAnswer(exercise, { kind: 'typed', text: '\u0000', mode: 'translit' }, ctx(g));
  expect(r.verdict).toBe('wrong');
  return typeof r.correctAnswer === 'string' ? r.correctAnswer : r.correctAnswer.heTranslit;
}

describe('typing in transliteration mode on the real course', () => {
  it('finds typing exercises', () => {
    expect(typings.length).toBeGreaterThan(30);
  });

  for (const g of GENDERS) {
    it(`accepts the transliteration of every answerable exercise (${g})`, () => {
      const bad: string[] = [];
      for (const { where, exercise } of typings) {
        if (!translitAnswerable(exercise, ctx(g))) continue;
        const text = wantedTranslit(exercise, g);
        if (text.trim() === '') bad.push(`${where}: empty translit`);
        for (const typed of [text, text.replace(/[ְ-ׇ]/g, '')]) {
          const r = checkAnswer(exercise, { kind: 'typed', text: typed, mode: 'translit' }, ctx(g));
          if (r.verdict !== 'correct') bad.push(`${where}: "${typed}" -> ${r.verdict}`);
        }
        // Arabic mode is untouched.
        const ar = checkAnswer(exercise, { kind: 'typed', text: (exercise.kind === 'type_ar' ? exercise.answersByGender?.[g] ?? exercise.answers : exercise.answers)[0]!, mode: 'ar' }, ctx(g));
        if (ar.verdict !== 'correct') bad.push(`${where}: arabic answer -> ${ar.verdict}`);
      }
      expect(bad).toEqual([]);
    });
  }

  it('says so for the exercises with no transliteration to check against, and grades them wrong in translit mode', () => {
    for (const { where, exercise } of typings) {
      for (const g of GENDERS) {
        if (translitAnswerable(exercise, ctx(g))) continue;
        const r = checkAnswer(exercise, { kind: 'typed', text: 'בדיקה', mode: 'translit' }, ctx(g));
        expect(r.verdict, where).toBe('wrong');
      }
    }
  });

  it('lists the exercises that are still not answerable in Hebrew letters (content to fix)', () => {
    const none = typings.filter(({ exercise }) => !GENDERS.every((g) => translitAnswerable(exercise, ctx(g)))).map((t) => t.where);
    // Content gap, not a code one: add `answersTranslit` to these exercises, then delete the entry.
    expect(none).toEqual(KNOWN_NOT_ANSWERABLE);
  });
});

const KNOWN_NOT_ANSWERABLE: string[] = [
  'u09.l4 #18',
  'u22.l2 #13',
  'u22.l4 #15',
  'u22.l5 #7',
  'u23.l2 #14',
  'u23.l3 #14',
  'u23.l4 #15',
  'u24.l2 #13',
  'u24.l3 #13',
  'u24.l4 #13',
];
