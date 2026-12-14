import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Lesson } from '@app/content-schema';
import { extraLessonOrder, lessonOrder } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { buildReviewLesson } from '../practice';
import {
  advance,
  checkpointLesson,
  correctAnswerFor,
  createSession,
  current,
  introducedByLesson,
  isGraded,
  isUserTaskLine,
  submit,
  testedItems,
  testedItemsOfDialogueLine,
  testedItemsOfPair,
  type AnswerContext,
} from './index';

/**
 * BUG-06: a lesson must never test (FSRS-grade) an item whose `introducedIn` is a later lesson.
 * `testedItems` maps exercises to lexicon items by Arabic text, so a word and a later frame / chunk with the same
 * Arabic ("أنا" vs "أنا ___", "بدّي أروح" vs "بدّي أروّح") collide; the engine resolves that with
 * `introducedBefore` (built from `lessonOrder` + `introducedIn`).
 */

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const order = lessonOrder(bundle);
// As the lesson player passes them: a path lesson never tests what only an extension lesson introduces (ADR 0035 §3).
const extraLessons = extraLessonOrder(bundle);
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
const checkpoints = bundle.units.flatMap((u) => {
  const lesson = checkpointLesson(u);
  return lesson ? [lesson] : [];
});

/**
 * Known content issues the engine cannot resolve (the Arabic is not shared with an introduced item).
 * Key: `<lessonId>#<exercise index>|<itemId>`. Each entry must still be hit (checked below), so fixing the
 * content forces removing it here.
 */
const KNOWN_CONTENT_ISSUES: Record<string, string> = {
  // (2026-10-25, ENG-06) The three former entries are resolved by the engine: a frame keeps its blank as a token, so the
  // fill_gap options "ما" / "رح" no longer match f.ma_past_X / f.rah_X, and `introducedBefore` now also drops a single
  // later match, so the u06.l1 speak target "خمسة شيكل" no longer credits g.number_noun before its u06.l4 intro.
};

/** Lesson index in the course at which `lesson` is played (a checkpoint plays after the last lesson of its unit). */
function positionOf(lesson: Lesson): number {
  if (lesson.id.startsWith('checkpoint.')) {
    const unitPrefix = `${lesson.id.slice('checkpoint.'.length)}.`;
    return order.reduce((last, id, i) => (id.startsWith(unitPrefix) ? i : last), -1);
  }
  return order.indexOf(lesson.id);
}

interface Offender {
  lesson: string;
  index: number;
  kind: string;
  item: string;
  introducedIn: string;
}

/** Every (lesson, exercise, item) where a graded exercise tests an item introduced after the lesson. */
function findOffenders(lessonList: readonly Lesson[], withPredicate: boolean): Offender[] {
  const out: Offender[] = [];
  for (const lesson of lessonList) {
    const here = positionOf(lesson);
    expect(here, `${lesson.id} is on the course path`).toBeGreaterThanOrEqual(0);
    const opts = withPredicate ? { introducedBefore: introducedByLesson(lexicon, order, lesson.id, { extraLessons }) } : undefined;
    lesson.exercises.forEach((exercise: Exercise, index) => {
      if (!isGraded(exercise)) return;
      const ids = new Set(testedItems(exercise, lexicon, opts));
      if (exercise.kind === 'dialogue') {
        exercise.lines.filter(isUserTaskLine).forEach((l) => testedItemsOfDialogueLine(l, lexicon, opts).forEach((id) => ids.add(id)));
      }
      if (exercise.kind === 'match_pairs') {
        exercise.pairs.forEach((p) => testedItemsOfPair(p, lexicon, opts).forEach((id) => ids.add(id)));
      }
      for (const id of ids) {
        const introducedIn = lexicon[id]!.introducedIn;
        const at = order.indexOf(introducedIn);
        if (at < 0 || at > here) out.push({ lesson: lesson.id, index, kind: exercise.kind, item: id, introducedIn });
      }
    });
  }
  return out;
}

const label = (o: Offender) => `${o.lesson}#${o.index} (${o.kind}) tests ${o.item} (introducedIn ${o.introducedIn})`;
const key = (o: Offender) => `${o.lesson}#${o.index}|${o.item}`;

