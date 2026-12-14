import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { lessonOrder } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { introducedIdsAt } from '../text/word-gloss';
import {
  advance,
  checkAnswer,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  introducedByLesson,
  isFinished,
  isGraded,
  itemsForArabic,
  submit,
  testedItems,
  testedItemsOfEveryAnswer,
  type Answer,
  type AnswerContext,
} from './index';

/*
 * ENG-02: an answer credits only the alternative the learner gave. ENG-05: a unit test is the end of its unit.
 * ENG-06: a frame's blank is a token, and a later item is not credited by a sentence equal to its text.
 * Decision D4 (PLY-02): "I said it right" on speak_respond grades `hard`.
 */

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string) => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.biddi', text: ar('بدّي') }),
    item({ id: 'w.ahwe', text: ar('قهوة') }),
    item({ id: 'w.shay', text: ar('شاي') }),
    item({ id: 'w.mayy', text: ar('مي') }),
    item({ id: 'w.ana', text: ar('أنا') }),
    item({ id: 'w.bahibb', text: ar('بحب') }),
    item({ id: 'w.ya', text: ar('يا') }),
    item({ id: 'w.sami', text: ar('سامي') }),
    item({ id: 'w.kifak', text: ar('كيفك') }),
    item({ id: 'w.bosta', text: ar('بوسطة') }),
  ].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

/** Plays the exercises with `answers[i]` on the first showing of the i-th graded slot (else right) and returns the grades. */
function grades(exercises: Exercise[], answers: (Answer | undefined)[] = [], c: AnswerContext = ctx): Record<string, string> {
  const lesson: Lesson = { id: 't.l2', type: 'frame', newItems: [], reviewItems: [], exercises };
  let s = createSession(lesson, open);
  let i = 0;
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      const given = cur.isRetry ? undefined : answers[i++];
      s = submit(s, given ?? correctAnswerFor(cur.exercise, c), c).state;
    }
    s = advance(s);
  }
  return Object.fromEntries(finishSession(s, lesson).itemGrades.map((g) => [g.itemId, g.grade]));
}

const respond: Exercise = {
  kind: 'speak_respond',
  questionAudio: ar('شو بدّك؟'),
  promptHe: 'x',
  expected: [ar('بدّي قهوة'), ar('بدّي شاي'), ar('بدّي مي')],
};
const stt = (transcript: string): Answer => ({ kind: 'stt', transcript });

describe('ENG-02: alternatives credit only what was said', () => {
  it('speak_respond: the matched expected text is reported and only its items are credited', () => {
    expect(checkAnswer(respond, stt('بدي شاي'), ctx)).toMatchObject({ verdict: 'correct', matched: 1, correctAnswer: ar('بدّي شاي') });
    const g = grades([respond], [stt('بدي شاي')]);
    expect(g['w.shay']).toBe('good');
    expect(g['w.biddi']).toBe('good');
    expect(g['w.ahwe']).toBeUndefined();
    expect(g['w.mayy']).toBeUndefined();
  });

  it('speak_respond "I said it right": only the items every alternative shares, and `hard` (D4)', () => {
    const g = grades([respond], [{ kind: 'self', ok: true }]);
    expect(g).toEqual({ 'w.biddi': 'hard' });
  });

  it('speak_respond missed: no alternative the learner never tried is blamed', () => {
    const g = grades([respond], [{ kind: 'dont_know' }]);
    // A miss with no transcript blames no word, and an unblamed word of a miss is no evidence (decision D10).
    expect(g['w.biddi']).toBeUndefined();
    expect(g['w.ahwe']).toBeUndefined(); // the re-queued, right showing (expected[0]) came after the answer was shown: no credit (D10)
    expect(g['w.shay']).toBeUndefined();
    expect(g['w.mayy']).toBeUndefined();
  });

  it('type_ar: an answer typed as listed beats the same answer matched without its pronoun', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'אני אוהב', answers: ['أنا بحب', 'بحب'] };
    expect(checkAnswer(ex, { kind: 'typed', mode: 'ar', text: 'بحب' }, ctx).matched).toBe(1);
    expect(grades([ex], [{ kind: 'typed', mode: 'ar', text: 'بحب' }])).toEqual({ 'w.bahibb': 'good' });
    expect(grades([ex], [{ kind: 'typed', mode: 'ar', text: 'أنا بحب' }])).toEqual({ 'w.ana': 'good', 'w.bahibb': 'good' });
  });

  it('tile_build: building the shorter alsoAccept does not credit the words left out', () => {
    const ex: Exercise = { kind: 'tile_build', promptHe: 'x', answer: ar('كيفك يا سامي'), alsoAccept: [ar('كيفك')], distractors: [] };
    expect(checkAnswer(ex, { kind: 'tiles', tiles: ['كيفك'] }, ctx).matched).toBe(1);
    expect(grades([ex], [{ kind: 'tiles', tiles: ['كيفك'] }])).toEqual({ 'w.kifak': 'good' });
    expect(Object.keys(grades([ex])).sort()).toEqual(['w.kifak', 'w.sami', 'w.ya']);
  });

  it('a review picks an exercise for an item only when every alternative tests it', () => {
    const shay: Exercise = { kind: 'speak_respond', questionAudio: ar('شو بدّك؟'), promptHe: 'x', expected: [ar('قهوة'), ar('شاي')] };
    expect(testedItems(shay, lexicon).sort()).toEqual(['w.ahwe', 'w.shay']);
    expect(testedItemsOfEveryAnswer(shay, lexicon)).toEqual([]);
    const one: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['شاي'] };
    expect(testedItemsOfEveryAnswer(one, lexicon)).toEqual(['w.shay']);
  });

  it('a variant spelling that credits nothing stands for the first answer', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'דואר', answers: ['بوسطة', 'البوسطة'] };
    expect(checkAnswer(ex, { kind: 'typed', mode: 'ar', text: 'البوسطة' }, ctx).matched).toBe(1);
    expect(grades([ex], [{ kind: 'typed', mode: 'ar', text: 'البوسطة' }])).toEqual({ 'w.bosta': 'good' });
    expect(testedItemsOfEveryAnswer(ex, lexicon)).toEqual(['w.bosta']);
  });

  it('a single-answer exercise is unchanged (no `matched`)', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['بدّي قهوة'] };
    expect(checkAnswer(ex, { kind: 'typed', mode: 'ar', text: 'بدي قهوة' }, ctx).matched).toBeUndefined();
    expect(grades([ex])).toEqual({ 'w.biddi': 'good', 'w.ahwe': 'good' });
  });
});

