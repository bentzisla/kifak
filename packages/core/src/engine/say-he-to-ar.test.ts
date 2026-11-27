import { describe, expect, it } from 'vitest';
import type { ArText, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { SELF_GRADED_WEIGHT } from '../challenge/controller';
import { latencyFlag } from '../challenge/latency';
import { isProductionKind, skillOf } from '../challenge/skills';
import {
  advance,
  checkAnswer,
  constituentTexts,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  promptKey,
  sayHeToArAsTypeAr,
  skipSpeakingFromHere,
  submit,
  testedItems,
  translitAnswerable,
  type Answer,
  type AnswerContext,
  type SessionState,
} from './index';

// ADR 0017: `say_he_to_ar`, say the Arabic aloud from the Hebrew meaning.

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string, heTranslit = text): ArText => ({ ar: text, heTranslit });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.shukran', text: ar('شكرا', 'שוכראן') }),
    item({ id: 'w.katir', text: ar('كتير', 'כתיר') }),
    item({ id: 'c.shukran_katir', kind: 'chunk', text: ar('شكرا كتير', 'שוכראן כתיר') }),
    item({ id: 'w.ana', text: ar('أنا', 'אנא') }),
    item({ id: 'w.tamam', text: ar('تمام', 'תמאם'), acceptedVariants: ['تمم'] }),
  ].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const ctxF: AnswerContext = { addressGender: 'f', lexicon };
const open = { skipSpeaking: false, skipListening: false };
const mute = { skipSpeaking: true, skipListening: false };

const say = (extra: Partial<Extract<Exercise, { kind: 'say_he_to_ar' }>> = {}): Exercise => ({
  kind: 'say_he_to_ar',
  promptHe: 'תודה רבה',
  target: ar('شكرا كتير', 'שוכראן כתיר'),
  ...extra,
});
// Speech matching is fuzzy (one edit per four letters), so the two forms differ by whole words.
const gendered: ArText = {
  ar: 'أنا ولد',
  heTranslit: 'אנא וַלַד',
  byGender: { m: { ar: 'أنا ولد', heTranslit: 'אנא וַלַד' }, f: { ar: 'أنا بنت', heTranslit: 'אנא בִּנְת' } },
};
const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 't.l3', type: 'frame', newItems: [], reviewItems: [], exercises });
const stt = (transcript: string): Answer => ({ kind: 'stt', transcript });
const self = (ok: boolean): Answer => ({ kind: 'self', ok });
const gradeOf = (summary: ReturnType<typeof finishSession>, id: string) => summary.itemGrades.find((g) => g.itemId === id)?.grade;

describe('checkAnswer, say_he_to_ar', () => {
  it('is correct from a transcript at score >= 0.8 against the target', () => {
    expect(checkAnswer(say(), stt('شكرا كتير'), ctx).verdict).toBe('correct');
    // ق / ك fold together, as in `speak`.
    expect(checkAnswer(say({ target: ar('قلب') }), stt('كلب'), ctx).verdict).toBe('correct');
  });

  it('accepts every alsoAccept, gender-resolved, and the acceptedVariants of the lexicon item a text is', () => {
    const e = say({ target: ar('تمام'), alsoAccept: [ar('شكرا'), gendered] });
    expect(checkAnswer(e, stt('شكرا'), ctx).verdict).toBe('correct');
    expect(checkAnswer(e, stt('تمم'), ctx).verdict).toBe('correct');
    // The learner's own form of a byGender text counts, the other gender's does not.
    expect(checkAnswer(e, stt('أنا بنت'), ctxF).verdict).toBe('correct');
    expect(checkAnswer(e, stt('أنا بنت'), ctx).verdict).toBe('wrong');
    expect(checkAnswer(e, stt('أنا ولد'), ctx).verdict).toBe('correct');
  });

  it('has no "almost": a half-heard answer is wrong, and it names the words that were not heard', () => {
    const r = checkAnswer(say(), stt('شكرا'), ctx);
    expect(r.verdict).toBe('wrong');
    expect(r.correctAnswer).toEqual(ar('شكرا كتير', 'שוכראן כתיר'));
    expect(r.missed).toEqual({ text: 'شكرا كتير', indices: [1] });
    expect(checkAnswer(say(), stt('بيت'), ctx).missed?.indices).toEqual([0, 1]);
  });

  it('self: correct or wrong as the learner says; dont_know is wrong; skipped is not assessed', () => {
    expect(checkAnswer(say(), self(true), ctx).verdict).toBe('correct');
    expect(checkAnswer(say(), self(false), ctx)).toEqual({ verdict: 'wrong', correctAnswer: ar('شكرا كتير', 'שוכראן כתיר') });
    expect(checkAnswer(say(), { kind: 'dont_know' }, ctx).verdict).toBe('wrong');
    expect(checkAnswer(say(), { kind: 'skipped' }, ctx)).toMatchObject({ verdict: 'correct', skipped: true });
  });

  it('rejects an answer shape it does not take', () => {
    expect(() => checkAnswer(say(), { kind: 'choice', index: 0 }, ctx)).toThrow();
  });

  it('the authored correct answer checks as correct for m and f', () => {
    const e = say({ target: gendered });
    for (const c of [ctx, ctxF]) expect(checkAnswer(e, correctAnswerFor(e, c), c).verdict).toBe('correct');
  });
});

