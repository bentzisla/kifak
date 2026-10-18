import { describe, expect, it } from 'vitest';
import { Exercise as ExerciseSchema, lessonOrder } from '@app/content-schema';
import type { CourseBundle, Exercise, Gender, ItemId, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { normalizeArabic } from '../answer-match';
import { allForms, checkAnswer, correctAnswerFor, testedItems } from '../engine/answers';
import { sayHeToArAsTypeAr } from '../engine/say-he-to-ar';
import {
  GENERATE_DISTRACTOR_WINDOW,
  GENERATE_MIN_DISTRACTORS,
  GENERATE_PRODUCTION_STABILITY_DAYS,
  generateItemExercise,
  pickDistractors,
} from './generate';

const bundle = course as unknown as CourseBundle;
const lexicon = bundle.lexicon;
const order = lessonOrder(bundle);
const allItems = Object.values(lexicon);
const allIds = new Set(allItems.map((i) => i.id));
const wordsAndChunks = allItems.filter((i) => i.kind === 'word' || i.kind === 'chunk');
const hasBlank = (i: LexiconItem) => allForms(i.text).some((f) => f.ar.includes('___'));
/** The only documented reasons for `undefined` with everything learned: a blank in the Arabic (frames/grammar are not word/chunk). */
const undefinedWhenAllLearned = (i: LexiconItem) => hasBlank(i);

const GENDERS: Gender[] = ['m', 'f'];

/** Test-side copies of the distinctness rules, written independently of generate.ts. */
const heNorm = (s: string) => s.replace(/[֑-ׇ]/g, '').replace(/[^\p{L}\p{N}\s]/gu, ' ').replace(/\s+/g, ' ').trim();
const formsCache = new Map<string, Set<string>>();
const heCache = new Map<string, Set<string>>();
const arForms = (i: LexiconItem) =>
  formsCache.get(i.id) ?? formsCache.set(i.id, new Set(allForms(i.text).map((f) => normalizeArabic(f.ar)))).get(i.id)!;
const heAll = (i: LexiconItem) => heCache.get(i.id) ?? heCache.set(i.id, new Set(i.he.map(heNorm))).get(i.id)!;
const keyCache = new Map<string, string>();
const heKey = (i: LexiconItem) => keyCache.get(i.id) ?? keyCache.set(i.id, heNorm(i.he[0]!)).get(i.id)!;
const sameMeaning = (a: LexiconItem, b: LexiconItem) => heAll(a).has(heKey(b)) || heAll(b).has(heKey(a));
const sharesArabic = (a: LexiconItem, b: LexiconItem) => [...arForms(a)].some((f) => arForms(b).has(f));
const sameClass = (a: LexiconItem, b: LexiconItem) => a.kind === b.kind && (!a.pos || !b.pos || a.pos === b.pos);

function expectChecks(ex: Exercise): void {
  expect(ExerciseSchema.safeParse(ex).success).toBe(true);
  expect(ex).not.toHaveProperty('explainHe');
  for (const g of GENDERS) {
    const ctx = { addressGender: g, lexicon };
    expect(checkAnswer(ex, correctAnswerFor(ex, ctx), ctx).verdict).toBe('correct');
  }
}

const gen = (itemId: ItemId, extra: Partial<Parameters<typeof generateItemExercise>[0]> = {}) =>
  generateItemExercise({ itemId, lexicon, learned: allIds, seed: 'seed-1', ...extra });

describe('generateItemExercise on the real course (everything learned)', () => {
  for (const stability of [1, 30]) {
    describe(`stability ${stability}`, () => {
      const results = wordsAndChunks.map((item) => ({ item, ex: gen(item.id, { stability, lessonOrder: order }) }));

      it('returns undefined only for items with a blank, and for fewer than 5% of words/chunks', () => {
        const undef = results.filter((r) => !r.ex);
        for (const r of undef) expect(undefinedWhenAllLearned(r.item), r.item.id).toBe(true);
        expect(undef.length).toBeLessThan(wordsAndChunks.length * 0.05);
        // Everything else is generated: the blank chunks are the only exclusions.
        expect(undef.length).toBe(wordsAndChunks.filter(hasBlank).length);
      });

      it('every generated exercise is valid, has no explainHe, and its authored answer checks as correct for m and f', () => {
        for (const { item, ex } of results) {
          if (!ex) continue;
          expectChecks(ex);
          // Per-item grading finds the item the exercise was made for.
          expect(testedItems(ex, lexicon), item.id).toContain(item.id);
        }
      });

      it('uses only the expected kind and recombines existing lexicon strings', () => {
        for (const { item, ex } of results) {
          if (!ex) continue;
          if (stability >= GENERATE_PRODUCTION_STABILITY_DAYS) {
            expect(ex.kind).toBe('say_he_to_ar');
          } else {
            expect(['listen_select', 'translate_select']).toContain(ex.kind);
          }
          if (ex.kind === 'say_he_to_ar') {
            // ADR 0017 §7: only `he[0]` and `text` values are recombined; alsoAccept are other learned items with the same Hebrew.
            expect(ex.promptHe).toBe(item.he[0]);
            expect(ex.target).toBe(item.text);
            const forms = wordsAndChunks.flatMap((i) => allForms(i.text));
            for (const a of ex.alsoAccept ?? []) expect(forms).toContainEqual(a);
            expect(ex.alsoAccept ?? []).not.toContainEqual(item.text);
          } else if (ex.kind === 'listen_select') {
            expect(ex.prompt).toBe(item.id);
            expect(ex.options).toHaveLength(4);
            expect(ex.options[ex.answer]).toBe(item.he[0]);
            const he0s = new Set(wordsAndChunks.map((i) => i.he[0]));
            for (const o of ex.options) expect(he0s.has(o)).toBe(true);
            expect(new Set(ex.options).size).toBe(4);
          } else if (ex.kind === 'translate_select') {
            expect(ex.promptHe).toBe(item.he[0]);
            expect(ex.options).toHaveLength(4);
            expect(ex.options[ex.answer]).toEqual(item.text);
            const texts = wordsAndChunks.map((i) => i.text);
            for (const o of ex.options) expect(texts).toContainEqual(o);
          }
        }
      });
    });
  }

  it('alternates listen_select and translate_select by seed for weak items', () => {
    const kinds = new Set<string>();
    for (let s = 0; s < 20; s++) kinds.add(gen('w.ismi', { stability: 1, seed: `s${s}` })!.kind);
    expect([...kinds].sort()).toEqual(['listen_select', 'translate_select']);
    const items = wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 60);
    const perItem = items.map((i) => gen(i.id, { stability: 2 })!.kind);
    expect(new Set(perItem).size).toBe(2);
  });

  it('treats an unknown stability as weak and 7 days as the production boundary', () => {
    expect(['listen_select', 'translate_select']).toContain(gen('w.ismi')!.kind);
    expect(['listen_select', 'translate_select']).toContain(gen('w.ismi', { stability: 6.99 })!.kind);
    expect(gen('w.ismi', { stability: GENERATE_PRODUCTION_STABILITY_DAYS })!.kind).toBe('say_he_to_ar');
    expect(gen('w.ismi', { stability: 365 })!.kind).toBe('say_he_to_ar');
  });

  it('asks a strong item as type_ar (the say_he_to_ar, typed) when speaking is off (ADR 0017 §7)', () => {
    for (const item of wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 80)) {
      const ex = gen(item.id, { stability: 30, skipSpeaking: true })!;
      expect(ex.kind).toBe('type_ar');
      const say = gen(item.id, { stability: 30 })!;
      if (say.kind !== 'say_he_to_ar') throw new Error('expected say_he_to_ar');
      // Exactly what the engine makes of the spoken exercise.
      expect(ex).toEqual(sayHeToArAsTypeAr(say));
      if (ex.kind === 'type_ar') {
        expect(ex.promptHe).toBe(item.he[0]);
        expect(ex.answers).toContain(item.text.ar);
      }
      expectChecks(ex);
      // A weak item is a select either way.
      expect(['listen_select', 'translate_select']).toContain(gen(item.id, { stability: 1, skipSpeaking: true })!.kind);
    }
    // With say_he_to_ar not enabled by the course, a strong item falls back to typing its transliteration, speaking or not.
    expect(gen('w.ismi', { stability: 30, enabledKinds: ['type_translit'] })!.kind).toBe('type_translit');
    expect(gen('w.ismi', { stability: 30, skipSpeaking: true, enabledKinds: ['type_translit'] })!.kind).toBe('type_translit');
    // With speaking off, type_ar must be enabled too; otherwise it falls back to type_translit.
    expect(gen('w.ismi', { stability: 30, skipSpeaking: true, enabledKinds: ['say_he_to_ar', 'type_translit'] })!.kind).toBe('type_translit');
    expect(gen('w.ismi', { stability: 30, skipSpeaking: true, enabledKinds: ['say_he_to_ar', 'type_ar'] })!.kind).toBe('type_ar');
  });

  it('say_he_to_ar: he[0] with its parentheses is the prompt, learned items with the same Hebrew are also accepted (ADR 0017 §7)', () => {
    const lex: Record<string, LexiconItem> = {
      'w.a': { ...lexicon['w.ismi']!, id: 'w.a', he: ['בבקשה (בקשה מנומסת)'], text: { ar: 'لو سمحت', heTranslit: 'לוּ סַמַחְתּ' } },
      'w.b': { ...lexicon['w.ismi']!, id: 'w.b', he: ['תודה', 'בבקשה (בקשה מנומסת)'], text: { ar: 'تكرم', heTranslit: 'תִּכְּרַם' } },
      'w.c': { ...lexicon['w.ismi']!, id: 'w.c', he: ['תודה'], text: { ar: 'شكرا', heTranslit: 'שוּכְּרַן' } },
    };
    const ex = generateItemExercise({ itemId: 'w.a', lexicon: lex, learned: new Set(['w.a', 'w.b', 'w.c']), seed: 's', stability: 20 })!;
    expect(ex).toEqual({
      kind: 'say_he_to_ar',
      promptHe: 'בבקשה (בקשה מנומסת)',
      target: lex['w.a']!.text,
      alsoAccept: [lex['w.b']!.text],
    });
    // An item the learner has not learned is not an accepted answer; with none, there is no alsoAccept at all.
    const alone = generateItemExercise({ itemId: 'w.a', lexicon: lex, learned: new Set(['w.a']), seed: 's', stability: 20 })!;
    expect(alone).toEqual({ kind: 'say_he_to_ar', promptHe: 'בבקשה (בקשה מנומסת)', target: lex['w.a']!.text });
    // The other item's Arabic is a correct spoken answer.
    const ctx = { addressGender: 'm' as const, lexicon: lex };
    expect(checkAnswer(ex, { kind: 'stt', transcript: 'تكرم' }, ctx).verdict).toBe('correct');
  });

  it('recognitionOnly forces a select exercise whatever the stability', () => {
    for (const item of wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 80)) {
      const ex = gen(item.id, { stability: 90, recognitionOnly: true })!;
      expect(['listen_select', 'translate_select']).toContain(ex.kind);
    }
  });

  it('respects enabledKinds', () => {
    expect(gen('w.ismi', { stability: 1, enabledKinds: ['type_translit'] })).toBeUndefined();
    expect(gen('w.ismi', { stability: 30, enabledKinds: ['listen_select'] })).toBeUndefined();
    for (let s = 0; s < 10; s++) {
      expect(gen('w.ismi', { stability: 1, seed: `s${s}`, enabledKinds: ['translate_select'] })!.kind).toBe('translate_select');
      expect(gen('w.ismi', { stability: 1, seed: `s${s}`, enabledKinds: ['listen_select'] })!.kind).toBe('listen_select');
    }
  });

  it('is undefined for frames, grammar, chunks with a blank and unknown ids', () => {
    const frame = allItems.find((i) => i.kind === 'frame')!;
    const grammar = allItems.find((i) => i.kind === 'grammar')!;
    for (const stability of [1, 30]) {
      expect(gen(frame.id, { stability })).toBeUndefined();
      expect(gen(grammar.id, { stability })).toBeUndefined();
      expect(gen('c.ma_biddi', { stability })).toBeUndefined();
      expect(gen('w.does_not_exist', { stability })).toBeUndefined();
    }
  });

  it('handles gendered chunks: both forms accepted when saying it, variants accepted when typing, byGender kept in the options', () => {
    const gendered = wordsAndChunks.filter((i) => i.text.byGender && !hasBlank(i));
    expect(gendered.length).toBeGreaterThan(20);
    for (const item of gendered) {
      // An item with gender forms is said in either form: the bare Hebrew does not say whom the learner addresses.
      const saying = gen(item.id, { stability: 30 })!;
      if (saying.kind !== 'say_he_to_ar') throw new Error('expected say_he_to_ar');
      expect(saying.target).toEqual(item.text);
      for (const g of GENDERS) {
        const ctx = { addressGender: g, lexicon };
        for (const other of GENDERS) {
          const form = item.text.byGender![other]!.ar;
          expect(checkAnswer(saying, { kind: 'stt', transcript: form }, ctx).verdict, `${item.id} ${g} says ${other}`).toBe('correct');
        }
      }
      const typing = gen(item.id, { stability: 30, skipSpeaking: true })!;
      if (typing.kind !== 'type_ar') throw new Error('expected type_ar');
      // Typing the Arabic of the learner's own gender, or just one gender's transliteration, is correct.
      for (const g of GENDERS) {
        const ctx = { addressGender: g, lexicon };
        const own = item.text.byGender![g]!;
        expect(checkAnswer(typing, { kind: 'typed', mode: 'ar', text: own.ar }, ctx).verdict, `${item.id} ${g} types ar`).toBe('correct');
        expect(checkAnswer(typing, { kind: 'typed', mode: 'translit', text: own.heTranslit }, ctx).verdict, `${item.id} ${g} types translit`).toBe('correct');
      }
      const select = gen(item.id, { stability: 1, recognitionOnly: true, seed: 'g' });
      if (select?.kind === 'translate_select') expect(select.options[select.answer]!.byGender).toEqual(item.text.byGender);
    }
  });
});

