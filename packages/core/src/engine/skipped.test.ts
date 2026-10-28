import { describe, expect, it } from 'vitest';
import type { CourseBundle, DialogueLine, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { checkpointXp } from '../progress/xp';
import {
  advance,
  checkAnswer,
  checkpointAssessed,
  checkpointLesson,
  checkpointScore,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  progress,
  resolveGender,
  submit,
  type Answer,
  type AnswerContext,
  type SimpleAnswer,
} from './index';

const bundle = course as unknown as CourseBundle;
const ar = (text: string) => ({ ar: text, heTranslit: text });
const WORDS = ['شكرا', 'شوي', 'أنا', 'فلسطين', 'مرحبا'];
const ids = ['w.shukran', 'w.shway', 'w.ana', 'w.falastin', 'w.marhaba'];
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  WORDS.map((w, i) => [
    ids[i]!,
    { id: ids[i]!, kind: 'word', he: ['x'], text: ar(w), audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' } as LexiconItem,
  ]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };
const micOff = { skipSpeaking: true, skipListening: false };

const skipped: SimpleAnswer = { kind: 'skipped' };
const stt = (i: number): SimpleAnswer => ({ kind: 'stt', transcript: WORDS[i % WORDS.length]! });
const wrongStt: SimpleAnswer = { kind: 'dont_know' };

/** A dialogue of `n` user speak lines; line i is about word i % 5. */
function speakLines(n: number): DialogueLine[] {
  return Array.from({ length: n }, (_, i) => ({ speaker: 'user', text: ar(WORDS[i % WORDS.length]!), userTask: 'speak' }));
}
const checkpointOf = (lines: DialogueLine[]): Lesson => ({
  id: 'checkpoint.u01',
  type: 'real_life',
  newItems: [],
  reviewItems: [],
  exercises: [{ kind: 'dialogue', lines }],
});
const lessonOf = (exercises: Exercise[], over: Partial<Lesson> = {}): Lesson => ({
  id: 'u01.l5',
  type: 'frame',
  newItems: [],
  reviewItems: [],
  exercises,
  ...over,
});

/** `n` speak lines answered per `spec`: s = skipped, r = right, w = wrong (in order, repeating the last letter). */
function answered(spec: string, n = spec.length): { lesson: Lesson; answer: Answer } {
  const lines = speakLines(n);
  const pick = (i: number): SimpleAnswer => {
    const c = spec[Math.min(i, spec.length - 1)]!;
    return c === 's' ? skipped : c === 'r' ? stt(i) : wrongStt;
  };
  return { lesson: checkpointOf(lines), answer: { kind: 'dialogue', lines: lines.map((_, i) => pick(i)) } };
}
function result(spec: string) {
  const { lesson, answer } = answered(spec);
  const s = submit(createSession(lesson, open), answer, ctx).state;
  return { s, lesson, summary: finishSession(s, lesson) };
}

describe('checkAnswer with a skipped answer', () => {
  it('a skipped speak / speak_respond is correct, flagged, and has nothing to say about the learner', () => {
    const speak: Exercise = { kind: 'speak', target: ar('شكرا') };
    const respond: Exercise = { kind: 'speak_respond', questionAudio: ar('كيف'), promptHe: 'x', expected: [ar('شكرا')] };
    for (const e of [speak, respond]) {
      expect(checkAnswer(e, skipped, ctx)).toEqual({ verdict: 'correct', correctAnswer: ar('شكرا'), skipped: true });
    }
    expect(checkAnswer(speak, { kind: 'self', ok: true }, ctx)).not.toHaveProperty('skipped');
  });

  it('a skipped dialogue speak line is flagged per line; the dialogue is skipped only when every user line is', () => {
    const d: Exercise = {
      kind: 'dialogue',
      lines: [
        { speaker: 'samira', text: ar('مرحبا') },
        { speaker: 'user', text: ar('شكرا'), userTask: 'speak' },
        { speaker: 'user', text: ar('شوي'), userTask: 'speak' },
      ],
    };
    const some = checkAnswer(d, { kind: 'dialogue', lines: [skipped, wrongStt] }, ctx);
    expect(some.verdict).toBe('wrong');
    expect(some.lines!.map((l) => [l.verdict, l.skipped === true])).toEqual([['correct', true], ['wrong', false]]);
    expect(some).not.toHaveProperty('skipped');
    const all = checkAnswer(d, { kind: 'dialogue', lines: [skipped, skipped] }, ctx);
    expect(all).toMatchObject({ verdict: 'correct', skipped: true });
    expect(all.lines!.every((l) => l.skipped)).toBe(true);
  });

  it('is allowed for speaking only: every other exercise or line kind throws', () => {
    const others: Exercise[] = [
      { kind: 'type_ar', promptHe: 'x', answers: ['شكرا'] },
      { kind: 'translate_select', promptHe: 'x', options: [ar('شكرا'), ar('شوي')], answer: 0 },
      { kind: 'listen_select', prompt: 'w.shukran', options: ['a', 'b'], answer: 0 },
      { kind: 'tile_build', promptHe: 'x', answer: ar('أنا شوي'), distractors: [] },
      { kind: 'match_pairs', pairs: [{ ar: ar('شكرا'), he: 'x' }, { ar: ar('شوي'), he: 'y' }] },
      { kind: 'dialogue', lines: [{ speaker: 'user', text: ar('شكرا'), userTask: 'select', options: [ar('شكرا'), ar('شوي')], answer: 0 }] },
      { kind: 'dialogue', lines: [{ speaker: 'user', text: ar('شكرا'), userTask: 'tile_build' }] },
    ];
    for (const e of others) {
      const a: Answer = e.kind === 'dialogue' ? { kind: 'dialogue', lines: [skipped] } : skipped;
      expect(() => checkAnswer(e, a, ctx), e.kind).toThrow();
    }
  });
});

describe('skipped lines in a session', () => {
  const dialogue: Exercise = {
    kind: 'dialogue',
    lines: [
      { speaker: 'samira', text: ar('مرحبا') },
      { speaker: 'user', text: ar('شكرا'), userTask: 'speak' },
      { speaker: 'user', text: ar('شوي'), userTask: 'select', options: [ar('شوي'), ar('أنا')], answer: 0 },
    ],
  };

  it('records no item outcome for a skipped line, and grades the line next to it normally', () => {
    const lesson = lessonOf([dialogue]);
    const r = submit(createSession(lesson, open), { kind: 'dialogue', lines: [skipped, { kind: 'choice', index: 0 }] }, ctx);
    expect(r.result.verdict).toBe('correct');
    expect(Object.keys(r.state.itemOutcomes)).toEqual(['w.shway']);
    const summary = finishSession(r.state, lesson);
    expect(summary.itemGrades).toEqual([{ itemId: 'w.shway', grade: 'hard', recognitionOnly: true }]); // a select line is recognition (ADR 0019 §3)
    expect(summary.accuracy).toBe(1);
  });

  it('a skipped line leaves its items ungraded even when the line next to it is wrong', () => {
    const lesson = lessonOf([dialogue]);
    const s = submit(createSession(lesson, open), { kind: 'dialogue', lines: [skipped, { kind: 'choice', index: 1 }] }, ctx).state;
    expect(Object.keys(s.itemOutcomes)).toEqual(['w.shway']);
    expect(s.itemOutcomes['w.shway']).toMatchObject({ wrong: true });
    expect(s.queue).toHaveLength(1); // the dialogue is not replayed: the player lets the learner fix the line in place
  });

  it('a skipped standalone speak is not re-queued, not graded, not in accuracy or skill outcomes', () => {
    const lesson = lessonOf([{ kind: 'speak', target: ar('شكرا') }, { kind: 'type_ar', promptHe: 'x', answers: ['شوي'] }]);
    let s = createSession(lesson, open, {});
    expect(s.totalGraded).toBe(2);
    const first = submit(s, skipped, ctx);
    expect(first.result.skipped).toBe(true);
    s = advance(first.state);
    expect(s.queue).toHaveLength(2);
    expect(s.totalGraded).toBe(1);
    expect(s.itemOutcomes).toEqual({});
    expect(progress(s)).toBe(0);
    s = advance(submit(s, { kind: 'typed', mode: 'ar', text: 'شوي' }, ctx).state);
    expect(isFinished(s)).toBe(true);
    expect(progress(s)).toBe(1);
    const summary = finishSession(s, lesson);
    expect(summary.graded).toBe(1);
    expect(summary.accuracy).toBe(1);
    expect(summary.itemGrades.map((g) => g.itemId)).toEqual(['w.shway']);
    expect(summary.skillOutcomes!.map((o) => o.skill)).toEqual(['production']);
  });

  it('skipped lines give no skill outcome; "I said it right" still counts at half weight', () => {
    const lesson = lessonOf([
      { kind: 'dialogue', lines: [
        { speaker: 'user', text: ar('شكرا'), userTask: 'speak' },
        { speaker: 'user', text: ar('شوي'), userTask: 'speak' },
      ] },
    ]);
    const s = submit(createSession(lesson, open, {}), { kind: 'dialogue', lines: [skipped, { kind: 'self', ok: true }] }, ctx).state;
    expect(finishSession(s, lesson).skillOutcomes).toEqual([{ skill: 'speaking', firstTryCorrect: true, weight: 0.5 }]);
  });

  it('an all-skipped dialogue is out of the accuracy and skill counts, and the lesson still finishes', () => {
    const lesson = lessonOf([
      { kind: 'dialogue', lines: speakLines(2) },
      { kind: 'type_ar', promptHe: 'x', answers: ['شوي'] },
    ]);
    let s = submit(createSession(lesson, open, {}), { kind: 'dialogue', lines: [skipped, skipped] }, ctx).state;
    expect(s.totalGraded).toBe(1);
    expect(s.itemOutcomes).toEqual({});
    s = advance(s);
    s = advance(submit(s, { kind: 'typed', mode: 'ar', text: 'خطا' }, ctx).state);
    while (!isFinished(s)) {
      const cur = current(s)!;
      if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state;
      s = advance(s);
    }
    const summary = finishSession(s, lesson);
    expect(summary.graded).toBe(1);
    expect(summary.accuracy).toBe(0);
    expect(summary.skillOutcomes!.map((o) => o.skill)).toEqual(['production']);
  });
});

describe('checkpoint with skipped lines (ADR 0003: never block the learner)', () => {
  it('skipped lines are out of the denominator: 5 right + 2 wrong + 3 skipped is 5/7, which passes', () => {
    const { summary } = result('rrrrrwwsss');
    expect(summary.checkpoint!.assessed).toBe(true);
    expect(summary.checkpoint!.score).toBeCloseTo(5 / 7, 10);
    expect(summary.checkpoint!.passed).toBe(true);
  });

  it('4 right + 3 wrong + 3 skipped is 4/7, which fails', () => {
    const { s, summary } = result('rrrrwwwsss');
    expect(checkpointScore(s)).toBeCloseTo(4 / 7, 10);
    expect(summary.checkpoint).toMatchObject({ passed: false, assessed: true });
    expect(summary.checkpoint!.score).toBeCloseTo(4 / 7, 10);
  });

  it('7 of 10 assessed passes exactly (a 13-line checkpoint with 3 skipped); 6 of 10 fails', () => {
    expect(result('rrrrrrrwwwsss').summary.checkpoint).toMatchObject({ score: 0.7, passed: true, assessed: true });
    expect(result('rrrrrrwwwwsss').summary.checkpoint).toMatchObject({ score: 0.6, passed: false, assessed: true });
  });

  it('missedItems list only the assessed lines that were wrong, never a skipped line', () => {
    // Lines: 0 shukran right, 1 shway wrong, 2 ana skipped, 3 falastin wrong, 4 marhaba skipped.
    const { summary } = result('rwsws');
    expect(summary.checkpoint!.missedItems).toEqual(['w.shway', 'w.falastin']);
  });

  it('every line skipped is an unassessed pass: score 1, passed, nothing missed', () => {
    const { s, summary } = result('sssss');
    expect(summary.checkpoint).toEqual({ score: 1, passed: true, assessed: false, missedItems: [] });
    expect(checkpointAssessed(s)).toBe(false);
    expect(Object.keys(s.itemOutcomes)).toEqual([]);
    expect(summary.itemGrades).toEqual([]);
  });

  it('the skipSpeaking pref drops the speaking dialogue: unassessed pass, as before nothing is graded', () => {
    const lesson = checkpointOf(speakLines(5));
    const s = createSession(lesson, micOff);
    expect(s.exercises).toHaveLength(0);
    const summary = finishSession(s, lesson);
    expect(summary.checkpoint).toEqual({ score: 1, passed: true, assessed: false, missedItems: [] });
    expect(summary.itemGrades).toEqual([]);
  });

  it('a checkpoint that is not yet answered still scores 0 and counts as assessed', () => {
    const s = createSession(checkpointOf(speakLines(5)), open);
    expect(checkpointScore(s)).toBe(0);
    expect(checkpointAssessed(s)).toBe(true);
    expect(finishSession(s, checkpointOf(speakLines(5))).checkpoint).toMatchObject({ score: 0, passed: false, assessed: true });
  });

  it('a skipped line stays unassessed; the dialogue is not replayed after a miss', () => {
    const lines = speakLines(4);
    const lesson = checkpointOf(lines);
    const s = advance(submit(createSession(lesson, open), { kind: 'dialogue', lines: [skipped, stt(1), wrongStt, wrongStt] }, ctx).state);
    expect(isFinished(s)).toBe(true);
    const cp = finishSession(s, lesson).checkpoint!;
    expect(cp.score).toBeCloseTo(1 / 3, 10);
    expect(cp.passed).toBe(false);
    expect(cp.missedItems).toEqual(['w.ana', 'w.falastin']);
  });

  it('checkpointXp: an unassessed pass is worth 5, an assessed pass 15', () => {
    const unassessed = result('sss').summary.checkpoint!;
    expect(checkpointXp(unassessed.passed, unassessed.assessed)).toBe(5);
    expect(checkpointXp(true, false)).toBe(5);
    const passed = result('rrrr').summary.checkpoint!;
    expect(checkpointXp(passed.passed, passed.assessed)).toBe(15);
  });
});

describe('real course checkpoints with the mic off', () => {
  const units = bundle.units.filter((u) => u.checkpoint);
  const realCtx: AnswerContext = { addressGender: 'm', lexicon: bundle.lexicon };

  it('with the mic off a checkpoint stays: its situation lines are say lines (ADR 0021 §4), typed and assessed', () => {
    for (const unit of units) {
      const lesson = checkpointLesson(unit)!;
      const lines = lesson.exercises.flatMap((e) => (e.kind === 'dialogue' ? e.lines : [])).filter((l) => l.speaker === 'user' && l.userTask);
      // Every authored speak turn has a hintHe, so none is left to drop the dialogue.
      expect(lines.filter((l) => l.userTask === 'speak'), unit.id).toEqual([]);
      const s = createSession(lesson, micOff);
      expect(s.exercises, unit.id).toHaveLength(1);
      const answers: SimpleAnswer[] = lines.map((l) =>
        l.userTask === 'say'
          ? { kind: 'typed', mode: 'ar', text: resolveGender(l.text, 'm').ar }
          : (correctAnswerFor({ kind: 'dialogue', lines: [l] }, realCtx) as Extract<Answer, { kind: 'dialogue' }>).lines[0]!,
      );
      const cp = finishSession(submit(s, { kind: 'dialogue', lines: answers }, realCtx).state, lesson).checkpoint!;
      expect(cp, unit.id).toMatchObject({ score: 1, passed: true, assessed: true, missedItems: [], assessedLines: lines.length });
      expect(cp.fromMemory, unit.id).toBe(lines.filter((l) => l.userTask === 'say').length);
    }
  });

  it('skipping every recall line (the UI path) assesses only the other lines', () => {
    for (const unit of units) {
      const lesson = checkpointLesson(unit)!;
      const userLines = lesson.exercises.flatMap((e) => (e.kind === 'dialogue' ? e.lines : [])).filter((t) => t.speaker === 'user' && t.userTask !== undefined);
      const answers: SimpleAnswer[] = userLines.map((l) =>
        l.userTask === 'say'
          ? skipped
          : (correctAnswerFor({ kind: 'dialogue', lines: [l] }, realCtx) as Extract<Answer, { kind: 'dialogue' }>).lines[0]!,
      );
      const s = submit(createSession(lesson, open), { kind: 'dialogue', lines: answers }, realCtx).state;
      const assessed = userLines.filter((l) => l.userTask !== 'say').length;
      const expected = assessed ? { score: 1, passed: true, assessed: true, missedItems: [], assessedLines: assessed, fromMemory: 0 } : { score: 1, passed: true, assessed: false, missedItems: [] };
      expect(finishSession(s, lesson).checkpoint, unit.id).toEqual(expected);
    }
  });
});

describe('finishSession spokenAnswers (ADR 0016 §2)', () => {
  /** Plays every exercise: `pick` may answer it, else it gets its correct answer (so nothing is re-queued forever). */
  function play(lesson: Lesson, pick: (kind: Exercise['kind']) => Answer | undefined = () => undefined, prefs = open) {
    let s = createSession(lesson, prefs, {});
    for (let guard = 0; !isFinished(s) && guard < 50; guard++) {
      const cur = current(s)!;
      if (isGraded(cur.exercise)) s = submit(s, pick(cur.exercise.kind) ?? correctAnswerFor(cur.exercise, ctx), ctx).state;
      s = advance(s);
    }
    expect(isFinished(s)).toBe(true);
    return finishSession(s, lesson);
  }

  const lesson = lessonOf([
    { kind: 'speak', target: ar('شكرا') },
    { kind: 'speak', target: ar('شوي') },
    { kind: 'say_he_to_ar', promptHe: 'x', target: ar('أنا') },
    { kind: 'type_ar', promptHe: 'x', answers: ['فلسطين'] },
  ]);

  it('counts the speaking exercises that were said, "I said it right" included', () => {
    expect(play(lesson).spokenAnswers).toBe(3);
    expect(play(lesson, (k) => (k === 'type_ar' ? undefined : { kind: 'self', ok: true })).spokenAnswers).toBe(3);
  });

  it('leaves out a skipped speaking exercise', () => {
    let first = true;
    const skipOne = (k: Exercise['kind']): Answer | undefined => {
      if (k !== 'speak' || !first) return undefined;
      first = false;
      return skipped;
    };
    expect(play(lesson, skipOne).spokenAnswers).toBe(2);
  });

  it('counts the dialogue speak lines that were said, not the skipped ones', () => {
    const spokenOf = (spec: string) => {
      const { lesson, answer } = answered(spec);
      return finishSession(submit(createSession(lesson, open, {}), answer, ctx).state, lesson).spokenAnswers;
    };
    expect(spokenOf('rsw')).toBe(2);
    expect(spokenOf('ss')).toBe(0);
  });

  it('is absent when the session tracks nothing (no createSession opts, no timing)', () => {
    expect(result('rr').summary).not.toHaveProperty('spokenAnswers');
  });

  it('counts nothing when speaking is off: say_he_to_ar is typed then', () => {
    expect(play(lesson, undefined, micOff).spokenAnswers).toBe(0);
  });
});
