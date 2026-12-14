import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Lesson } from '@app/content-schema';
import { lessonOrder } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import {
  advance,
  correctAnswerFor,
  createSession,
  current,
  introducedByLesson,
  isGraded,
  submit,
  testedItemsOfEveryAnswer,
  type AnswerContext,
  type SessionState,
} from '../engine';
import { REVIEW_EXCLUDED_KINDS } from './review';

/*
 * Ben, 2026-12-14: "I still get the same words again and again in the review at the start of a new lesson". He played the
 * catch-up lessons (ADR 0023) of units 7 to 19 after reaching u35, so their warm-ups reviewed items of later units. The
 * session graded a warm-up exercise with the lesson's own "introduced before" predicate (`introducedByLesson` of u08.l10),
 * which rejects every item introduced after u08.l10: the items the warm-up was picked for were never graded and stayed
 * due, so the same exercises opened every catch-up lesson, and only their early words (فاهم in فاهم عليّ؟, قبل in
 * قبل الأكل) were graded. A warm-up exercise is a review: it must credit the items `buildReviewLesson` picked it for.
 */

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const order = lessonOrder(bundle);
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
const lessonById = new Map(lessons.map((l) => [l.id, l]));
const open = { skipSpeaking: false, skipListening: false };

const CATCH_UP = 'u08.l10';
const here = order.indexOf(CATCH_UP);
const lessonCtx: AnswerContext = { addressGender: 'm', lexicon, introducedBefore: introducedByLesson(lexicon, order, CATCH_UP) };

/** Plays the warm-up slots of `s` with right answers (the lesson's own slots are left unplayed). */
function playWarmup(s0: SessionState): SessionState {
  let s = s0;
  for (let cur = current(s); cur?.warmup; cur = current(s)) {
    if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, lessonCtx), lessonCtx).state;
    s = advance(s);
  }
  return s;
}

/** The items the review builder takes `exercise` (from `sourceId`) to test: every accepted answer credits them. */
function pickedFor(exercise: Exercise, sourceId: string): string[] {
  return testedItemsOfEveryAnswer(exercise, lexicon, { introducedBefore: introducedByLesson(lexicon, order, sourceId) });
}

describe('a warm-up in a catch-up lesson grades the items it was picked for', () => {
  it('Ben\'s case: the u33.l3 match of فاهم عليّ؟, عارف, شايف, سامع in the warm-up of u08.l10', () => {
    const source = lessonById.get('u33.l3')!;
    const pairs = source.exercises.find((e) => e.kind === 'match_pairs' && JSON.stringify(e).includes('فاهم عليّ'))!;
    expect(pairs).toBeDefined();
    const picked = pickedFor(pairs, source.id);
    expect(picked).toEqual(expect.arrayContaining(['c.faahem_3alayy', 'w.3aaref', 'w.shaayef', 'w.saame3']));

    const s = playWarmup(createSession(lessonById.get(CATCH_UP)!, open, { warmup: [pairs] }));
    expect(Object.keys(s.itemOutcomes)).toEqual(expect.arrayContaining(picked));
  });

  it('every reviewable exercise of a later lesson credits its items in the warm-up of u08.l10', () => {
    const misses: string[] = [];
    let checked = 0;
    for (const source of lessons) {
      if (order.indexOf(source.id) <= here) continue;
      source.exercises.forEach((exercise, i) => {
        if (!isGraded(exercise) || REVIEW_EXCLUDED_KINDS.has(exercise.kind)) return;
        const picked = pickedFor(exercise, source.id);
        // Only the exercises that test something u08.l10 has not introduced show the bug.
        if (!picked.some((id) => !lessonCtx.introducedBefore!(id))) return;
        checked++;
        const s = playWarmup(createSession(lessonById.get(CATCH_UP)!, open, { warmup: [exercise] }));
        const graded = new Set(Object.keys(s.itemOutcomes));
        const missing = picked.filter((id) => !graded.has(id));
        if (missing.length > 0) misses.push(`${source.id}#${i} (${exercise.kind}): ${missing.join(', ')}`);
      });
    }
    expect(checked).toBeGreaterThan(500);
    expect(misses).toEqual([]);
  });
});
