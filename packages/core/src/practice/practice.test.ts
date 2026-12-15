import { describe, expect, it } from 'vitest';
import { lessonOrder } from '@app/content-schema';
import type { CourseBundle, Exercise, Gender, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import {
  advance,
  allForms,
  correctAnswerFor,
  createSession,
  current,
  introducedByLesson,
  isFinished,
  isGraded,
  submit,
  testedItems,
} from '../engine';
import { testedItemsOfEveryAnswer } from '../engine/constituents';
import { kindTraits, kindsWhere } from '../engine/kinds';
import { isMastered, newCard } from '../srs';
import { REVIEW_MAX_EXERCISES, REVIEW_MAX_INTRO_CARDS, buildReviewLesson, isReviewLessonId, pickExtraPracticeItems } from './index';

const bundle = course as unknown as CourseBundle;
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
const u01 = bundle.units.filter((u) => u.id === 'u01').flatMap((u) => u.lessonsData);
const u01Items = [...new Set(u01.flatMap((l) => l.newItems))];
const lexicon = bundle.lexicon;
const LEECH_START = kindsWhere('leechStart');

const build = (items: string[], seed: string | Date = '2026-01-01') =>
  buildReviewLesson({ items, lessons, lexicon, seedOrNow: seed });

describe('buildReviewLesson (real u01 content)', () => {
  const items = u01Items.slice(0, 12);
  const review = build(items);

  it('has the synthetic shape', () => {
    expect(review.id).toBe('review.2026-01-01');
    expect(isReviewLessonId(review.id)).toBe(true);
    expect(review.type).toBe('frame');
    expect(review.newItems).toEqual([]);
    expect(review.reviewItems).toEqual(items);
  });

  // ENG-02: an exercise reviews an item only when every accepted answer credits it (`testedItemsOfEveryAnswer`), so the
  // speak_respond alternatives (منيح / تمام / الحمد لله) no longer review w.mneeh or c.tamam: 9 authored exercises here
  // (the app adds generated ones for such items).
  it('uses 9-15 allowed exercises that test the picked items', () => {
    expect(review.exercises.length).toBeGreaterThanOrEqual(9);
    expect(review.exercises.length).toBeLessThanOrEqual(15);
    for (const e of review.exercises) {
      expect(['intro_card', 'grammar_tip', 'dialogue']).not.toContain(e.kind);
      expect(testedItemsOfEveryAnswer(e, lexicon).some((t) => items.includes(t))).toBe(true);
    }
  });

  it('covers every item that has a usable exercise somewhere', () => {
    const usable = (id: string) =>
      lessons.some((l) =>
        l.exercises.some(
          (e) => !['intro_card', 'grammar_tip', 'dialogue'].includes(e.kind) && testedItemsOfEveryAnswer(e, lexicon).includes(id),
        ),
      );
    const covered = (id: string) => review.exercises.some((e) => testedItemsOfEveryAnswer(e, lexicon).includes(id));
    for (const id of items.filter(usable)) expect(covered(id)).toBe(true);
  });

  it('is deterministic per seed and varies across seeds', () => {
    expect(build(items)).toEqual(review);
    const other = build(items, '2026-01-02');
    expect(other.id).toBe('review.2026-01-02');
    expect(other.exercises).not.toEqual(review.exercises);
    expect(build(items, new Date('2026-03-04T10:00:00Z')).id).toBe('review.2026-03-04');
  });

  for (const g of ['m', 'f'] as const) {
    it(`every exercise is completable with correctAnswerFor (${g})`, () => {
      const ctx = { addressGender: g as Gender, lexicon };
      let s = createSession(review, { skipSpeaking: false, skipListening: false });
      while (!isFinished(s)) {
        const cur = current(s)!;
        if (isGraded(cur.exercise)) {
          const r = submit(s, correctAnswerFor(cur.exercise, ctx), ctx);
          expect(r.result.verdict).toBe('correct');
          s = r.state;
        }
        s = advance(s);
      }
      expect(s.queue.length).toBe(review.exercises.length);
    });
  }

  it('handles few items and unknown items', () => {
    const small = build(u01Items.slice(0, 2));
    expect(small.exercises.length).toBeGreaterThan(0);
    expect(small.exercises.length).toBeLessThanOrEqual(4 + 2);
    expect(build(['nope.item']).exercises).toEqual([]);
  });
});

describe('buildReviewLesson with a restricted lesson list and learned items', () => {
  // A learner who has played the first two u01 lessons only.
  const played = u01.slice(0, 2);
  const learned = new Set(played.flatMap((l) => l.newItems));
  const items = [...learned].slice(0, 12);
  const playedExercises = new Set<unknown>(played.flatMap((l) => l.exercises));
  const restricted = buildReviewLesson({ items, lessons: played, lexicon, seedOrNow: '2026-01-01', learned });

  it('only uses exercises of the given lessons', () => {
    expect(restricted.exercises.length).toBeGreaterThan(0);
    for (const e of restricted.exercises) expect(playedExercises.has(e)).toBe(true);
  });

  it('never tests an item outside the learned set, even when every lesson is offered', () => {
    const all = buildReviewLesson({ items, lessons, lexicon, seedOrNow: '2026-01-01', learned });
    expect(all.exercises.length).toBeGreaterThan(0);
    for (const e of all.exercises) {
      for (const t of testedItems(e, lexicon)) expect(learned.has(t)).toBe(true);
    }
  });

  it('the learned filter changes the outcome when the lessons would test unlearned items', () => {
    // An exercise that reviews a learned item and also tests an unlearned one.
    const mixed = lessons
      .flatMap((l) => l.exercises)
      .find((e) => testedItemsOfEveryAnswer(e, lexicon).some((t) => learned.has(t)) && testedItems(e, lexicon).some((t) => !learned.has(t)))!;
    expect(mixed).toBeDefined();
    const item = testedItemsOfEveryAnswer(mixed, lexicon).find((t) => learned.has(t))!;
    const only: Lesson = { id: 'x.l1', type: 'frame', newItems: [], reviewItems: [], exercises: [mixed] };
    expect(buildReviewLesson({ items: [item], lessons: [only], lexicon, seedOrNow: '2026-01-01' }).exercises).toContain(mixed);
    expect(buildReviewLesson({ items: [item], lessons: [only], lexicon, seedOrNow: '2026-01-01', learned }).exercises).not.toContain(mixed);
  });

  it('is unchanged when learned is omitted or covers everything', () => {
    const base = build(items);
    expect(buildReviewLesson({ items, lessons, lexicon, seedOrNow: '2026-01-01', learned: undefined })).toEqual(base);
    expect(
      buildReviewLesson({ items, lessons, lexicon, seedOrNow: '2026-01-01', learned: new Set(Object.keys(lexicon)) }),
    ).toEqual(base);
  });

  it('is deterministic', () => {
    expect(buildReviewLesson({ items, lessons: played, lexicon, seedOrNow: '2026-01-01', learned })).toEqual(restricted);
  });
});

describe('pickExtraPracticeItems', () => {
  it('returns the weakest first', () => {
    const now = new Date('2026-01-01T00:00:00Z');
    const mk = (id: string, stability: number) => ({ itemId: id, card: { ...newCard(now), stability } });
    const out = pickExtraPracticeItems([mk('a', 5), mk('b', 1), mk('c', 3)], 2);
    expect(out.map((x) => x.itemId)).toEqual(['b', 'c']);
  });

  describe('with importance (ADR 0008 §2)', () => {
    const now = new Date('2026-06-01T08:00:00Z');
    const DAY = 86_400_000;
    /** A learned card with the given stability, reviewed `ago` days before `now`. Nothing here is due. */
    const learned = (itemId: string, stability: number, ago: number) => {
      const last = new Date(now.getTime() - ago * DAY);
      return {
        itemId,
        card: {
          ...newCard(last),
          state: 2,
          stability,
          reps: 4,
          last_review: last.toISOString(),
          due: new Date(last.getTime() + stability * 4 * DAY).toISOString(),
        },
      };
    };
    const tiers: Record<string, 1 | 2 | 3 | 4 | 5> = { core: 1, mid: 3, rare: 5 };
    const importanceOf = (id: string) => tiers[id] ?? 3;

    it('ranks every learned item by w x (1 - R), not by stability', () => {
      // Stability order is rare < mid < core (weakest first today); with weights the core word comes first.
      // (Stability 25: below the 30 days from which a card can be mastered, see the test below.)
      const states = [learned('core', 25, 20), learned('mid', 8, 5), learned('rare', 3, 4)];
      expect(pickExtraPracticeItems(states, 10).map((s) => s.itemId)).toEqual(['rare', 'mid', 'core']);
      const out = pickExtraPracticeItems(states, 10, { importanceOf, now });
      expect(out.map((s) => s.itemId)).toEqual(['core', 'mid', 'rare']);
    });
    it('respects the limit, never returns more than 15 and does not touch the input', () => {
      const states = Array.from({ length: 30 }, (_, i) => learned(`i${String(i).padStart(2, '0')}`, 10, i + 1));
      const before = JSON.stringify(states);
      const opts = { importanceOf: () => 3 as const, now };
      expect(pickExtraPracticeItems(states, 4, opts)).toHaveLength(4);
      expect(pickExtraPracticeItems(states, 99, opts)).toHaveLength(15);
      expect(pickExtraPracticeItems(states, undefined, opts)).toHaveLength(10);
      // Equal tiers: the most forgotten (longest ago) first.
      expect(pickExtraPracticeItems(states, 2, opts).map((s) => s.itemId)).toEqual(['i29', 'i28']);
      expect(JSON.stringify(states)).toBe(before);
    });
    it('breaks ties by earlier due, then itemId', () => {
      const a = learned('b', 10, 5);
      const b = learned('a', 10, 5);
      const c = { ...learned('c', 10, 5), card: { ...a.card, due: new Date(Date.parse(a.card.due) - DAY).toISOString() } };
      const out = pickExtraPracticeItems([a, b, c], 10, { importanceOf: () => 3, now });
      expect(out.map((s) => s.itemId)).toEqual(['c', 'a', 'b']);
    });
    it('without options it is unchanged', () => {
      const states = [learned('core', 30, 20), learned('mid', 8, 5), learned('rare', 3, 4)];
      expect(pickExtraPracticeItems(states)).toEqual(pickExtraPracticeItems(states, 10, undefined));
      expect(pickExtraPracticeItems(states).map((s) => s.itemId)).toEqual(['rare', 'mid', 'core']);
    });
    it('offers mastered items only after every other item (ADR 0012 §5)', () => {
      // core: stability 30, 20 days ago, reps 4, not due -> mastered; it would otherwise rank first (3 x (1 - 0.92)).
      const states = [learned('core', 30, 20), learned('mid', 8, 5), learned('rare', 3, 4)];
      expect(isMastered(states[0]!.card, now)).toBe(true);
      expect(pickExtraPracticeItems(states, 10, { importanceOf, now }).map((s) => s.itemId)).toEqual(['mid', 'rare', 'core']);
      expect(pickExtraPracticeItems(states, 2, { importanceOf, now }).map((s) => s.itemId)).toEqual(['mid', 'rare']);
      // Only the mastered ones left: they are still offered, in priority order.
      const known = [learned('core', 40, 20), learned('mid', 40, 5)];
      expect(pickExtraPracticeItems(known, 10, { importanceOf, now }).map((s) => s.itemId)).toEqual(['core', 'mid']);
    });
  });
});

// ---- generated exercises and leech re-teaching (ADR 0008 §2, §3) -------------------------------------------------

const order = lessonOrder(bundle);
const allIds = new Set(Object.keys(lexicon));
const wordsAndChunks = Object.values(lexicon).filter((i) => i.kind === 'word' || i.kind === 'chunk');
const hasBlank = (id: string) => allForms(lexicon[id]!.text).some((f) => f.ar.includes('___'));
// Test-side copy of REVIEW_EXCLUDED_KINDS: teaching cards, long kinds, and the repetition kinds (ADR 0019 §3).
const NOT_REVIEWED = new Set<string>(['intro_card', 'grammar_tip', 'tip_card', 'dialogue', 'story', 'speak', 'type_translit']);
/** Test-side copy of the kinds a leech may start with. */
const EASY = new Set<string>(['listen_select', 'read_select', 'translate_select', 'what_would_you_say', 'fill_gap', 'match_pairs', 'tile_build_he']);
const isIntro = (e: Exercise) => e.kind === 'intro_card';
const introItem = (e: Exercise) => (e as Extract<Exercise, { kind: 'intro_card' }>).item;

/** Items some authored, reviewable exercise of the course tests (the same rule `buildReviewLesson` applies). */
const authoredCovered = new Set<ItemId>();
for (const l of lessons) {
  const introducedBefore = introducedByLesson(lexicon, order, l.id);
  for (const e of l.exercises) {
    if (!NOT_REVIEWED.has(e.kind)) for (const t of testedItems(e, lexicon, { introducedBefore })) authoredCovered.add(t);
  }
}

type ReviewInput = Parameters<typeof buildReviewLesson>[0];
const generateAll = (extra: Partial<NonNullable<ReviewInput['generate']>> = {}) => ({
  learned: allIds,
  lessonOrder: order,
  ...extra,
});
const buildAll = (items: ItemId[], seed: string, extra: Partial<ReviewInput> = {}) =>
  buildReviewLesson({ items, lessons, lexicon, seedOrNow: seed, learned: allIds, lessonOrder: order, ...extra });
const covers = (lesson: Lesson, id: ItemId) => lesson.exercises.some((e) => !isIntro(e) && testedItems(e, lexicon).includes(id));

function play(review: Lesson, g: Gender): void {
  const ctx = { addressGender: g, lexicon };
  let s = createSession(review, { skipSpeaking: false, skipListening: false });
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      const r = submit(s, correctAnswerFor(cur.exercise, ctx), ctx);
      expect(r.result.verdict).toBe('correct');
      s = r.state;
    }
    s = advance(s);
  }
  expect(s.queue.length).toBe(review.exercises.length);
}

