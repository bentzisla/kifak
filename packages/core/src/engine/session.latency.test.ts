import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import {
  advance,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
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

const lessonOf = (exercises: Exercise[]): Lesson => ({ id: 't.l2', type: 'frame', newItems: [], reviewItems: [], exercises });
const typedAr = (text: string): Answer => ({ kind: 'typed', mode: 'ar', text });
const typeArAs = (promptHe: string, ...answers: string[]): Exercise => ({ kind: 'type_ar', promptHe, answers });
const typeAr = (...answers: string[]): Exercise => typeArAs('typed prompt', ...answers);
const translate: Exercise = { kind: 'translate_select', promptHe: 'choice prompt', options: [ar('شوي'), ar('أنا')], answer: 0 };
const readSelect: Exercise = { kind: 'read_select', prompt: ar('شوي'), options: ['a', 'b'], answer: 0 };
const takes = (ms: number): AnswerTiming => ({ shownAt: 1_000_000, answeredAt: 1_000_000 + ms });

const MEDIAN: SessionOptions = { medianLatencyMs: { type_ar: 4000, tile_build: 6000, translate_select: 3000, speak: 5000 } };

/** First attempts only; a miss is re-queued and answered right (or with `retry`) without timing. */
function gradesAfter(
  exercises: Exercise[],
  firsts: { answer: Answer; ms?: number }[],
  /** Default: the personal medians above; `null`: no createSession opts at all. */
  opts: SessionOptions | null = MEDIAN,
  retry?: Answer,
): { grades: Record<string, string>; summary: ReturnType<typeof finishSession>; s: SessionState } {
  const lesson = lessonOf(exercises);
  let s = createSession(lesson, open, opts ?? undefined);
  let i = 0;
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      const f = cur.isRetry ? undefined : firsts[i++]!;
      const answer = f ? f.answer : (retry ?? correctAnswerFor(cur.exercise, ctx));
      s = submit(s, answer, ctx, f?.ms === undefined ? undefined : takes(f.ms)).state;
    }
    s = advance(s);
  }
  const summary = finishSession(s, lesson);
  return { grades: Object.fromEntries(summary.itemGrades.map((g) => [g.itemId, g.grade])), summary, s };
}

const typedAnswer = typedAr('شوي');