describe('D4: speak_respond self-check grades hard', () => {
  it('without any reveal', () => {
    const one: Exercise = { ...respond, expected: [ar('بدّي قهوة')] } as Exercise;
    expect(grades([one], [{ kind: 'self', ok: true }])).toEqual({ 'w.biddi': 'hard', 'w.ahwe': 'hard' });
  });
});

// ---- real course ------------------------------------------------------------------------------

const bundle = course as unknown as CourseBundle;
const order = lessonOrder(bundle);
const realLessons = bundle.units.flatMap((u) => u.lessonsData);

describe('ENG-02 on the real course', () => {
  it('u03.l5: saying بدّي قهوة credits قهوة, not شاي, عصير or مي', () => {
    const lesson = realLessons.find((l) => l.id === 'u03.l5')!;
    const ex = lesson.exercises.find(
      (e) => e.kind === 'speak_respond' && e.expected.length > 1 && e.expected.some((t) => t.ar.includes('شاي')),
    )!;
    expect(ex).toBeDefined();
    const c: AnswerContext = { addressGender: 'm', lexicon: bundle.lexicon, introducedBefore: introducedByLesson(bundle.lexicon, order, 'u03.l5') };
    const said = (ex as Extract<Exercise, { kind: 'speak_respond' }>).expected.find((t) => t.ar.includes('قهوة'))!;
    const g = grades([ex], [stt(said.ar)], c);
    expect(g['w.ahwe']).toBe('good');
    for (const other of ['w.shay', 'w.aseer', 'w.mayy']) expect(g[other], other).toBeUndefined();
  });
});

describe('ENG-05: a unit test is the end of its unit', () => {
  const lexiconReal = bundle.lexicon;
  const laterItem = Object.values(lexiconReal).find((i) => i.introducedIn.startsWith('u09.'))!;
  const u01Item = Object.values(lexiconReal).find((i) => i.introducedIn.startsWith('u01.'))!;

  it('introducedByLesson rejects an item of a later unit', () => {
    const accept = introducedByLesson(lexiconReal, order, 'unittest.u01');
    expect(accept(u01Item.id)).toBe(true);
    expect(accept(laterItem.id)).toBe(false);
  });

  it('introducedIdsAt counts the unit, not the whole course', () => {
    const ids = introducedIdsAt({ lexicon: lexiconReal, lessonOrder: order, lessonId: 'unittest.u01', exercises: [], exerciseIndex: -1 });
    expect(ids.has(u01Item.id)).toBe(true);
    expect(ids.has(laterItem.id)).toBe(false);
  });

  it('a review still accepts everything', () => {
    expect(introducedByLesson(lexiconReal, order, 'review.2026-10-25')(laterItem.id)).toBe(true);
  });
});

