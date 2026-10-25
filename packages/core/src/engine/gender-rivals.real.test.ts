import { describe, expect, it } from 'vitest';
import type { ArText, CourseBundle, Exercise, Gender, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { checkAnswer, checkpointLesson, resolveGender, type AnswerContext } from './index';

/**
 * Guard for audit ENG-01 / ENG-03 / CB-01: every text an exercise accepts (target, alsoAccept, every speak_respond
 * expected answer, every type_ar / listen_type answer of the learner's gender) still grades correct for both
 * genders, spoken and typed, now that the other gender's forms count against an answer.
 */
const bundle = course as unknown as CourseBundle;
const lessons: Lesson[] = bundle.units.flatMap((u) => [...u.lessonsData, ...(checkpointLesson(u) ? [checkpointLesson(u)!] : [])]);
const ctx = (g: Gender): AnswerContext => ({ addressGender: g, lexicon: bundle.lexicon });
const GENDERS: Gender[] = ['m', 'f'];

function spokenTexts(e: Exercise): ArText[] {
  switch (e.kind) {
    case 'speak':
      return [e.target];
    case 'say_he_to_ar':
      return [e.target, ...(e.alsoAccept ?? [])];
    case 'speak_respond':
      return e.expected;
    default:
      return [];
  }
}

describe('accepted answers on the real course, both genders', () => {
  for (const g of GENDERS) {
    it(`grades every accepted spoken text correct (${g})`, () => {
      const bad: string[] = [];
      let n = 0;
      for (const lesson of lessons) {
        lesson.exercises.forEach((e, i) => {
          for (const t of spokenTexts(e)) {
            const said = resolveGender(t, g).ar;
            n++;
            if (checkAnswer(e, { kind: 'stt', transcript: said }, ctx(g)).verdict !== 'correct') bad.push(`${lesson.id} #${i + 1} ${e.kind}: ${said}`);
          }
        });
      }
      expect(n).toBeGreaterThan(500);
      expect(bad).toEqual([]);
    });

    it(`grades every accepted typed answer correct (${g})`, () => {
      const bad: string[] = [];
      for (const lesson of lessons) {
        lesson.exercises.forEach((e, i) => {
          if (e.kind !== 'type_ar' && e.kind !== 'listen_type') return;
          const answers = e.kind === 'type_ar' ? (e.answersByGender?.[g] ?? e.answers) : e.answers;
          for (const a of answers) {
            if (checkAnswer(e, { kind: 'typed', mode: 'ar', text: a }, ctx(g)).verdict !== 'correct') bad.push(`${lesson.id} #${i + 1} ${e.kind}: ${a}`);
          }
        });
      }
      expect(bad).toEqual([]);
    });
  }
});
