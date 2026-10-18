import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import type { ChallengeLevel } from '../challenge/controller';
import type { Skill } from '../challenge/skills';
import {
  advance,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  progress,
  skipSpeakingFromHere,
  submit,
  type Answer,
  type AnswerContext,
  type SessionState,
} from './index';

const ar = (text: string) => ({ ar: text, heTranslit: text });
function item(id: string, text: string): LexiconItem {
  return { id, kind: 'word', he: ['x'], text: ar(text), audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' };
}
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [item('w.shukran', 'شكرا'), item('w.shway', 'شوي'), item('w.ana', 'أنا'), item('w.falastin', 'فلسطين'), item('w.marhaba', 'مرحبا')].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

const typeAr = (a: string): Exercise => ({ kind: 'type_ar', promptHe: 'x', answers: [a] });
const select = (a: string, b = 'خطأ'): Exercise => ({ kind: 'translate_select', promptHe: 'x', options: [ar(a), ar(b)], answer: 0 });
const speak = (a: string): Exercise => ({ kind: 'speak', target: ar(a) });
const lessonOf = (exercises: Exercise[], over: Partial<Lesson> = {}): Lesson => ({
  id: 'u01.l5',
  type: 'frame',
  newItems: [],
  reviewItems: [],
  exercises,
  ...over,
});
const typed = (text: string): Answer => ({ kind: 'typed', mode: 'ar', text });
const pick = (index: number): Answer => ({ kind: 'choice', index });

/** Answer every graded exercise in turn with `answerFor`, re-queued ones too. */
function play(s0: SessionState, answerFor: (e: Exercise, retry: boolean) => Answer): SessionState {
  let s = s0;
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) s = submit(s, answerFor(cur.exercise, cur.isRetry), ctx).state;
    s = advance(s);
  }
  return s;
}
const right = (e: Exercise): Answer => (e.kind === 'type_ar' ? typed(e.answers[0]!) : pick(e.kind === 'translate_select' ? e.answer : 0));

describe('createSession opts.warmup (ADR 0008 §3)', () => {
  const lesson = lessonOf([typeAr('أنا'), typeAr('فلسطين')]);
  const warmup = [select('شكرا'), typeAr('شوي')];

  it('places the warm-up exercises before the lesson, marked, with authoredIndex -1 - i', () => {
    const s = createSession(lesson, open, { warmup });
    expect(s.exercises.map((x) => [x.authoredIndex, x.warmup === true])).toEqual([
      [-1, true],
      [-2, true],
      [0, false],
      [1, false],
    ]);
    expect(s.exercises.slice(0, 2).map((x) => x.exercise)).toEqual(warmup);
    expect(s.queue.map((q) => q.slot)).toEqual([0, 1, 2, 3]);
    expect(current(s)).toMatchObject({ slot: 0, authoredIndex: -1, warmup: true });
    // Lesson slots carry no marker at all.
    expect(s.exercises[2]).not.toHaveProperty('warmup');
  });

  it('counts in progress and accuracy like any exercise, and re-queues a miss at the end', () => {
    let s = createSession(lesson, open, { warmup });
    expect(s.totalGraded).toBe(4);
    s = advance(submit(s, pick(1), ctx).state); // first warm-up wrong
    expect(s.queue.at(-1)).toEqual({ slot: 0, attempt: 1 });
    expect(progress(s)).toBe(0);
    s = advance(submit(s, typed('شوي'), ctx).state);
    expect(progress(s)).toBe(0.25);
    s = play(s, right);
    const summary = finishSession(s, lesson);
    expect(summary.graded).toBe(4);
    expect(summary.firstTryCorrect).toBe(3);
    expect(summary.accuracy).toBe(0.75);
  });

  it('does not transform the warm-up (even at a high challenge level), but still transforms the lesson', () => {
    const levels: Record<Skill, ChallengeLevel> = { recognition: 3, production: 3, listening: 3, speaking: 3 };
    const lex = lexicon;
    const withSelect = lessonOf([select('أنا')]);
    const s = createSession(withSelect, open, { levels, lexicon: lex, warmup: [select('شكرا')] });
    const [warm, own] = s.exercises;
    expect(warm!.exercise).toEqual(warmup[0]);
    expect(warm!.exercise.kind).toBe('translate_select');
    expect(warm).not.toHaveProperty('originalKind');
    expect(warm).not.toHaveProperty('ui');
    expect(own!.originalKind).toBe('translate_select');
    expect(own!.exercise.kind).toBe('type_ar');
  });

  it('grades the warm-up items through the normal itemOutcomes', () => {
    let s = createSession(lesson, open, { warmup });
    s = advance(submit(s, pick(0), ctx).state); // w.shukran right
    s = advance(submit(s, typed('خطا'), ctx).state); // w.shway wrong
    expect(s.itemOutcomes['w.shukran']).toEqual({ wrong: false, almost: false, weak: false, slow: false, easy: false, recognized: true });
    expect(s.itemOutcomes['w.shway']).toMatchObject({ wrong: true });
    s = play(s, right);
    const grades = Object.fromEntries(finishSession(s, lesson).itemGrades.map((g) => [g.itemId, g.grade]));
    // The warm-up choice is recognition only (ADR 0019 §3): `hard`.
    expect(grades).toEqual({ 'w.shukran': 'hard', 'w.shway': 'again', 'w.ana': 'good', 'w.falastin': 'good' });
  });

  it('applies the prefs to the warm-up (no speaking when speaking is off) and keeps the index stable', () => {
    const s = createSession(lesson, { skipSpeaking: true, skipListening: false }, { warmup: [speak('شكرا'), select('شوي')] });
    expect(s.exercises.map((x) => [x.authoredIndex, x.exercise.kind])).toEqual([
      [-2, 'translate_select'],
      [0, 'type_ar'],
      [1, 'type_ar'],
    ]);
    expect(s.totalGraded).toBe(3);
  });

  it('"I can\'t speak now" mid-lesson also drops the warm-up speak exercises still to come', () => {
    const s = createSession(lesson, open, { warmup: [select('شكرا'), speak('شوي')] });
    const dropped = skipSpeakingFromHere(s);
    expect(dropped.queue.map((q) => q.slot)).toEqual([0, 2, 3]);
    expect(dropped.totalGraded).toBe(3);
  });

  it('an empty or missing warm-up changes nothing', () => {
    const plain = createSession(lesson, open);
    for (const s of [createSession(lesson, open, {}), createSession(lesson, open, { warmup: [] })]) {
      expect(s.exercises).toEqual(plain.exercises);
      expect(s.queue).toEqual(plain.queue);
      expect(s.totalGraded).toBe(plain.totalGraded);
      expect(s.itemSources).toBeUndefined();
      expect(finishSession(play(s, right), lesson)).not.toHaveProperty('warmupItems');
    }
    expect(plain.itemSources).toBeUndefined();
  });
});

