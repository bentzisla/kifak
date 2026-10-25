import { describe, expect, it } from 'vitest';
import type { ArText, DialogueLine, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import {
  advance,
  checkAnswer,
  checkpointResult,
  createSession,
  finishSession,
  submit,
  type Answer,
  type AnswerContext,
  type SessionState,
} from './index';

// Owner decision 2026-10-18: in `speak`, `speak_respond` and dialogue `speak` lines a pass after a recognizer miss
// (`priorMisses` > 0) is correct for the flow but NOT first-try: accuracy counts a miss, items get `hard`.

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string): ArText => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.shukran', text: ar('شكرا') }),
    item({ id: 'w.katir', text: ar('كتير') }),
    item({ id: 'c.shukran_katir', kind: 'chunk', text: ar('شكرا كتير') }),
    item({ id: 'w.ana', text: ar('أنا') }),
  ].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

const speak: Exercise = { kind: 'speak', target: ar('شكرا كتير') };
const respond: Exercise = { kind: 'speak_respond', questionAudio: ar('شو اسمك'), promptHe: 'ענו', expected: [ar('شكرا كتير')] };
const filler: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['أنا'] };
const lessonOf = (id: string, exercises: Exercise[]): Lesson => ({ id, type: 'frame', newItems: [], reviewItems: [], exercises });

const stt = (transcript: string, priorMisses?: number): Answer => ({ kind: 'stt', transcript, ...(priorMisses === undefined ? {} : { priorMisses }) });
const self = (ok: boolean, priorMisses?: number): Answer => ({ kind: 'self', ok, ...(priorMisses === undefined ? {} : { priorMisses }) });
const gradeOf = (summary: ReturnType<typeof finishSession>, id: string) => summary.itemGrades.find((g) => g.itemId === id)?.grade;

function play(exercise: Exercise, answer: Answer, timing?: { shownAt: number; answeredAt: number }) {
  const lesson = lessonOf('t.l1', [exercise]);
  const r = submit(createSession(lesson, open), answer, ctx, timing);
  return { ...r, lesson, summary: finishSession(advance(r.state), lesson) };
}

describe.each([
  ['speak', speak],
  ['speak_respond', respond],
] as const)('%s: a pass after a recognizer miss is not first-try', (_name, exercise) => {
  it('pass first time: first-try correct, items good', () => {
    const { result, summary, state } = play(exercise, stt('شكرا كتير'));
    expect(result.verdict).toBe('correct');
    expect(result.retried).toBeUndefined();
    expect(state.firstTry[0]).toBe('correct');
    expect(summary.accuracy).toBe(1);
    // ADR 0019 §3: `speak` shows the Arabic, so a clean pass grades nothing; `speak_respond` is recall.
    const clean = exercise.kind === 'speak' ? undefined : 'good';
    expect(gradeOf(summary, 'c.shukran_katir')).toBe(clean);
    expect(gradeOf(summary, 'w.shukran')).toBe(clean);
  });

  it('priorMisses 0 or absent is the same as no miss', () => {
    expect(play(exercise, stt('شكرا كتير', 0)).result.retried).toBeUndefined();
    expect(play(exercise, self(true, 0)).result.retried).toBeUndefined();
  });

  it('pass after one or more misses: still correct for the flow (no re-queue), but a first-try miss and hard items', () => {
    for (const n of [1, 3]) {
      const { result, state, summary } = play(exercise, stt('شكرا كتير', n));
      expect(result.verdict).toBe('correct');
      expect(result.retried).toBe(true);
      expect(state.queue).toHaveLength(1); // not re-queued
      expect(state.firstTry[0]).toBe('wrong');
      expect(state.firstTryInfo[0]!.retried).toBe(true);
      expect(summary.accuracy).toBe(0);
      expect(summary.firstTryCorrect).toBe(0);
      expect(gradeOf(summary, 'c.shukran_katir')).toBe('hard');
      expect(gradeOf(summary, 'w.shukran')).toBe('hard');
      expect(gradeOf(summary, 'w.katir')).toBe('hard');
    }
  });

  it('"I said it right" without a prior miss is first-try correct (speak_respond: hard, a self-judgement, decision D4)', () => {
    const { result, summary } = play(exercise, self(true));
    expect(result.retried).toBeUndefined();
    expect(summary.accuracy).toBe(1);
    expect(gradeOf(summary, 'c.shukran_katir')).toBe(exercise.kind === 'speak' ? undefined : 'hard');
  });

  it('"I said it right" after a miss: not first-try, hard', () => {
    const { result, summary, state } = play(exercise, self(true, 2));
    expect(result.verdict).toBe('correct');
    expect(result.retried).toBe(true);
    expect(state.firstTry[0]).toBe('wrong');
    expect(summary.accuracy).toBe(0);
    expect(gradeOf(summary, 'c.shukran_katir')).toBe('hard');
  });

  it('a retried pass has no latency flag and no latency sample, and counts as a first-try miss for the skill', () => {
    const fast = { shownAt: 0, answeredAt: 1 };
    const { state, summary } = play(exercise, stt('شكرا كتير', 1), fast);
    expect(state.itemOutcomes['c.shukran_katir']).toMatchObject({ easy: false, slow: false, almost: true });
    expect(summary.latencies ?? []).toEqual([]);
  });

  it('a wrong verdict is unchanged by priorMisses (still wrong, re-queued, items again)', () => {
    const { result, state, summary } = play(exercise, self(false, 2));
    expect(result.verdict).toBe('wrong');
    expect(result.retried).toBeUndefined();
    expect(state.queue).toHaveLength(2);
    void summary;
  });

  it('the re-queued attempt of a missed exercise is not first-try either way', () => {
    const lesson = lessonOf('t.l1', [exercise]);
    let s = submit(createSession(lesson, open), self(false), ctx).state;
    s = advance(s);
    s = submit(s, stt('شكرا كتير', 1), ctx).state;
    expect(s.firstTry[0]).toBe('wrong');
  });
});