describe('ENG-06: frames and later items in whole-text matching', () => {
  const lex: Record<string, LexiconItem> = Object.fromEntries(
    [
      item({ id: 'f.ma_past_X', kind: 'frame', text: ar('ما ___'), introducedIn: 'u19.l1' }),
      item({ id: 'w.fahimt', text: ar('فهمت') }),
      item({ id: 'g.number_noun', kind: 'grammar', text: ar('خمسة شيكل'), introducedIn: 'u06.l4' }),
    ].map((i) => [i.id, i]),
  );
  const order2 = ['u01.l1', 'u06.l1', 'u06.l4', 'u08.l4', 'u19.l1'];

  it('a bare word never matches a frame', () => {
    expect(itemsForArabic(['ما'], lex)).toEqual([]);
    const gap: Exercise = { kind: 'fill_gap', sentence: ar('___ فهمت'), gapIndex: 0, options: ['ما', 'مش'], answer: 0, meaningHe: 'x' };
    expect(testedItems(gap, lex)).toEqual([]);
  });

  it('the frame is still found by its own text (a generated review of it)', () => {
    expect(itemsForArabic(['ما ___'], lex)).toEqual(['f.ma_past_X']);
  });

  it('a sentence equal to a later item is not credited before that item is introduced', () => {
    const say: Exercise = { kind: 'speak', target: ar('خمسة شيكل') } as Exercise;
    expect(testedItems(say, lex, { introducedBefore: introducedByLesson(lex, order2, 'u06.l1') })).toEqual([]);
    expect(testedItems(say, lex, { introducedBefore: introducedByLesson(lex, order2, 'u06.l4') })).toEqual(['g.number_noun']);
  });
});

describe('ADR 0035 §3: what an extension lesson introduces is not on the path', () => {
  // u02 has two path lessons and two extension lessons (u02.l3, u02.l4); u03 has one of each.
  const path = ['u01.l1', 'u02.l1', 'u02.l2', 'u03.l1'];
  const extraLessons = ['u02.l3', 'u02.l4', 'u03.l2'];
  const lex: Record<string, LexiconItem> = Object.fromEntries(
    [
      item({ id: 'w.early', text: ar('بيت'), introducedIn: 'u01.l1' }),
      item({ id: 'w.unit_end', text: ar('باب'), introducedIn: 'u02.l2' }),
      item({ id: 'w.next_unit', text: ar('شبّاك'), introducedIn: 'u03.l1' }),
      // The receipt of u50 (وصل, a homograph of the path's "arrived"): only an extension lesson teaches it.
      item({ id: 'w.receipt', text: ar('وصل'), introducedIn: 'u02.l3' }),
      item({ id: 'w.second_extra', text: ar('طابع'), introducedIn: 'u02.l4' }),
      item({ id: 'w.other_unit_extra', text: ar('ختم'), introducedIn: 'u03.l2' }),
    ].map((i) => [i.id, i]),
  );
  const accepts = (lessonId: string, learned?: (itemId: string) => boolean) =>
    introducedByLesson(lex, path, lessonId, { extraLessons, ...(learned ? { learned } : {}) });

  it('a path lesson never accepts an extension item, of its own unit or of an earlier one', () => {
    expect(accepts('u02.l2')('w.receipt')).toBe(false);
    expect(accepts('u03.l1')('w.receipt')).toBe(false);
    expect(accepts('u03.l1')('w.unit_end')).toBe(true);
  });

  it('a checkpoint and a unit test do not accept the extension items of their unit', () => {
    for (const id of ['checkpoint.u02', 'unittest.u02']) {
      expect(accepts(id)('w.receipt'), id).toBe(false);
      expect(accepts(id)('w.unit_end'), id).toBe(true);
    }
  });

  it('an extension lesson stands at the end of the path of its unit', () => {
    const accept = accepts('u02.l3');
    expect(accept('w.early')).toBe(true);
    expect(accept('w.unit_end')).toBe(true);
    expect(accept('w.next_unit')).toBe(false);
  });

  it('an extension lesson accepts its own items and those of the extension lessons before it in its unit', () => {
    expect(accepts('u02.l3')('w.receipt')).toBe(true);
    expect(accepts('u02.l3')('w.second_extra')).toBe(false);
    expect(accepts('u02.l4')('w.receipt')).toBe(true);
    expect(accepts('u02.l4')('w.second_extra')).toBe(true);
  });

  it('an extension lesson does not accept the extension items of another unit', () => {
    expect(accepts('u03.l2')('w.receipt')).toBe(false);
    expect(accepts('u02.l4')('w.other_unit_extra')).toBe(false);
  });

  it('an extension item the learner has learned is accepted in a later lesson (a warm-up reviews it there)', () => {
    const learned = (itemId: string) => itemId === 'w.receipt';
    expect(accepts('u03.l1', learned)('w.receipt')).toBe(true);
    expect(accepts('u03.l2', learned)('w.receipt')).toBe(true);
    expect(accepts('u03.l1', learned)('w.second_extra')).toBe(false);
  });

  it('a learned path item of a later lesson is still not accepted', () => {
    expect(accepts('u02.l1', () => true)('w.next_unit')).toBe(false);
  });

  it('a review accepts every extension item', () => {
    expect(accepts('review.2026-12-14')('w.receipt')).toBe(true);
  });

  it('a path sentence with the homograph grades the path word only; the extension lesson grades both', () => {
    const ex: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['وصل باب'] };
    const play = (lessonId: string) => grades([ex], [], { addressGender: 'm', lexicon: lex, introducedBefore: accepts(lessonId) });
    expect(play('u02.l2')).toEqual({ 'w.unit_end': 'good' });
    expect(play('u02.l3')).toEqual({ 'w.receipt': 'good', 'w.unit_end': 'good' });
  });
});
