import { describe, expect, it } from 'vitest';
import type { CourseBundle } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { advance, correctAnswerFor, createSession, current, finishSession, isFinished, isGraded, submit, type AnswerContext } from '../engine';
import { buildChapterLesson, chapterPassed } from './chapter';

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const chapters = bundle.units.flatMap((u) => (u.deepChapters ?? []).map((ch) => ({ unit: u, ch })));

describe('the course deep chapters (ADR 0026)', () => {
  it('exist (U03)', () => {
    expect(chapters.map((c) => c.ch.id)).toEqual(expect.arrayContaining(['u03.d1', 'u03.d5']));
  });

  for (const { unit, ch } of chapters) {
    it(`${ch.id}: plays to the end with right answers, passes, and introduces its lesson's items`, () => {
      const covered = unit.lessonsData.find((l) => l.id === ch.covers)!;
      for (const g of ['m', 'f'] as const) {
        const built = buildChapterLesson(ch, covered);
        const ctx: AnswerContext = { addressGender: g, lexicon };
        let s = createSession(built.lesson, { skipSpeaking: false, skipListening: false });
        let guard = 0;
        while (!isFinished(s) && guard++ < 500) {
          const cur = current(s)!;
          s = isGraded(cur.exercise) ? advance(submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state) : advance(s);
        }
        expect(isFinished(s)).toBe(true);
        expect(chapterPassed(s, built.checkStart)).toBe(true);
        expect(finishSession(s, built.lesson).newItemsLearned.sort()).toEqual([...covered.newItems].sort());
      }
    });
  }
});