describe('buildReviewLesson with generated exercises', () => {
  const ids = wordsAndChunks.map((i) => i.id);
  const batches = Array.from({ length: Math.ceil(ids.length / 15) }, (_, k) => ids.slice(k * 15, k * 15 + 15));

  it('has something to generate: some word/chunk items have no authored exercise', () => {
    expect(ids.filter((id) => !authoredCovered.has(id)).length).toBeGreaterThan(0);
  });

  it('gives every picked item at least one exercise, in batches of 15 over the whole lexicon', () => {
    let unreviewableWithout = 0;
    let unreviewableWith = 0;
    batches.forEach((items, k) => {
      const without = buildAll(items, `b${k}`);
      const withGen = buildAll(items, `b${k}`, { generate: generateAll({ stabilityOf: () => 1 }) });
      expect(withGen.exercises.length).toBeLessThanOrEqual(REVIEW_MAX_EXERCISES);
      for (const id of items) {
        if (!covers(without, id)) unreviewableWithout++;
        if (covers(without, id)) expect(covers(withGen, id), `${id} stays covered`).toBe(true);
        if (!covers(withGen, id)) {
          unreviewableWith++;
          // The only reason left is a blank in the Arabic: those chunks are never generated.
          expect(hasBlank(id), `${id} should have been generated`).toBe(true);
          expect(authoredCovered.has(id)).toBe(false);
        }
      }
    });
    expect(unreviewableWithout).toBeGreaterThan(0);
    expect(unreviewableWith).toBeLessThan(unreviewableWithout);
  });

  it('is the authored lesson, unchanged, when every picked item already has an authored exercise', () => {
    const covered = ids.filter((id) => authoredCovered.has(id)).slice(0, 12);
    const base = buildAll(covered, 'same');
    expect(buildAll(covered, 'same', { generate: generateAll() })).toEqual(base);
    expect(buildAll(covered, 'same', { generate: undefined })).toEqual(base);
  });

  it('adds the generated exercise for an item without one (a recognition exercise at stability 1, say_he_to_ar at 30, type_ar with speaking off)', () => {
    const [id] = ids.filter((i) => !authoredCovered.has(i) && !hasBlank(i));
    expect(id).toBeDefined();
    expect(buildAll([id!], 's').exercises).toEqual([]);
    const weak = buildAll([id!], 's', { generate: generateAll({ stabilityOf: () => 1 }) });
    expect(weak.exercises).toHaveLength(1);
    expect(['listen_select', 'translate_select']).toContain(weak.exercises[0]!.kind);
    expect(weak.reviewItems).toEqual([id]);
    const strong = buildAll([id!], 's', { generate: generateAll({ stabilityOf: () => 30 }) });
    expect(strong.exercises.map((e) => e.kind)).toEqual(['say_he_to_ar']);
    const silent = buildAll([id!], 's', { generate: generateAll({ stabilityOf: () => 30, skipSpeaking: true }) });
    expect(silent.exercises.map((e) => e.kind)).toEqual(['type_ar']);
    // Unknown stability counts as weak.
    expect(['listen_select', 'translate_select']).toContain(buildAll([id!], 's', { generate: generateAll() }).exercises[0]!.kind);
  });

  // ADR 0019 §2 ("recognition and production by stability"): a lesson's choices and matches grade a strong item `hard`
  // (recognition only), so a review that always took them first never graded it `good` again and it was never proven
  // (ADR 0027 §2; Ben's A1 marker stuck at 137 of 184, 2026-11-29).
  it('asks a strong item by recall: an authored recall exercise first, else a generated one, never only a recognition one', () => {
    const isRecall = (e: Exercise) => kindTraits(e.kind).evidence === 'recall';
    const byRecall = new Set<ItemId>();
    const byRecognition = new Set<ItemId>();
    for (const l of lessons)
      for (const e of l.exercises)
        if (!NOT_REVIEWED.has(e.kind)) for (const t of testedItemsOfEveryAnswer(e, lexicon)) (isRecall(e) ? byRecall : byRecognition).add(t);
    const recognitionOnly = ids.filter((id) => authoredCovered.has(id) && !byRecall.has(id) && !hasBlank(id));
    const withRecall = ids.filter((id) => byRecall.has(id) && byRecognition.has(id));
    expect(recognitionOnly.length).toBeGreaterThan(0);
    expect(withRecall.length).toBeGreaterThan(0);
    const firstFor = (lesson: Lesson, id: ItemId) => lesson.exercises.filter((e) => !isIntro(e) && testedItems(e, lexicon).includes(id));
    for (const [k, id] of recognitionOnly.slice(0, 5).entries()) {
      const weak = buildAll([id], `r${k}`, { generate: generateAll({ stabilityOf: () => 1 }) });
      expect(firstFor(weak, id).every((e) => !isRecall(e)), id).toBe(true);
      const strong = buildAll([id], `r${k}`, { generate: generateAll({ stabilityOf: () => 30 }) });
      expect(firstFor(strong, id).map((e) => e.kind), id).toContain('say_he_to_ar');
    }
    for (const [k, id] of withRecall.slice(0, 5).entries()) {
      const strong = buildAll([id], `c${k}`, { generate: generateAll({ stabilityOf: () => 30 }), exercisesPerItem: 1 });
      expect(firstFor(strong, id).some(isRecall), id).toBe(true);
    }
  });

  it('counts generated exercises toward the 15-exercise cap and keeps every item covered', () => {
    // Items without an authored exercise mixed with items that have two or more.
    const missing = ids.filter((id) => !authoredCovered.has(id) && !hasBlank(id)).slice(0, 8);
    const rich = ids.filter((id) => authoredCovered.has(id)).slice(0, 12);
    const items = [...rich.slice(0, 7), ...missing, ...rich.slice(7)].slice(0, 15);
    const lesson = buildAll(items, 'cap', { generate: generateAll({ stabilityOf: () => 1 }) });
    expect(lesson.exercises.length).toBeLessThanOrEqual(REVIEW_MAX_EXERCISES);
    for (const id of items) expect(covers(lesson, id), id).toBe(true);
    // More items than the cap: still capped.
    const many = buildAll(ids.slice(0, 40), 'cap2', { generate: generateAll() });
    expect(many.exercises.length).toBeLessThanOrEqual(REVIEW_MAX_EXERCISES);
  });

  it('is deterministic', () => {
    const stabilityOf = (id: string) => (id.length % 2 ? 1 : 30);
    const a = buildAll(batches[3]!, 'det', { generate: generateAll({ stabilityOf }) });
    expect(buildAll(batches[3]!, 'det', { generate: generateAll({ stabilityOf }) })).toEqual(a);
  });

  for (const g of ['m', 'f'] as const) {
    it(`every exercise of a review with generated exercises is completable (${g})`, () => {
      const stabilityOf = (id: string) => (id.length % 2 ? 1 : 30);
      for (const k of [0, 5, 12, 20]) play(buildAll(batches[k]!, `play${k}`, { generate: generateAll({ stabilityOf }) }), g);
    });
  }

  it('respects enabledKinds (no generated select when only typing is enabled, and the reverse)', () => {
    const [id] = ids.filter((i) => !authoredCovered.has(i) && !hasBlank(i));
    const typingOnly = buildAll([id!], 'k', { enabledKinds: ['type_translit'], generate: generateAll({ stabilityOf: () => 1 }) });
    expect(typingOnly.exercises).toEqual([]);
    const selectOnly = buildAll([id!], 'k', {
      enabledKinds: ['listen_select', 'translate_select'],
      generate: generateAll({ stabilityOf: () => 30 }),
    });
    expect(selectOnly.exercises).toEqual([]);
  });
});