describe('finishSession warmupItems', () => {
  it('lists the items only a warm-up slot graded', () => {
    const lesson = lessonOf([typeAr('أنا')], { newItems: ['w.ana'] });
    const s = play(createSession(lesson, open, { warmup: [select('شكرا'), typeAr('شوي')] }), right);
    const summary = finishSession(s, lesson);
    expect(summary.warmupItems).toEqual(['w.shukran', 'w.shway']);
    expect(summary.itemGrades.map((g) => g.itemId).sort()).toEqual(['w.ana', 'w.shukran', 'w.shway']);
  });

  it('leaves out an item a lesson slot graded too, and an item the lesson introduces', () => {
    const lesson = lessonOf([typeAr('شوي'), typeAr('فلسطين')], { newItems: ['w.falastin'] });
    const s = play(createSession(lesson, open, { warmup: [select('شكرا'), typeAr('شوي'), typeAr('فلسطين')] }), right);
    expect(finishSession(s, lesson).warmupItems).toEqual(['w.shukran']);
  });

  it('is present (and empty) when the warm-up credited nothing, and a missed warm-up item is still listed', () => {
    const lesson = lessonOf([typeAr('أنا')]);
    const nothing = play(createSession(lesson, open, { warmup: [typeAr('كلمة غريبة')] }), right);
    expect(finishSession(nothing, lesson).warmupItems).toEqual([]);

    const missed = play(createSession(lesson, open, { warmup: [typeAr('شوي')] }), (e, retry) => (e.kind === 'type_ar' && !retry && e.answers[0] === 'شوي' ? typed('خطا') : right(e)));
    const summary = finishSession(missed, lesson);
    expect(summary.warmupItems).toEqual(['w.shway']);
    expect(summary.itemGrades.find((g) => g.itemId === 'w.shway')!.grade).toBe('again');
  });

  it('is absent when every warm-up exercise was removed by the prefs', () => {
    const lesson = lessonOf([typeAr('أنا')]);
    const s = createSession(lesson, { skipSpeaking: true, skipListening: false }, { warmup: [speak('شكرا')] });
    expect(s.exercises).toHaveLength(1);
    expect(finishSession(play(s, right), lesson)).not.toHaveProperty('warmupItems');
  });
});