describe('what the engine knows about the kind', () => {
  it('is a speaking skill and a production kind, with no latency grade', () => {
    expect(skillOf('say_he_to_ar')).toBe('speaking');
    expect(isProductionKind('say_he_to_ar')).toBe(true);
    for (const ms of [1, 500, 60_000]) {
      for (const median of [undefined, 5000]) expect(latencyFlag('say_he_to_ar', ms, median)).toBeUndefined();
    }
  });

  it('tests the items whose whole text is the target and credits the words inside it (the target only, not alsoAccept)', () => {
    const e = say({ alsoAccept: [ar('أنا')] });
    expect(testedItems(e, lexicon)).toEqual(['c.shukran_katir']);
    expect(constituentTexts(e, ctx)).toEqual(['شكرا كتير']);
  });

  it('shares the Hebrew-prompt namespace with type_ar / tile_build, so a neighbour with the same prompt is moved apart', () => {
    const typed: Exercise = { kind: 'type_ar', promptHe: 'תודה  רבה', answers: ['شكرا كتير'] };
    expect(promptKey(say())).toBe(promptKey(typed));
    expect(promptKey(say())).toBeDefined();
    const lesson = lessonOf([say(), typed, { kind: 'translate_select', promptHe: 'אחר', options: [ar('أنا'), ar('شكرا')], answer: 0 }]);
    const s = createSession(lesson, open, {});
    expect(s.queue.map((q) => q.slot)).toEqual([0, 2, 1]);
  });
});

/** Play one `say_he_to_ar` first attempt with `answer`, then (when it was wrong) the retry with `retry`; return the summary. */
function play(answer: Answer, retry: Answer = stt('شكرا كتير')) {
  const lesson = lessonOf([say()]);
  let s = createSession(lesson, open, {});
  s = advance(submit(s, answer, ctx).state);
  while (!isFinished(s)) s = advance(submit(s, retry, ctx).state);
  return { s, summary: finishSession(s, lesson) };
}

describe('item outcomes and the lesson summary', () => {
  it('a transcript that passes is good for the whole item and its words', () => {
    const { summary } = play(stt('شكرا كتير'));
    expect(summary.itemGrades.map((g) => [g.itemId, g.grade]).sort()).toEqual([
      ['c.shukran_katir', 'good'],
      ['w.katir', 'good'],
      ['w.shukran', 'good'],
    ]);
    expect(summary.accuracy).toBe(1);
  });

  it('"I said it right" (self ok) after the reveal grades the items hard, never good (decision 1), and counts at half weight', () => {
    const { summary } = play(self(true));
    expect(summary.itemGrades.map((g) => [g.itemId, g.grade]).sort()).toEqual([
      ['c.shukran_katir', 'hard'],
      ['w.katir', 'hard'],
      ['w.shukran', 'hard'],
    ]);
    // It is still a first-try correct answer for accuracy and the skill.
    expect(summary.accuracy).toBe(1);
    expect(summary.skillOutcomes).toEqual([{ skill: 'speaking', firstTryCorrect: true, weight: SELF_GRADED_WEIGHT, production: true }]);
  });

  it('a wrong transcript: again for the whole item, again for the words the missed tokens blame, no grade for the rest', () => {
    const { summary } = play(stt('شكرا'));
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('again');
    expect(gradeOf(summary, 'w.katir')).toBe('again');
    expect(gradeOf(summary, 'w.shukran')).toBeUndefined(); // said right: an innocent word of a miss is no evidence (D10)
    expect(summary.accuracy).toBe(0);
  });

  it.each([
    ['self wrong', self(false)],
    ['dont_know', { kind: 'dont_know' } as Answer],
  ])('%s (no transcript): again for the whole item, no grade for its words', (_, answer) => {
    const { summary } = play(answer);
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('again');
    expect(gradeOf(summary, 'w.katir')).toBeUndefined();
    expect(gradeOf(summary, 'w.shukran')).toBeUndefined();
  });

  it('a wrong verdict re-queues the exercise at the end; the retry is the same exercise, again from memory, and the lapse stays graded', () => {
    const lesson = lessonOf([say(), say({ promptHe: 'אחר', target: ar('أنا') })]);
    let s = createSession(lesson, open, {});
    s = advance(submit(s, { kind: 'dont_know' }, ctx).state);
    expect(s.queue).toHaveLength(3);
    expect(s.queue[2]).toEqual({ slot: 0, attempt: 1 });
    s = advance(submit(s, stt('أنا'), ctx).state);
    const retry = current(s)!;
    expect(retry.isRetry).toBe(true);
    expect(retry.exercise.kind).toBe('say_he_to_ar');
    s = advance(submit(s, stt('شكرا كتير'), ctx).state);
    expect(isFinished(s)).toBe(true);
    expect(gradeOf(finishSession(s, lesson), 'c.shukran_katir')).toBe('again');
  });

  it('is never graded easy from speed, and records no latency sample', () => {
    const lesson = lessonOf([say()]);
    const s = advance(
      submit(createSession(lesson, open, { medianLatencyMs: { say_he_to_ar: 10_000 } }), stt('شكرا كتير'), ctx, { shownAt: 0, answeredAt: 200 }).state,
    );
    const summary = finishSession(s, lesson);
    expect(summary.itemGrades.every((g) => g.grade === 'good')).toBe(true);
    expect(summary.latencies).toEqual([]);
    expect(summary.productionFirstTryCorrect).toBe(1);
  });

  it('a skipped answer assesses nothing', () => {
    const lesson = lessonOf([say()]);
    const s = advance(submit(createSession(lesson, open, {}), { kind: 'skipped' }, ctx).state);
    const summary = finishSession(s, lesson);
    expect(summary.itemGrades).toEqual([]);
    expect(summary.graded).toBe(0);
  });
});