describe('buildReviewLesson with leeches', () => {
  const played = lessons.filter((l) => ['u01', 'u02', 'u03'].some((u) => l.id.startsWith(`${u}.`)));
  const learned = new Set(played.flatMap((l) => l.newItems));
  const items = [...learned].slice(0, 15);
  const leechSet = new Set([items[1]!, items[4]!, items[7]!, items[10]!]);
  const base = { items, lessons: played, lexicon, learned, lessonOrder: order };
  const generate = { learned, lessonOrder: order };

  function expectLeechesReTaught(lesson: Lesson, leeches: ReadonlySet<ItemId>, picked: readonly ItemId[]) {
    expect(lesson.exercises.filter((e) => !isIntro(e)).length).toBeLessThanOrEqual(REVIEW_MAX_EXERCISES);
    const taught = [...leeches].filter((l) => picked.includes(l) && covers(lesson, l));
    expect(lesson.exercises.filter(isIntro).map(introItem).sort()).toEqual([...taught].sort());
    for (const id of taught) {
      const k = lesson.exercises.findIndex((e) => isIntro(e) && introItem(e) === id);
      expect(k, `${id} has an intro card`).toBeGreaterThanOrEqual(0);
      // The first exercise after the card (other leeches' cards may come in between) tests the leech and is a
      // recognition one; nothing before the card tests it.
      const firstReal = lesson.exercises.slice(k + 1).find((e) => !isIntro(e))!;
      expect(testedItems(firstReal, lexicon)).toContain(id);
      expect(EASY.has(firstReal.kind), `${id} starts with ${firstReal.kind}`).toBe(true);
      for (const e of lesson.exercises.slice(0, k)) if (!isIntro(e)) expect(testedItems(e, lexicon)).not.toContain(id);
    }
  }

  it('shows each leech intro card right before its first exercise, which is a recognition one', () => {
    for (let s = 0; s < 40; s++) {
      const lesson = buildReviewLesson({ ...base, seedOrNow: `leech${s}`, generate, leeches: leechSet, maxIntroCards: Infinity });
      expectLeechesReTaught(lesson, leechSet, items);
      expect(lesson.reviewItems).toEqual(items);
    }
  });

  it('re-teaches at most REVIEW_MAX_INTRO_CARDS leeches, the most urgent first (report 2026-11-12)', () => {
    const lesson = buildReviewLesson({ ...base, seedOrNow: 'leech0', generate, leeches: leechSet });
    const intros = lesson.exercises.filter(isIntro).map(introItem);
    const urgent = items.filter((id) => leechSet.has(id)).slice(0, REVIEW_MAX_INTRO_CARDS);
    expect(intros.length).toBeLessThanOrEqual(REVIEW_MAX_INTRO_CARDS);
    for (const id of intros) expect(urgent).toContain(id);
  });

  it('changes the exercises for leeches (swap or move) without changing how many there are', () => {
    let changed = 0;
    for (let s = 0; s < 40; s++) {
      const plain = buildReviewLesson({ ...base, seedOrNow: `leech${s}`, generate });
      // Leeches whose first exercise here is not one a leech may start with (most lessons now pick a new word before
      // typing it, so a fixed set of leeches often starts easy already and nothing has to change).
      const hard = items.filter((id) => {
        const first = plain.exercises.find((e) => testedItems(e, lexicon).includes(id));
        return first && !LEECH_START.has(first.kind);
      });
      if (hard.length === 0) continue;
      const withLeeches = buildReviewLesson({ ...base, seedOrNow: `leech${s}`, generate, leeches: new Set(hard.slice(0, 4)), maxIntroCards: Infinity });
      const real = withLeeches.exercises.filter((e) => !isIntro(e));
      expect(real.length).toBe(plain.exercises.length);
      if (JSON.stringify(plain.exercises) !== JSON.stringify(real)) changed++;
    }
    expect(changed).toBeGreaterThan(5);
  });

  it('adds intro cards only for picked leeches', () => {
    const lesson = buildReviewLesson({ ...base, seedOrNow: 'x', generate, leeches: new Set(['w.not_picked', ...leechSet]) });
    expect(lesson.exercises.filter(isIntro).length).toBeLessThanOrEqual(leechSet.size);
    const none = buildReviewLesson({ ...base, seedOrNow: 'x', generate, leeches: new Set() });
    expect(none).toEqual(buildReviewLesson({ ...base, seedOrNow: 'x', generate }));
    expect(none.exercises.some(isIntro)).toBe(false);
  });

  it('is deterministic', () => {
    const a = buildReviewLesson({ ...base, seedOrNow: 'd', generate, leeches: leechSet });
    expect(buildReviewLesson({ ...base, seedOrNow: 'd', generate, leeches: new Set(leechSet) })).toEqual(a);
  });

  it('works without generate: the intro card is still placed before the leech\'s first exercise', () => {
    for (let s = 0; s < 10; s++) {
      const lesson = buildReviewLesson({ ...base, seedOrNow: `ng${s}`, leeches: leechSet, maxIntroCards: Infinity });
      const plain = buildReviewLesson({ ...base, seedOrNow: `ng${s}` });
      // A leech may gain its recall exercise (bug hunt 2026-11-29): at most one per leech.
      const real = lesson.exercises.filter((e) => !isIntro(e)).length;
      expect(real).toBeGreaterThanOrEqual(plain.exercises.length);
      expect(real).toBeLessThanOrEqual(plain.exercises.length + leechSet.size);
      for (const id of leechSet) {
        if (!covers(lesson, id)) continue;
        const k = lesson.exercises.findIndex((e) => isIntro(e) && introItem(e) === id);
        expect(k).toBeGreaterThanOrEqual(0);
        const firstReal = lesson.exercises.slice(k + 1).find((e) => !isIntro(e))!;
        expect(testedItems(firstReal, lexicon)).toContain(id);
      }
    }
  });

  it('leaves out intro cards when intro_card is not an enabled kind', () => {
    const kinds = bundle.course.enabledExerciseKinds.filter((k) => k !== 'intro_card');
    const lesson = buildReviewLesson({ ...base, seedOrNow: 'e', generate, leeches: leechSet, enabledKinds: kinds });
    expect(lesson.exercises.some(isIntro)).toBe(false);
  });

  for (const g of ['m', 'f'] as const) {
    it(`every exercise of a review with leeches is completable (${g})`, () => {
      play(buildReviewLesson({ ...base, seedOrNow: 'play', generate, leeches: leechSet }), g);
    });
  }

  describe('on controlled lessons made of real exercises', () => {
    const reviewable = lessons.flatMap((l) => l.exercises).filter((e) => !NOT_REVIEWED.has(e.kind));
    // What a review counts an exercise as testing (ENG-02: the items every accepted answer credits).
    const testedOf = (e: Exercise) => testedItemsOfEveryAnswer(e, lexicon);
    const standalone = (t: ItemId) => lexicon[t]!.kind !== 'frame' && !hasBlank(t);
    const single = (e: Exercise) => {
      const t = testedOf(e);
      return t.length === 1 && standalone(t[0]!) ? t[0]! : undefined;
    };
    const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 'x.l1', type: 'frame', newItems: [], reviewItems: [], exercises });
    const run = (exercises: Exercise[], picked: ItemId[], leeches: ItemId[], withGenerate = true, seed = 'c') =>
      buildReviewLesson({
        items: picked,
        lessons: [lessonOf(exercises)],
        lexicon,
        seedOrNow: seed,
        generate: withGenerate ? { learned: allIds, lessonOrder: order } : undefined,
        leeches: new Set(leeches),
      });
    /** A production exercise testing a standalone word/chunk `a` and another item `b` (usually the frame built on `a`). */
    const multiProduction = () => {
      for (const e of reviewable) {
        if (EASY.has(e.kind)) continue;
        const t = testedOf(e);
        const a = t.find(standalone);
        const b = t.find((x) => x !== a);
        if (a && b) return { multi: e, a, b };
      }
      // ENG-02: the course's multi-item production exercises were speak_respond alternatives, which no longer review every
      // item they list. A fixture keeps the case: a dictation of word `a` whose answer is also word `b`'s text tests both.
      const words = [...new Set(reviewable.map(single).filter((x): x is ItemId => !!x && lexicon[x]!.kind === 'word'))];
      const [a, b] = [words[0]!, words[1]!];
      const multi: Exercise = { kind: 'listen_type', audio: a, answers: [lexicon[b]!.text.ar] };
      expect(testedOf(multi)).toEqual([a, b]);
      return { multi, a, b };
    };

    it('swaps a production exercise that only tests the leech for a generated recognition exercise', () => {
      const prod = reviewable.find((e) => ['tile_build', 'type_ar', 'listen_type'].includes(e.kind) && single(e))!;
      expect(prod).toBeDefined();
      const id = single(prod)!;
      const lesson = run([prod], [id], [id]);
      expect(lesson.exercises[0]).toEqual({ kind: 'intro_card', item: id });
      expect(['listen_select', 'translate_select']).toContain(lesson.exercises[1]!.kind);
      expect(testedOf(lesson.exercises[1]!)).toContain(id);
      // ... and the production exercise comes back after it, as the leech's recall (bug hunt 2026-11-29).
      expect(lesson.exercises).toEqual([lesson.exercises[0], lesson.exercises[1], prod]);
      // No generator: the authored exercise stays, with the intro card before it.
      expect(run([prod], [id], [id], false).exercises).toEqual([{ kind: 'intro_card', item: id }, prod]);
    });

    it('gives a leech a recall exercise after its easy start, generated when no authored one exists (bug hunt 2026-11-29)', () => {
      const easy = reviewable.find((e) => EASY.has(e.kind) && single(e) && !reviewable.some((o) => o !== e && !EASY.has(o.kind) && testedOf(o).includes(single(e)!)))!;
      expect(easy).toBeDefined();
      const id = single(easy)!;
      const lesson = run([easy], [id], [id]);
      const real = lesson.exercises.filter((e) => !isIntro(e));
      expect(real[0]).toEqual(easy);
      expect(real).toHaveLength(2);
      expect(kindTraits(real[1]!.kind).evidence).toBe('recall');
      expect(testedOf(real[1]!)).toContain(id);
      // Not a leech: no recall is added.
      expect(run([easy], [id], []).exercises).toEqual([easy]);
    });

    it('moves an authored recognition exercise on the same item up front instead of generating one', () => {
      const byItem = new Map<ItemId, Exercise[]>();
      for (const e of reviewable) {
        const id = single(e);
        if (id) (byItem.get(id) ?? byItem.set(id, []).get(id)!).push(e);
      }
      const pair = [...byItem.entries()].find(([, es]) => es.some((e) => EASY.has(e.kind)) && es.some((e) => !EASY.has(e.kind)));
      expect(pair).toBeDefined();
      const [id, es] = pair!;
      const easy = es.find((e) => EASY.has(e.kind))!;
      const hard = es.find((e) => !EASY.has(e.kind))!;
      let hardFirstWithoutLeech = 0;
      for (let s = 0; s < 20; s++) {
        const lesson = run([easy, hard], [id], [id], true, `m${s}`);
        const real = lesson.exercises.filter((e) => !isIntro(e));
        expect(real).toHaveLength(2);
        expect(real[0]).toBe(easy);
        expect(real[1]).toBe(hard);
        expect(lesson.exercises[0]).toEqual({ kind: 'intro_card', item: id });
        if (run([easy, hard], [id], [], true, `m${s}`).exercises[0] === hard) hardFirstWithoutLeech++;
      }
      expect(hardFirstWithoutLeech).toBeGreaterThan(0);
    });

    it('keeps a multi-item production exercise that is another picked item\'s only one: the recognition exercise goes before it', () => {
      const { multi, a, b } = multiProduction();
      const lesson = run([multi], [a, b], [a]);
      expect(lesson.exercises).toHaveLength(3);
      expect(lesson.exercises[0]).toEqual({ kind: 'intro_card', item: a });
      expect(['listen_select', 'translate_select']).toContain(lesson.exercises[1]!.kind);
      expect(testedOf(lesson.exercises[1]!)).toContain(a);
      expect(lesson.exercises[2]).toBe(multi);
      expect(covers(lesson, b)).toBe(true);
    });

    it('trims surplus second exercises to stay within the cap when it has to insert', () => {
      const { multi, a, b } = multiProduction();
      const byItem = new Map<ItemId, Exercise[]>();
      for (const e of reviewable) {
        const id = single(e);
        if (id && id !== a && id !== b && !['listen_select', 'translate_select'].includes(e.kind)) {
          (byItem.get(id) ?? byItem.set(id, []).get(id)!).push(e);
        }
      }
      const others = [...byItem.entries()].filter(([, es]) => es.length >= 2).slice(0, 13);
      expect(others).toHaveLength(13);
      const exercises = [multi, ...others.flatMap(([, es]) => es.slice(0, 2))];
      const picked = [a, b, ...others.map(([id]) => id)];
      // Without a leech the lesson is exactly at the cap.
      expect(run(exercises, picked, [], true).exercises).toHaveLength(REVIEW_MAX_EXERCISES);
      const lesson = run(exercises, picked, [a]);
      const k = lesson.exercises.findIndex(isIntro);
      expect(lesson.exercises[k]).toEqual({ kind: 'intro_card', item: a });
      expect(['listen_select', 'translate_select']).toContain(lesson.exercises[k + 1]!.kind);
      expect(lesson.exercises.filter((e) => !isIntro(e))).toHaveLength(REVIEW_MAX_EXERCISES);
      expect(lesson.exercises).toContain(multi);
      for (const id of picked) expect(covers(lesson, id), id).toBe(true);
    });
  });
});

