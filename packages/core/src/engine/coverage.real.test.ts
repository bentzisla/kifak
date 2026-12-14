import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Gender, ItemId, Lesson } from '@app/content-schema';
import { extraLessonOrder, lessonOrder } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import {
  advance,
  checkpointLesson,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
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
 * BUG-03: every taught item must get an FSRS card, and the words inside sentences must be credited.
 * Plays every lesson of the real course with the authored answers (and the same `introducedByLesson` predicate the
 * lesson player passes) and checks what `finishSession` hands to `store.gradeItems`.
 */

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const order = lessonOrder(bundle);
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
// Extension lessons (ADR 0035 §3): beside the path, played with the rule `introducedByLesson` has for them.
const extraLessons = extraLessonOrder(bundle);
const extras: Lesson[] = bundle.units.flatMap((u) => u.extrasData ?? []);
const checkpoints = bundle.units.flatMap((u) => {
  const lesson = checkpointLesson(u);
  return lesson ? [lesson] : [];
});

/** Same allowlist as introduced.real.test.ts (a content issue core cannot resolve): `<lessonId>|<itemId>`. */
// u08.l4 / u19.l3: fill_gap options "ما" / "رح" normalize to the same Arabic as the later frames f.ma_past_X / f.rah_X (blank
// stripped) and no word item shares it; the exercises legitimately use the chunks ما فهمت / مش رح before the frames are introduced.
const KNOWN_LATE_ITEMS = new Set(['u06.l1|g.number_noun', 'u08.l4|f.ma_past_X', 'u19.l3|f.rah_X']);

function positionOf(lesson: Lesson): number {
  if (lesson.id.startsWith('checkpoint.')) {
    const unitPrefix = `${lesson.id.slice('checkpoint.'.length)}.`;
    return order.reduce((last, id, i) => (id.startsWith(unitPrefix) ? i : last), -1);
  }
  return order.indexOf(lesson.id);
}

interface Played {
  lesson: Lesson;
  /** Items graded by the session before `finishSession` adds the introduced ones: whole-text match or constituent. */
  evidence: Set<ItemId>;
  /** Items the old rule (whole-text `testedItems` only) would have graded. */
  wholeText: Set<ItemId>;
  /** What the app turns into FSRS cards. */
  graded: Set<ItemId>;
  grades: Record<ItemId, string>;
}

function play(lesson: Lesson, gender: Gender): Played {
  const ctx: AnswerContext = { addressGender: gender, lexicon, introducedBefore: introducedByLesson(lexicon, order, lesson.id, { extraLessons }) };
  let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
  while (current(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state;
    s = advance(s);
  }
  const wholeText = new Set<ItemId>();
  lesson.exercises.forEach((exercise: Exercise) => {
    if (!isGraded(exercise)) return;
    testedItems(exercise, lexicon, ctx).forEach((id) => wholeText.add(id));
    if (exercise.kind === 'dialogue') exercise.lines.filter(isUserTaskLine).forEach((l) => testedItemsOfDialogueLine(l, lexicon, ctx).forEach((id) => wholeText.add(id)));
    if (exercise.kind === 'match_pairs') exercise.pairs.forEach((p) => testedItemsOfPair(p, lexicon, ctx).forEach((id) => wholeText.add(id)));
  });
  const summary = finishSession(s, lesson);
  return {
    lesson,
    evidence: new Set(Object.keys(s.itemOutcomes)),
    wholeText,
    graded: new Set(summary.itemGrades.map((g) => g.itemId)),
    grades: Object.fromEntries(summary.itemGrades.map((g) => [g.itemId, g.grade])),
  };
}

const playedM = lessons.map((l) => play(l, 'm'));
const playedF = lessons.map((l) => play(l, 'f'));
const playedCheckpoints = checkpoints.map((l) => play(l, 'm'));
const playedExtrasM = extras.map((l) => play(l, 'm'));
const playedExtrasF = extras.map((l) => play(l, 'f'));

/**
 * How the taught items (`lesson.newItems`) get their grade, from the `m` runs:
 *  - inOwnLesson: in the lesson that introduces them, by a whole-text match (the old rule), only through a word inside
 *    a sentence (constituent credit), or only by the intro-card default;
 *  - neverGradedBefore / neverGradedAfter: items no lesson or checkpoint grades anywhere (they would get no FSRS card):
 *    the old rule (whole-text only) versus now;
 *  - noEvidenceAfter: items no exercise grades anywhere (they get a card from the intro default alone).
 */
const report = (() => {
  const newIds = lessons.flatMap((l) => l.newItems);
  const byId = new Map(playedM.map((p) => [p.lesson.id, p]));
  const own = { wholeText: 0, constituentOnly: 0, introducedOnly: 0 };
  for (const l of lessons) {
    const p = byId.get(l.id)!;
    for (const id of l.newItems) {
      if (p.wholeText.has(id)) own.wholeText++;
      else if (p.evidence.has(id)) own.constituentOnly++;
      else own.introducedOnly++;
    }
  }
  const all = [...playedM, ...playedCheckpoints];
  const taught = [...new Set(newIds)];
  const never = (pick: (p: Played) => Set<ItemId>) => {
    const seen = new Set(all.flatMap((p) => [...pick(p)]));
    return taught.filter((id) => !seen.has(id)).length;
  };
  return {
    newItems: newIds.length,
    inOwnLesson: own,
    neverGradedBefore: never((p) => p.wholeText),
    neverGradedAfter: never((p) => p.graded),
    noEvidenceAfter: never((p) => p.evidence),
  };
})();

describe('BUG-03: every taught item gets a grade', () => {
  for (const [label, played] of [['m', [...playedM, ...playedExtrasM]], ['f', [...playedF, ...playedExtrasF]]] as const) {
    it(`every newItems id of every lesson is in its itemGrades (${label})`, () => {
      const missing = played.flatMap((p) => p.lesson.newItems.filter((id) => !p.graded.has(id)).map((id) => `${p.lesson.id}: ${id}`));
      expect(missing).toEqual([]);
    });
  }

  it('every graded item is introduced by the lesson that grades it (lessons and checkpoints)', () => {
    const late: string[] = [];
    for (const p of [...playedM, ...playedF, ...playedCheckpoints]) {
      const here = positionOf(p.lesson);
      expect(here, `${p.lesson.id} is on the course path`).toBeGreaterThanOrEqual(0);
      for (const id of p.graded) {
        const at = order.indexOf(lexicon[id]!.introducedIn);
        if ((at < 0 || at > here) && !KNOWN_LATE_ITEMS.has(`${p.lesson.id}|${id}`)) late.push(`${p.lesson.id} grades ${id} (introducedIn ${lexicon[id]!.introducedIn})`);
      }
    }
    expect(late).toEqual([]);
  });

  it('an extension lesson grades only what the path of its unit and the extension lessons of its unit up to it introduce (ADR 0035 §3)', () => {
    const late: string[] = [];
    for (const p of [...playedExtrasM, ...playedExtrasF]) {
      const unitPrefix = `${p.lesson.id.slice(0, p.lesson.id.indexOf('.'))}.`;
      const unitEnd = order.reduce((last, id, i) => (id.startsWith(unitPrefix) ? i : last), -1);
      expect(unitEnd, `${p.lesson.id}: its unit is on the course path`).toBeGreaterThanOrEqual(0);
      const self = extraLessons.indexOf(p.lesson.id);
      for (const id of p.graded) {
        const introducedIn = lexicon[id]!.introducedIn;
        const extra = extraLessons.indexOf(introducedIn);
        const at = order.indexOf(introducedIn);
        const introduced = extra >= 0 ? introducedIn.startsWith(unitPrefix) && extra <= self : at >= 0 && at <= unitEnd;
        if (!introduced) late.push(`${p.lesson.id} grades ${id} (introducedIn ${introducedIn})`);
      }
    }
    expect(late).toEqual([]);
  });

  it('a perfect run grades everything good, except an item only recognised in a lesson that does not introduce it (hard, ADR 0019 §3)', () => {
    const notGood = [...playedM, ...playedF, ...playedExtrasM, ...playedExtrasF].flatMap((p) =>
      Object.entries(p.grades)
        .filter(([id, g]) => g !== 'good' && !(g === 'hard' && !p.lesson.newItems.includes(id)))
        .map(([id, g]) => `${p.lesson.id}: ${id} ${g}`),
    );
    expect(notGood).toEqual([]);
  });

  it(`reports how the items get their grade: ${JSON.stringify(report)}`, () => {
    expect(report.inOwnLesson.wholeText + report.inOwnLesson.constituentOnly + report.inOwnLesson.introducedOnly).toBe(report.newItems);
    expect(report.neverGradedAfter).toBe(0);
    expect(report.neverGradedBefore).toBeGreaterThan(0);
    // The fix is not only the intro default: sentences credit words that no whole-text match found.
    expect(report.inOwnLesson.constituentOnly).toBeGreaterThan(0);
    expect(report.noEvidenceAfter).toBeLessThan(report.neverGradedBefore);
  });
});