describe('distractors', () => {
  const learnedUpTo = (lessonIndex: number) =>
    new Set(allItems.filter((i) => order.indexOf(i.introducedIn) <= lessonIndex).map((i) => i.id));
  const learnedSets: Record<string, ReadonlySet<ItemId>> = {
    all: allIds,
    'first 4 lessons': learnedUpTo(3),
    'first 12 lessons': learnedUpTo(11),
    'half of the course': learnedUpTo(Math.floor(order.length / 2)),
  };

  for (const [name, learned] of Object.entries(learnedSets)) {
    it(`obey the rules for every item (${name})`, () => {
      let checked = 0;
      for (const target of wordsAndChunks.filter((i) => !hasBlank(i))) {
        const ids = pickDistractors({ itemId: target.id, lexicon, learned, seed: 'd1', lessonOrder: order });
        expect(ids.length).toBeLessThanOrEqual(3);
        expect(new Set(ids).size).toBe(ids.length);
        for (const id of ids) {
          const d = lexicon[id]!;
          expect(learned.has(id), `${target.id} -> ${id} learned`).toBe(true);
          expect(['word', 'chunk']).toContain(d.kind);
          expect(hasBlank(d)).toBe(false);
          expect(id).not.toBe(target.id);
          expect(sameMeaning(target, d), `${target.id} vs ${id} meaning`).toBe(false);
          expect(sharesArabic(target, d), `${target.id} vs ${id} arabic`).toBe(false);
        }
        // Also distinct from each other.
        for (let a = 0; a < ids.length; a++) {
          for (let b = a + 1; b < ids.length; b++) {
            expect(sameMeaning(lexicon[ids[a]!]!, lexicon[ids[b]!]!)).toBe(false);
            expect(sharesArabic(lexicon[ids[a]!]!, lexicon[ids[b]!]!)).toBe(false);
          }
        }
        // Same kind (and pos) whenever enough of those exist; otherwise every one of them is used and the rest is filled in.
        const pool = [...learned]
          .map((id) => lexicon[id]!)
          .filter((d) => d.id !== target.id && ['word', 'chunk'].includes(d.kind) && !hasBlank(d) && !sameMeaning(target, d) && !sharesArabic(target, d));
        const same = pool.filter((d) => sameClass(target, d));
        const distinctSame: LexiconItem[] = [];
        for (const d of same) if (distinctSame.every((k) => !sameMeaning(k, d) && !sharesArabic(k, d))) distinctSame.push(d);
        if (distinctSame.length >= 3) {
          for (const id of ids) expect(sameClass(target, lexicon[id]!), `${target.id} -> ${id} class`).toBe(true);
        } else {
          for (const d of distinctSame) expect(ids, `${target.id} keeps ${d.id}`).toContain(d.id);
        }
        // Recognition is generated exactly when there are enough distractors.
        const ex = generateItemExercise({ itemId: target.id, lexicon, learned, seed: 'd1', stability: 1, lessonOrder: order });
        expect(ex !== undefined).toBe(ids.length >= GENERATE_MIN_DISTRACTORS);
        if (ex) expectChecks(ex);
        checked++;
      }
      expect(checked).toBeGreaterThan(300);
    });
  }

  it('prefers items introduced near the target, but varies across seeds', () => {
    const learned = allIds;
    const posOf = (i: LexiconItem) => order.indexOf(i.introducedIn);
    let varied = 0;
    for (const target of wordsAndChunks.filter((i) => !hasBlank(i)).slice(0, 120)) {
      const near = [...learned]
        .map((id) => lexicon[id]!)
        .filter((d) => d.id !== target.id && ['word', 'chunk'].includes(d.kind) && !hasBlank(d) && sameClass(target, d) && !sameMeaning(target, d) && !sharesArabic(target, d))
        .sort((a, b) => Math.abs(posOf(a) - posOf(target)) - Math.abs(posOf(b) - posOf(target)));
      // The window is taken after dropping clashing candidates, so allow it some slack beyond the plain nearest 9.
      const limit = Math.abs(posOf(near[Math.min(near.length, GENERATE_DISTRACTOR_WINDOW + 4) - 1]!) - posOf(target));
      const seen = new Set<string>();
      for (let s = 0; s < 6; s++) {
        const ids = pickDistractors({ itemId: target.id, lexicon, learned, seed: `n${s}`, lessonOrder: order });
        for (const id of ids) {
          expect(Math.abs(posOf(lexicon[id]!) - posOf(target)), `${target.id} -> ${id}`).toBeLessThanOrEqual(limit);
        }
        seen.add(ids.join(','));
      }
      if (seen.size > 1) varied++;
    }
    expect(varied).toBeGreaterThan(40);
  });

  it('falls back to lexicon order without a lessonOrder', () => {
    const target = lexicon['w.ismi']!;
    const idx = (id: string) => allItems.findIndex((i) => i.id === id);
    const ids = pickDistractors({ itemId: target.id, lexicon, learned: allIds, seed: 'x' });
    expect(ids).toHaveLength(3);
    // Lexicon neighbours: all within a few dozen places (the lexicon has ~450 items).
    for (const id of ids) expect(Math.abs(idx(id) - idx(target.id))).toBeLessThan(60);
  });

  it('falls back to any learned word/chunk when too few share the kind, and stops below 2', () => {
    // A controlled lexicon (independent of the course size): one chunk and plenty of words, so nothing else shares its kind.
    const lone = wordsAndChunks.find((i) => i.kind === 'chunk' && !hasBlank(i))!;
    const words = wordsAndChunks.filter((i) => i.kind === 'word' && !hasBlank(i) && !sameMeaning(lone, i) && !sharesArabic(lone, i)).slice(0, 30);
    const small: Record<string, LexiconItem> = Object.fromEntries([lone, ...words].map((i) => [i.id, i]));
    const ids = pickDistractors({ itemId: lone.id, lexicon: small, learned: new Set(Object.keys(small)), seed: 'f', lessonOrder: order });
    expect(ids).toHaveLength(3);
    for (const id of ids) expect(sameClass(lone, small[id]!)).toBe(false);

    const others = wordsAndChunks.filter((i) => i.id !== 'w.ismi' && !hasBlank(i));
    const base = (n: number) => new Set(['w.ismi', ...others.slice(0, n).map((i) => i.id)]);
    expect(pickDistractors({ itemId: 'w.ismi', lexicon, learned: base(0), seed: 'f' })).toEqual([]);
    expect(generateItemExercise({ itemId: 'w.ismi', lexicon, learned: base(1), seed: 'f', stability: 1 })).toBeUndefined();
    // With two, a three-option exercise is generated; it is still valid.
    const three = generateItemExercise({ itemId: 'w.ismi', lexicon, learned: base(2), seed: 'f', stability: 1 })!;
    expect((three as { options: unknown[] }).options).toHaveLength(3);
    expectChecks(three);
    // Production needs no distractors.
    const typing = generateItemExercise({ itemId: 'w.ismi', lexicon, learned: new Set(), seed: 'f', stability: 30 })!;
    expect(typing.kind).toBe('say_he_to_ar');
    expectChecks(typing);
  });

  it('never uses a distractor that has the same meaning (the duplicate "ברוך השם" chunks)', () => {
    const a = lexicon['c.mashallah']!;
    const b = lexicon['c.alhamdulillah']!;
    expect(a.he[0]).toBe(b.he[0]);
    for (let s = 0; s < 20; s++) {
      expect(pickDistractors({ itemId: a.id, lexicon, learned: allIds, seed: `s${s}`, lessonOrder: order })).not.toContain(b.id);
      expect(pickDistractors({ itemId: b.id, lexicon, learned: allIds, seed: `s${s}`, lessonOrder: order })).not.toContain(a.id);
    }
  });
});