// ---- never-introduced items (ADR 0019 §4) -------------------------------------------------------------------------

describe('buildReviewLesson with never-introduced items (more of them than a review has places)', () => {
  // A test-out skipped the lesson of a real `match_pairs`: every item it matches has a card but no intro card yet. Only the
  // first of them is among the 15 picked items; the others are pushed out by 14 more never-introduced items.
  const testedOf = (e: Exercise) => testedItems(e, lexicon);
  const reviewableIds = new Set(wordsAndChunks.filter((i) => !hasBlank(i.id)).map((i) => i.id));
  const pairs = lessons
    .flatMap((l) => l.exercises)
    .find((e) => e.kind === 'match_pairs' && testedOf(e).length >= 4 && testedOf(e).every((t) => reviewableIds.has(t)))!;
  const [first, ...partners] = testedOf(pairs);
  const others = [...reviewableIds].filter((id) => !testedOf(pairs).includes(id)).slice(0, 14);
  const notIntroduced = new Set<ItemId>([first!, ...others, ...partners]);
  const items = [...notIntroduced].slice(0, 15);
  const skipped: Lesson = { id: 'x.l3', type: 'frame', newItems: [...testedOf(pairs)], reviewItems: [], exercises: [pairs] };
  const run = (extra: Partial<ReviewInput>, seed = 'n') =>
    buildReviewLesson({ items, lessons: [skipped], lexicon, seedOrNow: seed, learned: allIds, lessonOrder: order, generate: generateAll(), maxIntroCards: Infinity, ...extra });

  it('has the setup: more than 15 never-introduced items, and the match_pairs partners are not picked', () => {
    expect(notIntroduced.size).toBeGreaterThan(15);
    expect(items).toContain(first);
    for (const p of partners) expect(items).not.toContain(p);
  });

  it('reproduces the bug without `notIntroduced`: treating them only as leeches lets the match_pairs test unpicked partners', () => {
    const taught = new Set([...allIds].filter((id) => !notIntroduced.has(id)));
    const lesson = run({ leeches: notIntroduced, generate: generateAll({ learned: taught }) });
    expect(lesson.exercises).toContainEqual(pairs);
  });

  /** The never-introduced items a generated choice shows as an option (the Arabic of a translate_select, the meaning of a listen_select). */
  const shownOf = (e: Exercise): ItemId[] => {
    const texts = e.kind === 'translate_select' ? e.options.map((o) => o.ar) : e.kind === 'listen_select' ? e.options : [];
    const is = (id: ItemId, t: string) => lexicon[id]!.text.ar === t || lexicon[id]!.he[0] === t;
    // A text that an introduced item also has does not count (two items can share one Arabic text or meaning).
    const shared = (t: string) => [...allIds].some((id) => !notIntroduced.has(id) && is(id, t));
    return [...notIntroduced].filter((id) => texts.some((t) => !shared(t) && is(id, t)));
  };

  for (const seed of ['n', 'n2', 'n3']) {
    it(`no exercise tests or shows a never-introduced item before its intro card (seed ${seed})`, () => {
      const lesson = run({ notIntroduced }, seed);
      expect(lesson.exercises).not.toContainEqual(pairs);
      const introducedHere = new Set<ItemId>();
      for (const e of lesson.exercises) {
        if (isIntro(e)) {
          expect(items).toContain(introItem(e));
          introducedHere.add(introItem(e));
          continue;
        }
        const tested = testedOf(e);
        for (const id of tested) if (notIntroduced.has(id)) expect(introducedHere.has(id), `${id} tested before its intro card (${e.kind})`).toBe(true);
        expect(shownOf(e).filter((id) => !tested.includes(id)), `never-introduced distractor in ${e.kind}`).toEqual([]);
      }
      // Every picked item still gets an exercise (a generated one when its only authored one is blocked).
      for (const id of items) expect(covers(lesson, id), id).toBe(true);
    });
  }

  it('re-teaches at most REVIEW_MAX_INTRO_CARDS of them; the rest are not tested (report 2026-11-12)', () => {
    const lesson = buildReviewLesson({ items, lessons: [skipped], lexicon, seedOrNow: 'n', learned: allIds, lessonOrder: order, generate: generateAll(), notIntroduced });
    const intros = lesson.exercises.filter(isIntro).map(introItem);
    expect([...intros].sort()).toEqual(items.slice(0, REVIEW_MAX_INTRO_CARDS).filter((id) => intros.includes(id)).sort());
    expect(intros.length).toBeLessThanOrEqual(REVIEW_MAX_INTRO_CARDS);
    for (const e of lesson.exercises) {
      if (!isIntro(e)) for (const id of testedOf(e)) if (notIntroduced.has(id)) expect(intros).toContain(id);
    }
  });

  it('with intro cards disabled, none of them is tested', () => {
    const enabledKinds = bundle.course.enabledExerciseKinds.filter((k) => k !== 'intro_card');
    const lesson = run({ notIntroduced, enabledKinds });
    for (const e of lesson.exercises) expect(testedOf(e).filter((id) => notIntroduced.has(id))).toEqual([]);
  });

  it('the match_pairs is usable again when all of its items are picked: each one is introduced before it', () => {
    const lesson = buildReviewLesson({ items: testedOf(pairs), lessons: [skipped], lexicon, seedOrNow: 'p', learned: allIds, lessonOrder: order, notIntroduced, maxIntroCards: Infinity });
    const k = lesson.exercises.findIndex((e) => JSON.stringify(e) === JSON.stringify(pairs));
    expect(k).toBeGreaterThan(0);
    const before = new Set(lesson.exercises.slice(0, k).filter(isIntro).map(introItem));
    for (const id of testedOf(pairs)) expect(before.has(id)).toBe(true);
  });
});

