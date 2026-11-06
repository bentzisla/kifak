import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { SELF_GRADED_WEIGHT } from '../challenge/controller';
import {
  advance,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  skipSpeakingFromHere,
  submit,
  type Answer,
  type AnswerContext,
  type AnswerTiming,
  type SessionOptions,
  type SessionState,
} from './index';

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string) => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.shukran', text: ar('شكرا') }),
    item({ id: 'w.shway', text: ar('شوي') }),
    item({ id: 'w.ana', text: ar('أنا') }),
    item({ id: 'w.falastin', text: ar('فلسطين') }),
  ].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

const lessonOf = (exercises: Exercise[], over: Partial<Lesson> = {}): Lesson => ({
  id: 't.l2',
  type: 'frame',
  newItems: [],
  reviewItems: [],
  exercises,
  ...over,
});

const typedAr = (text: string): Answer => ({ kind: 'typed', mode: 'ar', text });
const choice = (index: number): Answer => ({ kind: 'choice', index });
// Every exercise gets its own prompt: two neighbours with the same prompt are moved apart by `createSession` (./repeats).
let promptNo = 0;
const typeAr = (...answers: string[]): Exercise => ({ kind: 'type_ar', promptHe: `p${promptNo++}`, answers });
const select = (): Exercise => ({ kind: 'translate_select', promptHe: `p${promptNo++}`, options: [ar('شوي'), ar('أنا')], answer: 0 });

interface Step {
  answer: Answer;
  timing?: AnswerTiming;
  /** Answer to the re-queued exercise after a miss (default: the first answer again). */
  retry?: Answer;
}

/** Submit the steps as the first attempt of each graded exercise in turn; a re-queued exercise gets its step's `retry`. */
function play(lesson: Lesson, steps: Step[], opts?: SessionOptions): SessionState {
  let s = createSession(lesson, open, opts);
  const stepOf = new Map<number, Step>();
  let next = 0;
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      if (!cur.isRetry) stepOf.set(cur.authoredIndex, steps[next++]!);
      const step = stepOf.get(cur.authoredIndex)!;
      s = cur.isRetry ? submit(s, step.retry ?? step.answer, ctx).state : submit(s, step.answer, ctx, step.timing).state;
    }
    s = advance(s);
  }
  return s;
}

// ---- skill outcomes ---------------------------------------------------------------------------------------

describe('finishSession skillOutcomes', () => {
  const dialogue: Exercise = {
    kind: 'dialogue',
    lines: [
      { speaker: 'samira', text: ar('مرحبا') },
      { speaker: 'user', text: ar('أنا شوي'), userTask: 'speak' },
      { speaker: 'user', text: ar('شكرا'), userTask: 'select', options: [ar('شكرا'), ar('شوي')], answer: 0 },
      { speaker: 'user', text: ar('أنا شوي'), userTask: 'tile_build', distractors: ['هو'] },
      { speaker: 'user', text: ar('لا') },
    ],
  };

  it('a dialogue yields one outcome per user task line, by the line task: speak, select, tile_build', () => {
    const lesson = lessonOf([dialogue]);
    const s = createSession(lesson, open, {});
    const r = submit(
      s,
      {
        kind: 'dialogue',
        lines: [{ kind: 'stt', transcript: 'أنا شوي' }, { kind: 'choice', index: 1 }, { kind: 'tiles', tiles: ['أنا', 'شوي'] }],
      },
      ctx,
    );
    expect(finishSession(r.state, lesson).skillOutcomes).toEqual([
      { skill: 'speaking', firstTryCorrect: true, weight: 1 },
      { skill: 'recognition', firstTryCorrect: false, weight: 1 },
      { skill: 'production', firstTryCorrect: true, weight: 1 },
    ]);
  });

  it('a self-graded speak line counts at half weight, whether it was claimed right or wrong', () => {
    const lesson = lessonOf([dialogue]);
    const answer = (ok: boolean): Answer => ({
      kind: 'dialogue',
      lines: [{ kind: 'self', ok }, { kind: 'choice', index: 0 }, { kind: 'tiles', tiles: ['أنا', 'شوي'] }],
    });
    for (const ok of [true, false]) {
      const s = submit(createSession(lesson, open, {}), answer(ok), ctx).state;
      expect(finishSession(s, lesson).skillOutcomes).toEqual([
        { skill: 'speaking', firstTryCorrect: ok, weight: SELF_GRADED_WEIGHT },
        { skill: 'recognition', firstTryCorrect: true, weight: 1 },
        { skill: 'production', firstTryCorrect: true, weight: 1 },
      ]);
    }
  });

  it("'I don't know' on a dialogue is wrong on every line", () => {
    const lesson = lessonOf([dialogue]);
    const s = submit(createSession(lesson, open, {}), { kind: 'dont_know' }, ctx).state;
    expect(finishSession(s, lesson).skillOutcomes!.map((o) => [o.skill, o.firstTryCorrect, o.weight])).toEqual([
      ['speaking', false, 1],
      ['recognition', false, 1],
      ['production', false, 1],
    ]);
  });

  it('only the first try counts: a retry adds nothing', () => {
    const lesson = lessonOf([typeAr('شوي')]);
    const s = play(lesson, [{ answer: typedAr('خطأ'), retry: typedAr('شوي') }], {});
    expect(finishSession(s, lesson).skillOutcomes).toEqual([{ skill: 'production', firstTryCorrect: false, weight: 1, production: true }]);
  });

  it('one outcome per graded slot, by the skill of its kind, in lesson order; intro cards are not evidence', () => {
    const lesson = lessonOf([
      { kind: 'intro_card', item: 'w.shway' },
      typeAr('شوي'),
      { kind: 'match_pairs', pairs: [{ ar: ar('شوي'), he: 'a' }, { ar: ar('أنا'), he: 'b' }] },
      { kind: 'speak', target: ar('شوي') },
      { kind: 'listen_select', prompt: 'w.shway', options: ['a', 'b'], answer: 0 },
      { kind: 'speak', target: ar('أنا') },
    ]);
    let s = createSession(lesson, open, {});
    s = advance(s);
    s = advance(submit(s, typedAr('شوي'), ctx).state);
    s = advance(submit(s, { kind: 'pairs', mistakes: 1 }, ctx).state); // wrong, but not re-queued
    s = advance(submit(s, { kind: 'self', ok: true }, ctx).state);
    s = advance(submit(s, choice(0), ctx).state);
    s = advance(submit(s, { kind: 'stt', transcript: 'أنا' }, ctx).state);
    expect(isFinished(s)).toBe(true);
    expect(finishSession(s, lesson).skillOutcomes).toEqual([
      { skill: 'production', firstTryCorrect: true, weight: 1, production: true },
      { skill: 'recognition', firstTryCorrect: false, weight: 1 },
      { skill: 'speaking', firstTryCorrect: true, weight: SELF_GRADED_WEIGHT },
      { skill: 'listening', firstTryCorrect: true, weight: 1 },
      { skill: 'speaking', firstTryCorrect: true, weight: 1 },
    ]);
  });

  it('a speak exercise dropped by skipSpeakingFromHere gives no outcome', () => {
    const lesson = lessonOf([typeAr('شوي'), { kind: 'speak', target: ar('شوي') }]);
    let s = createSession(lesson, open, {});
    s = skipSpeakingFromHere(advance(submit(s, typedAr('شوي'), ctx).state));
    expect(isFinished(s)).toBe(true);
    expect(finishSession(s, lesson).skillOutcomes).toEqual([{ skill: 'production', firstTryCorrect: true, weight: 1, production: true }]);
  });
});