describe('latency grades: production kinds', () => {
  const gradeOf = (ms: number | undefined, opts?: SessionOptions | null) =>
    gradesAfter([typeAr('شوي')], [{ answer: typedAnswer, ms }], opts).grades['w.shway'];

  it('faster than 0.5 x the median is easy (the boundary is not)', () => {
    expect(gradeOf(1999)).toBe('easy');
    expect(gradeOf(0)).toBe('easy');
    expect(gradeOf(2000)).toBe('good');
    expect(gradeOf(4000)).toBe('good');
  });

  it('slower than 2.5 x the median is hard (the boundary is not)', () => {
    expect(gradeOf(10_001)).toBe('hard');
    expect(gradeOf(10_000)).toBe('good');
  });

  it('needs timing and a personal median for the kind', () => {
    expect(gradeOf(undefined)).toBe('good');
    expect(gradeOf(100, {})).toBe('good');
    expect(gradeOf(100, { medianLatencyMs: {} })).toBe('good');
    expect(gradeOf(100, { medianLatencyMs: { tile_build: 6000 } })).toBe('good');
    expect(gradeOf(100, { medianLatencyMs: { type_ar: 0 } })).toBe('good');
    expect(gradeOf(10_000_000, null)).toBe('good');
    expect(gradeOf(1, null)).toBe('good');
  });

  it('a wrong answer is again however fast, an almost answer is hard however fast', () => {
    expect(gradesAfter([typeAr('شوي')], [{ answer: typedAr('خطأ'), ms: 100 }]).grades['w.shway']).toBe('again');
    const almost = gradesAfter([typeAr('فلسطين')], [{ answer: typedAr('فلسطيم'), ms: 100 }]);
    expect(almost.s.firstTry[0]).toBe('almost');
    expect(almost.grades['w.falastin']).toBe('hard');
  });

  it('a miss then a fast right retry stays again', () => {
    const { grades } = gradesAfter([typeAr('شوي')], [{ answer: typedAr('خطأ'), ms: 100 }], MEDIAN, typedAnswer);
    expect(grades['w.shway']).toBe('again');
  });

  it('only the first try is timed: a slow first answer then a fast retry is again, not easy', () => {
    const lesson = lessonOf([typeAr('شوي')]);
    let s = createSession(lesson, open, MEDIAN);
    s = advance(submit(s, typedAr('خطأ'), ctx, takes(9000)).state);
    s = advance(submit(s, typedAnswer, ctx, takes(100)).state);
    const summary = finishSession(s, lesson);
    // The wrong first try is classified (ADR 0018 §2): not a lexicon item, not MSA, so `other`.
    expect(summary.itemGrades).toEqual([{ itemId: 'w.shway', grade: 'again', mistake: { type: 'other' } }]);
    expect(summary.latencies).toEqual([{ kind: 'type_ar', ms: 9000, firstTryCorrect: false }]);
  });

  it('applies to every item a sentence credits (whole text and constituents)', () => {
    const { grades } = gradesAfter([typeAr('أنا شوي')], [{ answer: typedAr('أنا شوي'), ms: 500 }]);
    expect(grades).toEqual({ 'w.ana': 'easy', 'w.shway': 'easy' });
    expect(gradesAfter([typeAr('أنا شوي')], [{ answer: typedAr('أنا شوي'), ms: 20_000 }]).grades).toEqual({ 'w.ana': 'hard', 'w.shway': 'hard' });
  });

  it('tile_build and listen_type count as production, with their own medians', () => {
    const tiles: Exercise = { kind: 'tile_build', promptHe: 'x', answer: ar('أنا شوي'), distractors: ['هو'] };
    const tileAnswer: Answer = { kind: 'tiles', tiles: ['أنا', 'شوي'] };
    expect(gradesAfter([tiles], [{ answer: tileAnswer, ms: 2999 }]).grades['w.shway']).toBe('easy');
    expect(gradesAfter([tiles], [{ answer: tileAnswer, ms: 3000 }]).grades['w.shway']).toBe('good');
    const dictation: Exercise = { kind: 'listen_type', audio: 'w.shukran', answers: ['شكرا'] };
    const opts = { medianLatencyMs: { listen_type: 4000 } };
    expect(gradesAfter([dictation], [{ answer: typedAr('شكرا'), ms: 1000 }], opts).grades['w.shukran']).toBe('easy');
  });

  it('type_translit shows the Arabic: a clean pass grades nothing, however fast (ADR 0019 §3)', () => {
    const e: Exercise = { kind: 'type_translit', prompt: ar('شوي'), answers: ['شوي'] };
    const opts = { medianLatencyMs: { type_translit: 4000 } };
    expect(gradesAfter([e], [{ answer: { kind: 'typed', mode: 'translit', text: 'شوي' }, ms: 1000 }], opts).grades['w.shway']).toBeUndefined();
  });
});

describe('latency grades: choice kinds', () => {
  // A right choice is recognition and grades `hard` anyway (ADR 0019 §3), so the latency rule is read off the `slow` flag.
  const gradeOf = (e: Exercise, ms: number | undefined, opts?: SessionOptions | null) =>
    gradesAfter([e], [{ answer: { kind: 'choice', index: 0 }, ms }], opts).s.itemOutcomes['w.shway']?.slow ? 'hard' : 'good';

  it('a first-try correct choice after more than 12 s is hard even without a median', () => {
    for (const e of [translate, readSelect]) {
      expect(gradeOf(e, 12_001, {})).toBe('hard');
      expect(gradeOf(e, 12_001, null)).toBe('hard');
      expect(gradeOf(e, 12_000, {})).toBe('good');
      expect(gradeOf(e, 3000, {})).toBe('good');
    }
  });

  it('with a median the 2.5 x rule also applies, and a choice is never easy', () => {
    expect(gradeOf(translate, 7501, MEDIAN)).toBe('hard');
    expect(gradeOf(translate, 7500, MEDIAN)).toBe('good');
    expect(gradeOf(translate, 10, MEDIAN)).toBe('good');
  });

  it('a wrong choice is again however slow', () => {
    const { grades } = gradesAfter([translate], [{ answer: { kind: 'choice', index: 1 }, ms: 20_000 }], MEDIAN, { kind: 'choice', index: 0 });
    expect(grades['w.shway']).toBe('again');
  });
});