describe('buildReviewLesson with extension lessons (ADR 0035 §3)', () => {
  const word = (id: string, arabic: string, he: string, introducedIn: string): LexiconItem => ({
    id,
    kind: 'word',
    text: { ar: arabic, heTranslit: arabic },
    he: [he],
    audio: [],
    introducedIn,
    reviewStatus: 'draft',
  });
  const lex = Object.fromEntries([word('w.door', 'باب', 'דלת', 'u02.l2'), word('w.receipt', 'وصل', 'קבלה', 'u02.l3')].map((i) => [i.id, i]));
  // On the path وصل is "arrived", a verb form with no item of its own; the extension lesson u02.l3 teaches the receipt.
  const arrived: Exercise = { kind: 'type_ar', promptHe: 'הגיע', answers: ['وصل'] };
  const doorAndArrived: Exercise = {
    kind: 'match_pairs',
    pairs: [
      { ar: { ar: 'باب', heTranslit: 'בַּאבּ' }, he: 'דלת' },
      { ar: { ar: 'وصل', heTranslit: 'וִצֵל' }, he: 'הגיע' },
    ],
  };
  const receipt: Exercise = { kind: 'type_ar', promptHe: 'קבלה', answers: ['وصل'] };
  const pathLesson: Lesson = { id: 'u02.l2', type: 'frame', newItems: ['w.door'], reviewItems: [], exercises: [arrived, doorAndArrived] };
  const extraLesson: Lesson = { id: 'u02.l3', type: 'intro', newItems: ['w.receipt'], reviewItems: [], exercises: [{ kind: 'intro_card', item: 'w.receipt' }, receipt] };
  const review = (items: ItemId[], learned: ItemId[]) =>
    buildReviewLesson({
      items,
      lessons: [pathLesson, extraLesson],
      lexicon: lex,
      seedOrNow: 's',
      learned: new Set(learned),
      lessonOrder: ['u02.l1', 'u02.l2'],
      extraLessons: ['u02.l3'],
    });

  it('reviews an extension word with the exercises of its extension lesson, never with a path homograph', () => {
    expect(review(['w.receipt'], ['w.door', 'w.receipt']).exercises).toEqual([receipt]);
  });

  it('keeps a path exercise that holds the homograph for a learner who never learned the extension word', () => {
    expect(review(['w.door'], ['w.door']).exercises).toEqual([doorAndArrived]);
  });
});
