import { describe, expect, it } from 'vitest';
import type { CourseBundle, DialogueLine, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import {
  CHECKPOINT_PASS_SCORE,
  advance,
  checkpointLesson,
  checkpointScore,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  submit,
  type Answer,
  type AnswerContext,
  type SessionState,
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

/** A checkpoint of `n` user select lines; line i is about word i % 5 (option 0 is right, option 1 is wrong). */
function checkpointOf(n: number): Lesson {
  const lines: DialogueLine[] = Array.from({ length: n }, (_, i) => ({
    speaker: 'user',
    text: ar(WORDS[i % WORDS.length]!),
    userTask: 'select',
    options: [ar(WORDS[i % WORDS.length]!), ar('خطأ')],
    answer: 0,
  }));
  return {
    id: 'checkpoint.u01',
    type: 'real_life',
    newItems: [],
    reviewItems: [],
    exercises: [{ kind: 'dialogue', lines }],
  };
}

/** Answer line i right unless `missed` has it. */
const answers = (n: number, missed: ReadonlySet<number>): Answer => ({
  kind: 'dialogue',
  lines: Array.from({ length: n }, (_, i) => ({ kind: 'choice', index: missed.has(i) ? 1 : 0 }) as const),
});

function firstTry(n: number, missed: ReadonlySet<number>): { s: SessionState; lesson: Lesson } {
  const lesson = checkpointOf(n);
  const s = submit(createSession(lesson, open), answers(n, missed), ctx).state;
  return { s, lesson };
}

describe('checkpoint gate', () => {
  it('passes at 70%', () => {
    expect(CHECKPOINT_PASS_SCORE).toBe(0.7);
  });

  it('0.69 fails and 0.70 passes (100 lines)', () => {
    const miss = (k: number) => new Set(Array.from({ length: k }, (_, i) => i));
    for (const [missed, score, passed] of [
      [31, 0.69, false],
      [30, 0.7, true],
      [29, 0.71, true],
    ] as const) {
      const { s, lesson } = firstTry(100, miss(missed));
      expect(checkpointScore(s)).toBeCloseTo(score, 10);
      const summary = finishSession(s, lesson);
      expect(summary.checkpoint!.passed, `${missed} missed`).toBe(passed);
      expect(summary.checkpoint!.score).toBeCloseTo(score, 10);
    }
  });

  it('7 of 10 passes exactly, 6 of 10 fails, 10 of 10 and 0 of 10 are the extremes', () => {
    const results = [0, 3, 4, 10].map((k) => {
      const { s, lesson } = firstTry(10, new Set(Array.from({ length: k }, (_, i) => i)));
      return finishSession(s, lesson).checkpoint!;
    });
    expect(results.map((r) => [r.score, r.passed])).toEqual([
      [1, true],
      [0.7, true],
      [0.6, false],
      [0, false],
    ]);
  });

  it('missedItems are the items of the lines missed on the first try, in dialogue order, once each', () => {
    // Lines 1, 6 (both "شوي") and 2 are missed.
    const { s, lesson } = firstTry(10, new Set([2, 1, 6]));
    expect(finishSession(s, lesson).checkpoint).toEqual({
      score: 0.7,
      passed: true,
      assessed: true,
      missedItems: ['w.shway', 'w.ana'],
      assessedLines: 10,
      fromMemory: 0,
    });
    const all = firstTry(10, new Set([0, 1, 2, 3, 4])).s;
    expect(finishSession(all, lesson).checkpoint!.missedItems).toEqual(['w.shukran', 'w.shway', 'w.ana', 'w.falastin', 'w.marhaba']);
  });

  it('the dialogue is not replayed after a miss, and the score is the first attempt', () => {
    const lesson = checkpointOf(10);
    const s = advance(submit(createSession(lesson, open), answers(10, new Set([0, 1, 2, 3])), ctx).state);
    expect(isFinished(s)).toBe(true); // the player lets the learner fix a line in place; nothing is re-queued
    const cp = finishSession(s, lesson).checkpoint!;
    expect(cp.score).toBe(0.6);
    expect(cp.passed).toBe(false);
    expect(cp.missedItems).toEqual(['w.shukran', 'w.shway', 'w.ana', 'w.falastin']);
  });

  it("'I don't know' misses every line", () => {
    const lesson = checkpointOf(5);
    const s = submit(createSession(lesson, open), { kind: 'dont_know' }, ctx).state;
    expect(finishSession(s, lesson).checkpoint).toEqual({ score: 0, passed: false, assessed: true, missedItems: ids, assessedLines: 5, fromMemory: 0 });
  });

  it('scores 0 before anything is answered; a session with no user line (mic off) is an unassessed pass (ADR 0003: never block)', () => {
    const lesson = checkpointOf(4);
    expect(checkpointScore(createSession(lesson, open))).toBe(0);
    const speaking: Lesson = {
      ...lesson,
      exercises: [{ kind: 'dialogue', lines: [{ speaker: 'user', text: ar('شكرا'), userTask: 'speak' }] }],
    };
    const quiet = createSession(speaking, { skipSpeaking: true, skipListening: false });
    expect(quiet.exercises).toHaveLength(0);
    expect(finishSession(quiet, speaking).checkpoint).toEqual({ score: 1, passed: true, assessed: false, missedItems: [] });
  });

  it('is reported for checkpoint lessons only', () => {
    const lesson = checkpointOf(3);
    const s = submit(createSession(lesson, open), answers(3, new Set()), ctx).state;
    expect(finishSession(s, lesson)).toHaveProperty('checkpoint');
    expect(finishSession(s, { ...lesson, id: 'u01.l1' })).not.toHaveProperty('checkpoint');
    const plain: Exercise = { kind: 'type_ar', promptHe: 'x', answers: ['شوي'] };
    const normal: Lesson = { ...lesson, id: 'u01.l2', type: 'frame', exercises: [plain] };
    expect(finishSession(createSession(normal, open), normal)).not.toHaveProperty('checkpoint');
  });

  it('keeps the summary fields of a checkpoint (accuracy, xp v2 for a failed try, grades)', () => {
    const { s, lesson } = firstTry(10, new Set([0, 1, 2, 3]));
    const summary = finishSession(s, lesson);
    expect(summary.accuracy).toBe(0);
    expect(summary.graded).toBe(1);
    expect(summary.xp).toBe(5);
    expect(Object.keys(summary).sort()).toEqual(['accuracy', 'checkpoint', 'firstTryCorrect', 'graded', 'itemGrades', 'longestCorrectRun', 'newItemsLearned', 'xp']);
  });
});

describe('checkpoint gate on the real course', () => {
  const units = bundle.units.filter((u) => u.checkpoint);
  const realCtx = (g: 'm' | 'f'): AnswerContext => ({ addressGender: g, lexicon: bundle.lexicon });

  it('has checkpoints', () => expect(units.length).toBeGreaterThan(0));

  it('every unit checkpoint passes with the authored answers and fails with none', () => {
    for (const unit of units) {
      const lesson = checkpointLesson(unit)!;
      for (const g of ['m', 'f'] as const) {
        const c = realCtx(g);
        let s = createSession(lesson, open);
        while (!isFinished(s)) {
          const cur = current(s)!;
          if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, c), c).state;
          s = advance(s);
        }
        const lines = lesson.exercises.flatMap((e) => (e.kind === 'dialogue' ? e.lines : [])).filter((l) => l.speaker === 'user' && l.userTask);
        const sayLines = lines.filter((l) => l.userTask === 'say').length;
        expect(finishSession(s, lesson).checkpoint, `${unit.id} (${g})`).toEqual({
          score: 1,
          passed: true,
          assessed: true,
          missedItems: [],
          assessedLines: lines.length,
          fromMemory: sayLines,
        });
        const failed = submit(createSession(lesson, open), { kind: 'dont_know' }, c).state;
        const cp = finishSession(failed, lesson).checkpoint!;
        expect(cp.passed, unit.id).toBe(false);
        expect(cp.score).toBe(0);
        expect(cp.missedItems.length, unit.id).toBeGreaterThan(0);
      }
    }
  });
});