describe('retried passes and the lesson accuracy', () => {
  it('only the retried exercise counts as a miss', () => {
    const lesson = lessonOf('t.l1', [speak, filler]);
    let s = submit(createSession(lesson, open), stt('شكرا كتير', 1), ctx).state;
    s = advance(s);
    s = submit(s, { kind: 'typed', text: 'أنا', mode: 'ar' }, ctx).state;
    const summary = finishSession(advance(s), lesson);
    expect(summary.accuracy).toBe(0.5);
  });

  it('does not extend or break the in-a-row run', () => {
    const lesson = lessonOf('t.l1', [filler, speak, filler]);
    let s = submit(createSession(lesson, open), { kind: 'typed', text: 'أنا', mode: 'ar' }, ctx).state;
    expect(s.correctRun).toBe(1);
    s = submit(advance(s), stt('شكرا كتير', 1), ctx).state;
    expect(s.correctRun).toBe(1);
  });
});

describe('say_he_to_ar keeps its own rule', () => {
  const say: Exercise = { kind: 'say_he_to_ar', promptHe: 'תודה רבה', target: ar('شكرا كتير') };
  it('ignores priorMisses (only the first recognizer result is ever submitted)', () => {
    const r = checkAnswer(say, stt('شكرا كتير', 2), ctx);
    expect(r.verdict).toBe('correct');
    expect(r.retried).toBeUndefined();
    expect(checkAnswer(say, self(true, 2), ctx).retried).toBeUndefined();
  });
});

describe('dialogue speak lines', () => {
  const lines: DialogueLine[] = [
    { speaker: 'user', text: ar('شكرا'), userTask: 'speak' },
    { speaker: 'user', text: ar('أنا'), userTask: 'speak' },
  ];
  const dialogue: Exercise = { kind: 'dialogue', lines };
  const answer = (a: Answer, b: Answer): Answer => ({ kind: 'dialogue', lines: [a as never, b as never] });

  it('a retried line is correct for the dialogue but not first-try: line result, firstTryInfo, accuracy, items', () => {
    const lesson = lessonOf('t.l1', [dialogue]);
    const { state, result } = submit(createSession(lesson, open), answer(stt('شكرا', 1), stt('أنا')), ctx, { shownAt: 0, answeredAt: 3000 });
    expect(result.verdict).toBe('correct');
    expect(result.retried).toBe(true);
    expect(result.lines![0]!.retried).toBe(true);
    expect(result.lines![1]!.retried).toBeUndefined();
    expect(state.firstTry[0]).toBe('wrong');
    expect(state.firstTryInfo[0]!.lines!.map((l) => !!l.retried)).toEqual([true, false]);
    const summary = finishSession(advance(state), lesson);
    expect(summary.accuracy).toBe(0);
    expect(gradeOf(summary, 'w.shukran')).toBe('hard');
    expect(gradeOf(summary, 'w.ana')).toBe('good');
    const speaking = summary.skillOutcomes?.filter((o) => o.skill === 'speaking') ?? [];
    expect(speaking.map((o) => o.firstTryCorrect)).toEqual([false, true]);
  });

  it('self after a miss on a line: retried; without a miss unchanged', () => {
    const r = checkAnswer(dialogue, answer(self(true, 1), self(true)), ctx);
    expect(r.lines!.map((l) => !!l.retried)).toEqual([true, false]);
  });

  it('the checkpoint score does not credit a line passed after a miss, and its items go to the review', () => {
    const lesson = lessonOf('checkpoint.u01', [dialogue]);
    const { state } = submit(createSession(lesson, open), answer(stt('شكرا', 1), stt('أنا')), ctx);
    const r = checkpointResult(state as SessionState);
    expect(r.assessed).toBe(true);
    expect(r.score).toBeCloseTo(0.5, 10);
    expect(r.missedItems).toContain('w.shukran');
    expect(r.missedItems).not.toContain('w.ana');
    const clean = submit(createSession(lesson, open), answer(stt('شكرا'), stt('أنا')), ctx).state;
    expect(checkpointResult(clean).score).toBe(1);
  });
});