describe('speaking off: played as type_ar (ADR 0017 decision 4)', () => {
  it('sayHeToArAsTypeAr keeps the Hebrew prompt, takes target + alsoAccept as answers and their heTranslit as answersTranslit', () => {
    const e = say({ alsoAccept: [ar('شكرا', 'שוכראן')], explainHe: 'למה' });
    expect(sayHeToArAsTypeAr(e as Extract<Exercise, { kind: 'say_he_to_ar' }>)).toEqual({
      kind: 'type_ar',
      promptHe: 'תודה רבה',
      answers: ['شكرا كتير', 'شكرا'],
      answersTranslit: ['שוכראן כתיר', 'שוכראן'],
      explainHe: 'למה',
    });
  });

  it('createSession turns it into a type_ar that is answerable in Arabic and in transliteration', () => {
    const lesson = lessonOf([say({ alsoAccept: [ar('شكرا', 'שוכראן')] })]);
    const s = createSession(lesson, mute, {});
    const cur = current(s)!;
    expect(cur.exercise.kind).toBe('type_ar');
    expect(s.totalGraded).toBe(1);
    expect(translitAnswerable(cur.exercise, ctx)).toBe(true);
    const typed = (text: string, mode: 'ar' | 'translit'): Answer => ({ kind: 'typed', mode, text });
    expect(checkAnswer(cur.exercise, typed('شكرا كتير', 'ar'), ctx).verdict).toBe('correct');
    expect(checkAnswer(cur.exercise, typed('شكرا', 'ar'), ctx).verdict).toBe('correct');
    expect(checkAnswer(cur.exercise, typed('שוכראן כתיר', 'translit'), ctx).verdict).toBe('correct');
    expect(checkAnswer(cur.exercise, typed('שוכראן', 'translit'), ctx).verdict).toBe('correct');
    expect(checkAnswer(cur.exercise, typed('بيت', 'ar'), ctx).verdict).toBe('wrong');
    // Speaking is on: nothing changes.
    expect(current(createSession(lesson, open, {}))!.exercise.kind).toBe('say_he_to_ar');
  });

  it('a gendered target keeps the learner\'s own Arabic form, and transliteration of either', () => {
    const lesson = lessonOf([say({ target: gendered })]);
    const cur = current(createSession(lesson, mute, {}))!;
    const typed = (text: string, mode: 'ar' | 'translit'): Answer => ({ kind: 'typed', mode, text });
    expect(checkAnswer(cur.exercise, typed('أنا بنت', 'ar'), ctxF).verdict).toBe('correct');
    expect(checkAnswer(cur.exercise, typed('أنا بنت', 'ar'), ctx).verdict).toBe('wrong');
    expect(checkAnswer(cur.exercise, typed('אנא בִּנְת', 'translit'), ctxF).verdict).toBe('correct');
    expect(translitAnswerable(cur.exercise, ctx)).toBe(true);
    expect(translitAnswerable(cur.exercise, ctxF)).toBe(true);
  });

  it('is graded and counted as typing: skill production, not a lapse of speaking', () => {
    const lesson = lessonOf([say()]);
    let s = createSession(lesson, mute, {});
    s = advance(submit(s, { kind: 'typed', mode: 'ar', text: 'شكرا كتير' }, ctx).state);
    expect(finishSession(s, lesson).skillOutcomes).toEqual([{ skill: 'production', firstTryCorrect: true, weight: 1, production: true }]);
  });

  it('a warm-up say_he_to_ar is typed too', () => {
    const lesson = lessonOf([{ kind: 'translate_select', promptHe: 'אחר', options: [ar('أنا'), ar('شكرا')], answer: 0 }]);
    const s = createSession(lesson, mute, { warmup: [say()] });
    expect(s.exercises[0]!.exercise.kind).toBe('type_ar');
    expect(s.exercises[0]!.warmup).toBe(true);
  });

  describe('skipSpeakingFromHere', () => {
    const lesson = lessonOf([
      say({ promptHe: 'א', target: ar('أنا') }),
      say({ promptHe: 'ב', target: ar('شكرا') }),
      { kind: 'speak', target: ar('تمام') },
      say({ promptHe: 'ג', target: ar('كتير') }),
    ]);
    const kinds = (s: SessionState) => s.queue.map((q) => s.exercises[q.slot]!.exercise.kind);

    it('converts the current and every later say_he_to_ar, drops the speak, and keeps the counts', () => {
      let s = createSession(lesson, open, {});
      expect(s.totalGraded).toBe(4);
      s = skipSpeakingFromHere(s);
      expect(kinds(s)).toEqual(['type_ar', 'type_ar', 'type_ar']);
      expect(s.totalGraded).toBe(3);
      // The typing exercise keeps the prompt and the answers.
      const cur = current(s)!;
      expect(cur.exercise).toMatchObject({ kind: 'type_ar', promptHe: 'א', answers: ['أنا'] });
      expect(checkAnswer(cur.exercise, { kind: 'typed', mode: 'ar', text: 'أنا' }, ctx).verdict).toBe('correct');
    });

    it('leaves the exercises already answered as they were, and converts the ones still to come after feedback', () => {
      let s = createSession(lesson, open, {});
      s = submit(s, stt('أنا'), ctx).state;
      s = skipSpeakingFromHere(s); // in the feedback phase of the first one
      expect(s.exercises[0]!.exercise.kind).toBe('say_he_to_ar');
      expect(s.exercises[1]!.exercise.kind).toBe('type_ar');
      expect(s.exercises[3]!.exercise.kind).toBe('type_ar');
      s = advance(s);
      expect(current(s)!.exercise.kind).toBe('type_ar');
    });

    it('a retry of a missed say_he_to_ar is typed after the learner can no longer speak', () => {
      let s = createSession(lesson, open, {});
      s = advance(submit(s, { kind: 'dont_know' }, ctx).state); // slot 0 missed: queued again at the end
      s = skipSpeakingFromHere(s);
      expect(kinds(s)).toEqual(['type_ar', 'type_ar', 'type_ar', 'type_ar']);
      expect(s.queue[3]).toEqual({ slot: 0, attempt: 1 });
    });

    it('does nothing to a lesson without the kind beyond what it did before', () => {
      const plain = lessonOf([{ kind: 'speak', target: ar('أنا') }, { kind: 'type_ar', promptHe: 'x', answers: ['أنا'] }]);
      const s = skipSpeakingFromHere(createSession(plain, open, {}));
      expect(kinds(s)).toEqual(['type_ar']);
    });
  });
});

describe('said aloud from memory (ADR 0027 §2a)', () => {
  const spoken = (summary: ReturnType<typeof finishSession>) => summary.itemGrades.filter((g) => g.spoken).map((g) => g.itemId).sort();

  it('a transcript the recognizer passed on a first try marks the items spoken', () => {
    expect(spoken(play(stt('شكرا كتير')).summary)).toEqual(['c.shukran_katir', 'w.katir', 'w.shukran']);
  });

  it('"I said it right", a miss then a pass on the retry, and a typed answer with speaking off mark nothing', () => {
    expect(spoken(play(self(true)).summary)).toEqual([]);
    expect(spoken(play(stt('أنا')).summary)).toEqual([]);
    const lesson = lessonOf([say()]);
    let s = createSession(lesson, mute, {});
    s = advance(submit(s, { kind: 'typed', mode: 'ar', text: 'شكرا كتير' }, ctx).state);
    expect(spoken(finishSession(s, lesson))).toEqual([]);
  });
});