describe('the extended summary fields are opt-in', () => {
  const lesson = lessonOf([typeAr('شوي')]);
  const done = (opts?: SessionOptions, timing?: AnswerTiming) =>
    finishSession(advance(submit(createSession(lesson, open, opts), typedAr('شوي'), ctx, timing).state), lesson);

  it('keeps exactly the v1 fields (plus longestCorrectRun) when createSession gets no opts and submit no timing', () => {
    expect(Object.keys(done()).sort()).toEqual(['accuracy', 'firstTryCorrect', 'graded', 'itemGrades', 'longestCorrectRun', 'newItemsLearned', 'xp']);
  });

  it('reports skillOutcomes, latencies and productionFirstTryCorrect once opts or timing are given', () => {
    for (const summary of [done({}), done(undefined, { shownAt: 0, answeredAt: 500 })]) {
      expect(summary.skillOutcomes).toHaveLength(1);
      expect(summary.latencies).toBeDefined();
      expect(summary.productionFirstTryCorrect).toBe(1);
    }
  });

  it('does not change the base fields (xp is XP v2: 10 + the production bonus)', () => {
    const { accuracy, xp, itemGrades, graded, firstTryCorrect, newItemsLearned } = done({});
    expect({ accuracy, xp, itemGrades, graded, firstTryCorrect, newItemsLearned }).toEqual({
      accuracy: 1,
      xp: 16,
      itemGrades: [{ itemId: 'w.shway', grade: 'good' }],
      graded: 1,
      firstTryCorrect: 1,
      newItemsLearned: [],
    });
  });
});

describe('productionFirstTryCorrect', () => {
  it('counts first-try correct tile_build / type_ar / type_translit / listen_type, as shown', () => {
    const lesson = lessonOf([
      typeAr('شوي'),
      typeAr('أنا'),
      { kind: 'listen_type', audio: 'w.shukran', answers: ['شكرا'] },
      { kind: 'type_translit', prompt: ar('شوي'), answers: ['شوي'] },
      select(),
      { kind: 'speak', target: ar('شوي') },
    ]);
    const s = play(
      lesson,
      [
        { answer: typedAr('شوي') },
        { answer: typedAr('خطأ'), retry: typedAr('أنا') }, // missed first
        { answer: typedAr('شكرا') },
        { answer: { kind: 'typed', mode: 'translit', text: 'شوي' } },
        { answer: choice(0) },
        { answer: { kind: 'self', ok: true } },
      ],
      {},
    );
    expect(finishSession(s, lesson).productionFirstTryCorrect).toBe(3);
  });

  it('lists every first try in order as the dots of the accuracy sheet, as many as graded', () => {
    const lesson = lessonOf([typeAr('شوي'), typeAr('أنا'), select()]);
    const s = play(lesson, [{ answer: typedAr('شوي') }, { answer: typedAr('خطأ'), retry: typedAr('أنا') }, { answer: choice(0) }], {});
    const summary = finishSession(s, lesson);
    expect(summary.firstTries).toEqual(['correct', 'wrong', 'correct']);
    expect(summary.firstTries).toHaveLength(summary.graded);
  });

  it('counts a transformed exercise by what the learner did', () => {
    const lesson = lessonOf([select()]);
    const levels = { recognition: 1, production: 0, listening: 0, speaking: 0 } as const;
    const s = play(lesson, [{ answer: typedAr('شوي') }], { levels, lexicon });
    const summary = finishSession(s, lesson);
    expect(summary.productionFirstTryCorrect).toBe(1);
    expect(summary.skillOutcomes).toEqual([{ skill: 'recognition', firstTryCorrect: true, weight: 1 }]);
  });
});