describe('BUG-06: tested items are introduced by the lesson', () => {
  it('no graded exercise tests an item introduced in a later lesson (except the known content issues)', () => {
    const offenders = findOffenders([...lessons, ...checkpoints], true).filter((o) => !(key(o) in KNOWN_CONTENT_ISSUES));
    expect(offenders.map(label)).toEqual([]);
  });

  it('every allowlisted content issue is still real', () => {
    const hit = new Set(findOffenders([...lessons, ...checkpoints], true).map(key));
    expect(Object.keys(KNOWN_CONTENT_ISSUES).filter((k) => !hit.has(k))).toEqual([]);
  });

  it('without the predicate the shared-Arabic cases are still reported (the test can fail)', () => {
    const raw = findOffenders(lessons, false);
    expect(raw.length).toBeGreaterThan(Object.keys(KNOWN_CONTENT_ISSUES).length);
    expect(raw.map(key)).toContain('u04.l1#14|c.sakker');
    expect(raw.map(key)).toContain('u06.l1#14|g.number_noun');
  });
});

describe('introducedBefore in the engine', () => {
  const ctx: AnswerContext = { addressGender: 'm', lexicon };

  /** Play u02.l1 with every answer correct and return the items the session graded. */
  function gradedItems(lessonId: string, withPredicate: boolean): string[] {
    const lesson = lessons.find((l) => l.id === lessonId)!;
    const c: AnswerContext = withPredicate ? { ...ctx, introducedBefore: introducedByLesson(lexicon, order, lessonId, { extraLessons }) } : ctx;
    let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
    while (current(s)) {
      const cur = current(s)!;
      if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, c), c).state;
      s = advance(s);
    }
    return Object.keys(s.itemOutcomes);
  }

  it('grades the introduced word, never the later frame "أنا ___" (its blank is a token, ENG-06)', () => {
    expect(gradedItems('u02.l1', false)).not.toContain('f.ana_mood_X');
    const withPredicate = gradedItems('u02.l1', true);
    expect(withPredicate).not.toContain('f.ana_mood_X');
    expect(withPredicate).toContain('w.ana');
  });

  it('drops a later item even when it is the only match (ENG-06)', () => {
    const ex = lessons.find((l) => l.id === 'u06.l1')!.exercises[14]!;
    expect(testedItems(ex, lexicon)).toEqual(['g.number_noun']);
    const introducedBefore = introducedByLesson(lexicon, order, 'u06.l1');
    expect(testedItems(ex, lexicon, { introducedBefore })).toEqual([]);
  });

  it('accepts everything for a lesson that is not on the path (a review)', () => {
    const accept = introducedByLesson(lexicon, order, 'review.2026-10-05');
    expect(accept('f.ana_mood_X')).toBe(true);
  });

  it('orders items by the course, with a checkpoint as the end of its unit', () => {
    const atU02 = introducedByLesson(lexicon, order, 'u02.l1');
    expect(atU02('w.ana')).toBe(true);
    expect(atU02('f.ana_mood_X')).toBe(false);
    const atCheckpoint = introducedByLesson(lexicon, order, 'checkpoint.u06');
    expect(atCheckpoint('f.X_shekel')).toBe(true);
    expect(atCheckpoint('g.number_noun')).toBe(true);
  });
});

describe('introducedBefore in reviews', () => {
  const u04 = lessons.filter((l) => l.id === 'u04.l1');
  const base = {
    items: ['c.sakker'],
    lessons: u04,
    lexicon,
    seedOrNow: '2026-10-05',
    day: '2026-10-05',
  };

  it('does not pick an exercise for a later item that only shares its Arabic', () => {
    expect(buildReviewLesson(base).exercises.length).toBeGreaterThan(0);
    expect(buildReviewLesson({ ...base, lessonOrder: order }).exercises).toEqual([]);
  });

  it('still picks the exercise for the item that was introduced', () => {
    const review = buildReviewLesson({ ...base, items: ['w.sukkar'], lessonOrder: order });
    expect(review.exercises.length).toBeGreaterThan(0);
  });
});