describe('latency grades: precedence across exercises', () => {
  it('slow in one exercise beats easy in another; wrong beats both', () => {
    const fast = { answer: typedAnswer, ms: 100 };
    const slow = { answer: typedAnswer, ms: 20_000 };
    expect(gradesAfter([typeAr('شوي'), typeAr('شوي')], [fast, slow]).grades['w.shway']).toBe('hard');
    expect(gradesAfter([typeAr('شوي'), typeAr('شوي')], [slow, fast]).grades['w.shway']).toBe('hard');
    expect(gradesAfter([typeAr('شوي'), typeAr('شوي')], [fast, fast]).grades['w.shway']).toBe('easy');
    expect(gradesAfter([typeAr('شوي'), typeAr('شوي')], [fast, { answer: typedAr('خطأ'), ms: 100 }], MEDIAN, typedAnswer).grades['w.shway']).toBe('again');
  });
});

describe('finishSession latencies', () => {
  it('lists one sample per first-try answer with the kind the learner saw', () => {
    const lesson = lessonOf([{ kind: 'intro_card', item: 'w.shway' }, typeAr('شوي'), translate, readSelect]);
    let s = createSession(lesson, open, MEDIAN);
    s = advance(s);
    s = advance(submit(s, typedAnswer, ctx, takes(1500)).state);
    s = advance(submit(s, { kind: 'choice', index: 1 }, ctx, takes(2500)).state); // wrong
    s = advance(submit(s, { kind: 'choice', index: 0 }, ctx, takes(900)).state);
    s = advance(submit(s, { kind: 'choice', index: 0 }, ctx, takes(300)).state); // the retry of translate
    expect(finishSession(s, lesson).latencies).toEqual([
      { kind: 'type_ar', ms: 1500, firstTryCorrect: true },
      { kind: 'translate_select', ms: 2500, firstTryCorrect: false },
      { kind: 'read_select', ms: 900, firstTryCorrect: true },
    ]);
  });

  it('names a transformed exercise by its shown kind', () => {
    const lesson = lessonOf([translate]);
    const levels = { recognition: 1, production: 0, listening: 0, speaking: 0 } as const;
    let s = createSession(lesson, open, { levels, lexicon, medianLatencyMs: { type_ar: 4000 } });
    s = advance(submit(s, typedAnswer, ctx, takes(1000)).state);
    const summary = finishSession(s, lesson);
    expect(summary.latencies).toEqual([{ kind: 'type_ar', ms: 1000, firstTryCorrect: true }]);
    expect(summary.itemGrades).toEqual([{ itemId: 'w.shway', grade: 'easy' }]);
  });

  it('skips answers without usable timing and never lists a dialogue', () => {
    const dialogue: Exercise = {
      kind: 'dialogue',
      lines: [{ speaker: 'user', text: ar('شكرا'), userTask: 'select', options: [ar('شكرا'), ar('شوي')], answer: 0 }],
    };
    const lesson = lessonOf([typeAr('شوي'), typeArAs('second', 'شوي'), typeArAs('third', 'شوي'), dialogue]);
    let s = createSession(lesson, open, MEDIAN);
    s = advance(submit(s, typedAnswer, ctx).state); // no timing
    s = advance(submit(s, typedAnswer, ctx, { shownAt: 5000, answeredAt: 4000 }).state); // goes backwards
    s = advance(submit(s, typedAnswer, ctx, { shownAt: Number.NaN, answeredAt: 4000 }).state);
    s = advance(submit(s, { kind: 'dialogue', lines: [{ kind: 'choice', index: 0 }] }, ctx, takes(30_000)).state);
    const summary = finishSession(s, lesson);
    expect(summary.latencies).toEqual([]);
    expect(summary.itemGrades.find((g) => g.itemId === 'w.shway')?.grade).toBe('good');
  });
});
