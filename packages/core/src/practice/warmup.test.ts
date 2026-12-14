import { describe, expect, it } from 'vitest';
import { lessonOrder } from '@app/content-schema';
import type { CourseBundle, Exercise, Gender, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { advance, correctAnswerFor, createSession, current, finishSession, isFinished, isGraded, submit, testedItems } from '../engine';
import { newCard, pickPracticeItems, type ItemState } from '../srs';
import { WARMUP_MAX_EXERCISES, generateItemExercise, pickWarmup, type PickWarmupInput } from './index';

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const order = lessonOrder(bundle);
const u01 = bundle.units.filter((u) => u.id === 'u01').flatMap((u) => u.lessonsData);
const played: Lesson[] = u01.slice(0, 4);
const learnedIds = [...new Set(played.flatMap((l) => l.newItems))];
const learned = new Set<ItemId>(learnedIds);

const now = new Date('2026-06-10T08:00:00Z');
const DAY = 86_400_000;

/** A card last reviewed `ago` days before `now` that came due `overdue` days before `now` (overdue < 0: due in the future). */
function card(itemId: string, opts: { ago?: number; overdue?: number; stability?: number; lapses?: number } = {}): ItemState {
  const { ago = 10, overdue = 5, stability = 2, lapses = 0 } = opts;
  const last = new Date(now.getTime() - ago * DAY);
  return {
    itemId,
    card: {
      ...newCard(last),
      state: 2,
      stability,
      reps: 4,
      lapses,
      last_review: last.toISOString(),
      due: new Date(now.getTime() - overdue * DAY).toISOString(),
    },
  };
}

/** Words and chunks a generated exercise can be built for, given what the learner has learned. */
const generatable = learnedIds.filter(
  (id) => generateItemExercise({ itemId: id, lexicon, learned, seed: 's', lessonOrder: order }) !== undefined,
);

const base = (states: ItemState[], over: Partial<PickWarmupInput> = {}): PickWarmupInput => ({
  states,
  now,
  importanceOf: () => 3,
  lessons: played,
  lexicon,
  learned,
  lessonOrder: order,
  seed: 'u01.l5|2026-06-10',
  ...over,
});

describe('pickWarmup', () => {
  it('has enough real content to test with', () => {
    expect(generatable.length).toBeGreaterThanOrEqual(6);
    expect(WARMUP_MAX_EXERCISES).toBe(3);
  });

  it('returns [] when nothing is due (and with no states)', () => {
    const future = learnedIds.map((id) => card(id, { ago: 1, overdue: -20, stability: 30 }));
    expect(pickWarmup(base(future))).toEqual([]);
    expect(pickWarmup(base([]))).toEqual([]);
  });

  it('returns at most 3 exercises by default, each testing one of the top due items', () => {
    const states = learnedIds.map((id, i) => card(id, { overdue: 1 + (i % 7) }));
    const out = pickWarmup(base(states));
    expect(out.length).toBeGreaterThan(0);
    expect(out.length).toBeLessThanOrEqual(3);
    const picked = pickPracticeItems(states, now, 3, { importanceOf: () => 3 }).map((s) => s.itemId);
    for (const e of out) {
      expect(testedItems(e, lexicon).some((t) => picked.includes(t))).toBe(true);
      expect(['intro_card', 'grammar_tip', 'tip_card', 'dialogue', 'story']).not.toContain(e.kind);
    }
  });

  it('honours max (also 0, 1 and above the practice cap of 15)', () => {
    const states = generatable.map((id) => card(id));
    expect(pickWarmup(base(states, { max: 0 }))).toEqual([]);
    expect(pickWarmup(base(states, { max: 1 }))).toHaveLength(1);
    expect(pickWarmup(base(states, { max: 2 })).length).toBeLessThanOrEqual(2);
    const many = states.concat(learnedIds.filter((id) => !generatable.includes(id)).map((id) => card(id)));
    expect(pickWarmup(base(many, { max: 99 })).length).toBeLessThanOrEqual(15);
  });

  it('prefers the everyday words: a due tier-1 item beats an equally overdue tier-5 item', () => {
    const [a, b] = generatable as [string, string];
    const tiers: Record<string, 1 | 5> = { [a]: 5, [b]: 1 };
    const states = [card(a), card(b)];
    for (const seed of ['x1', 'x2', 'x3', 'x4']) {
      // No authored exercise: the generated one names the item it is about.
      const out = pickWarmup(base(states, { lessons: [], max: 1, seed, importanceOf: (id) => tiers[id] ?? 3 }));
      expect(out).toHaveLength(1);
      expect(testedItems(out[0]!, lexicon), seed).toContain(b);
      expect(testedItems(out[0]!, lexicon), seed).not.toContain(a);
    }
  });

  it('ADR 0012 §4: an item never graded since its intro joins once 3 lessons were completed after it; a mastered one never', () => {
    const [a, b] = generatable as [string, string];
    const fresh = card(a, { ago: 1, overdue: -2, stability: 3 });
    fresh.card.reps = 1;
    const known = card(b, { ago: 5, overdue: -40, stability: 60 });
    known.card.reps = 8;
    const lessons = (n: number) => Array.from({ length: n }, (_, i) => new Date(now.getTime() - DAY + (i + 1) * 3_600_000).toISOString());
    const pick = (n?: number) => pickWarmup(base([fresh, known], { lessons: [], lessonCompletedAt: n === undefined ? undefined : lessons(n) }));
    expect(pick()).toEqual([]);
    expect(pick(2)).toEqual([]);
    const out = pick(3);
    expect(out).toHaveLength(1);
    expect(testedItems(out[0]!, lexicon)).toContain(a);
    // The mastered item is picked again once it is due.
    const due = { ...known, card: { ...known.card, due: now.toISOString() } };
    expect(pickWarmup(base([due], { lessons: [] }))).toHaveLength(1);
  });

  it('uses one generated exercise per item when no played lesson tests it', () => {
    const picks = generatable.slice(0, 3);
    const out = pickWarmup(base(picks.map((id) => card(id)), { lessons: [] }));
    expect(out).toHaveLength(3);
    for (const e of out) expect(['listen_select', 'translate_select', 'type_translit']).toContain(e.kind);
    const covered = out.flatMap((e) => testedItems(e, lexicon));
    for (const id of picks) expect(covered, id).toContain(id);
  });

  it('ADR 0017 §7: a strong generated warm-up is said, or typed as type_ar (recall, not type_translit) when speaking is off', () => {
    const states = generatable.slice(0, 3).map((id) => card(id, { stability: 30, overdue: 5 }));
    const spoken = pickWarmup(base(states, { lessons: [] }));
    expect(spoken.length).toBeGreaterThan(0);
    for (const e of spoken) expect(e.kind).toBe('say_he_to_ar');
    const silent = pickWarmup(base(states, { lessons: [], skipSpeaking: true }));
    expect(silent.length).toBe(spoken.length);
    for (const e of silent) expect(e.kind).toBe('type_ar');
  });

  it('draws authored exercises from the played lessons only, falling back to generated ones', () => {
    const playedExercises = new Set<unknown>(played.flatMap((l) => l.exercises));
    const states = generatable.slice(0, 3).map((id) => card(id));
    const out = pickWarmup(base(states));
    expect(out.length).toBeGreaterThan(0);
    // Every exercise is either one of the played lessons' own or a freshly generated one (never from another lesson).
    const others = new Set<unknown>(bundle.units.flatMap((u) => u.lessonsData).filter((l) => !played.includes(l)).flatMap((l) => l.exercises));
    for (const e of out) expect(others.has(e)).toBe(false);
    expect(out.some((e) => playedExercises.has(e))).toBe(true);
  });

  it('never adds intro cards, even for a leech', () => {
    const [a, b, c] = generatable as [string, string, string];
    const states = [card(a, { lapses: 7 }), card(b, { lapses: 5 }), card(c)];
    for (const lessons of [played, []]) {
      const out = pickWarmup(base(states, { lessons }));
      expect(out.length).toBeGreaterThan(0);
      expect(out.some((e) => e.kind === 'intro_card')).toBe(false);
    }
  });

  it('respects enabledKinds', () => {
    const states = generatable.slice(0, 3).map((id) => card(id));
    const out = pickWarmup(base(states, { lessons: [], enabledKinds: ['translate_select'] }));
    expect(out.length).toBeGreaterThan(0);
    for (const e of out) expect(e.kind).toBe('translate_select');
    expect(pickWarmup(base(states, { lessons: [], enabledKinds: ['dialogue'] }))).toEqual([]);
  });

  it('is deterministic for a seed, varies across seeds, and leaves its input alone', () => {
    const states = generatable.map((id) => card(id));
    const before = JSON.stringify(states);
    const a = pickWarmup(base(states, { seed: 'a' }));
    expect(pickWarmup(base(states, { seed: 'a' }))).toEqual(a);
    const variants = new Set(['b', 'c', 'd', 'e', 'f', 'g'].map((seed) => JSON.stringify(pickWarmup(base(states, { seed })))));
    variants.add(JSON.stringify(a));
    expect(variants.size).toBeGreaterThan(1);
    expect(JSON.stringify(states)).toBe(before);
  });

  for (const g of ['m', 'f'] as const) {
    it(`feeds createSession: warm-up first, completable, graded through the normal outcomes (${g})`, () => {
      const lesson = bundle.units.flatMap((u) => u.lessonsData).find((l) => !played.includes(l) && l.id === u01[4]!.id)!;
      const states = generatable.slice(0, 3).map((id) => card(id));
      const warmup = pickWarmup(base(states));
      expect(warmup.length).toBeGreaterThan(0);
      const ctx = { addressGender: g as Gender, lexicon };
      let s = createSession(lesson, { skipSpeaking: false, skipListening: false }, { warmup });
      expect(s.exercises.slice(0, warmup.length).map((x) => x.exercise)).toEqual(warmup);
      while (!isFinished(s)) {
        const cur = current(s)!;
        if (isGraded(cur.exercise)) {
          const r = submit(s, correctAnswerFor(cur.exercise, ctx), ctx);
          expect(r.result.verdict, `${cur.exercise.kind}`).not.toBe('wrong');
          s = r.state;
        }
        s = advance(s);
      }
      const summary = finishSession(s, lesson);
      expect(summary.accuracy).toBe(1);
      expect(summary.warmupItems).toBeDefined();
      const grades = new Map(summary.itemGrades.map((x) => [x.itemId, x.grade]));
      // A right warm-up answer grades `good` (recall) or `hard` (recognition only, ADR 0019 §3), never `again` or nothing.
      for (const id of summary.warmupItems!) expect(['good', 'hard']).toContain(grades.get(id));
    });
  }
});

describe('pickWarmup with never-introduced items (ADR 0019 §4)', () => {
  // The items of the last played lesson have cards but no intro card (a test-out skipped it): the warm-up shows no intro
  // card, so it never tests one (not even inside another item's authored match_pairs) and never offers one as an option.
  const notIntroduced = new Set<ItemId>(
    played[played.length - 1]!.newItems.filter((id) => !played.slice(0, -1).some((l) => l.newItems.includes(id))),
  );
  const states = learnedIds.map((id, i) => card(id, { overdue: 1 + (i % 7) }));
  const isText = (id: ItemId, t: string) => lexicon[id]!.text.ar === t || lexicon[id]!.he[0] === t;
  // A text that an introduced item also has does not count (two items can share one Arabic text or meaning).
  const shared = (t: string) => learnedIds.some((o) => !notIntroduced.has(o) && isText(o, t));

  it('has the setup', () => {
    expect(notIntroduced.size).toBeGreaterThan(0);
  });

  for (const seed of ['a', 'b', 'c', 'd']) {
    it(`never tests or shows one (seed ${seed})`, () => {
      const out = pickWarmup(base(states, { notIntroduced, max: 8, seed }));
      expect(out.length).toBeGreaterThan(0);
      for (const e of out) {
        expect(e.kind).not.toBe('intro_card');
        expect(testedItems(e, lexicon).filter((id) => notIntroduced.has(id))).toEqual([]);
        if (e.kind !== 'translate_select' && e.kind !== 'listen_select') continue;
        // An authored exercise of a played lesson may show any option it wrote; only generated ones are checked.
        if (played.some((l) => l.exercises.some((x) => JSON.stringify(x) === JSON.stringify(e)))) continue;
        const texts: string[] = e.kind === 'translate_select' ? e.options.map((o) => o.ar) : e.options;
        for (const id of notIntroduced) expect(texts.filter((t) => isText(id, t) && !shared(t)), `${id} offered as an option`).toEqual([]);
      }
    });
  }
});

describe('pickWarmup with extension lessons (ADR 0035 §3)', () => {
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
  // On the path وصل is "arrived" (no item of its own); the extension lesson u02.l3, which teaches the receipt, has only its card.
  const arrived: Exercise = { kind: 'type_ar', promptHe: 'הגיע', answers: ['وصل'] };
  const pathLesson: Lesson = { id: 'u02.l2', type: 'frame', newItems: ['w.door'], reviewItems: [], exercises: [arrived] };
  const extraLesson: Lesson = { id: 'u02.l3', type: 'intro', newItems: ['w.receipt'], reviewItems: [], exercises: [{ kind: 'intro_card', item: 'w.receipt' }] };

  it('never warms up a due extension word with a path homograph', () => {
    const out = pickWarmup(
      base([card('w.receipt')], {
        lessons: [pathLesson, extraLesson],
        lexicon: lex,
        learned: new Set(['w.door', 'w.receipt']),
        lessonOrder: ['u02.l1', 'u02.l2'],
        extraLessons: ['u02.l3'],
      }),
    );
    expect(out).not.toContainEqual(arrived);
  });
});