describe('determinism', () => {
  it('is the same for the same input and does not modify it', () => {
    const learned = new Set(allIds);
    const snapshot = JSON.stringify(lexicon['c.shu_ismak']);
    for (const item of wordsAndChunks) {
      for (const stability of [1, 30]) {
        const input = { itemId: item.id, lexicon, learned, seed: 'det', stability, lessonOrder: order };
        expect(generateItemExercise(input)).toEqual(generateItemExercise({ ...input, lessonOrder: [...order] }));
      }
    }
    expect(JSON.stringify(lexicon['c.shu_ismak'])).toBe(snapshot);
    expect(learned.size).toBe(allIds.size);
  });

  it('does not depend on the order the learned set was built in', () => {
    const forward = new Set(allItems.map((i) => i.id));
    const backward = new Set([...allItems].reverse().map((i) => i.id));
    for (const item of wordsAndChunks.slice(0, 100)) {
      const a = generateItemExercise({ itemId: item.id, lexicon, learned: forward, seed: 'o', stability: 1, lessonOrder: order });
      const b = generateItemExercise({ itemId: item.id, lexicon, learned: backward, seed: 'o', stability: 1, lessonOrder: order });
      expect(b).toEqual(a);
    }
  });

  it('changes with the seed (options or order)', () => {
    let different = 0;
    for (const item of wordsAndChunks.slice(0, 80)) {
      const a = gen(item.id, { stability: 1, seed: 'one', lessonOrder: order });
      const b = gen(item.id, { stability: 1, seed: 'two', lessonOrder: order });
      if (JSON.stringify(a) !== JSON.stringify(b)) different++;
    }
    expect(different).toBeGreaterThan(40);
  });

  it('puts the right answer at every position across seeds', () => {
    const positions = new Set<number>();
    for (let s = 0; s < 40; s++) {
      const ex = gen('w.ismi', { stability: 1, seed: `p${s}`, recognitionOnly: true })!;
      positions.add((ex as { answer: number }).answer);
    }
    expect([...positions].sort()).toEqual([0, 1, 2, 3]);
  });
});
