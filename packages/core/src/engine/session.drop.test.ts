import { describe, expect, it } from 'vitest';
import type { DialogueLine, Exercise, Lesson, LexiconItem } from '@app/content-schema';
import {
  CHECKPOINT_PASS_SCORE,
  advance,
  checkpointResult,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  progress,
  skipListeningFromHere,
  skipSpeakingFromHere,
  submit,
  type Answer,
  type AnswerContext,
  type SessionState,
} from './index';

/*
 * `dropFromHere` (skipSpeakingFromHere / skipListeningFromHere) with the two kinds of slot that are not plain authored
 * exercises: a story (counts one first try per check it asks) and a warm-up slot (placed before the lesson, marked,
 * `authoredIndex` below 0). Plus `checkpointResult` on its own.
 */

type Story = Extract<Exercise, { kind: 'story' }>;

const ar = (text: string) => ({ ar: text, heTranslit: text });
function item(id: string, text: string): LexiconItem {
  return { id, kind: 'word', he: ['x'], text: ar(text), audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' };
}
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [item('w.shukran', 'شكرا'), item('w.shway', 'شوي'), item('w.ana', 'أنا'), item('w.marhaba', 'مرحبا'), item('w.kifak', 'كيفك'), item('w.bikheir', 'بخير')].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };

const typeAr = (a: string): Exercise => ({ kind: 'type_ar', promptHe: 'x', answers: [a] });
const select = (a: string): Exercise => ({ kind: 'translate_select', promptHe: 'x', options: [ar(a), ar('خطأ')], answer: 0 });
const speak = (a: string): Exercise => ({ kind: 'speak', target: ar(a) });
const listen: Exercise = { kind: 'listen_select', prompt: 'w.shukran', options: ['a', 'b'], answer: 0 };

const storyLine = (speaker: string, text: string, check?: Story['lines'][number]['check']): Story['lines'][number] => ({
  speaker,
  text: ar(text),
  phrases: [{ ar: text, he: 'x' }],
  ...(check ? { check } : {}),
});
/** 8 lines, three checks: line 1 (meaning), 2 (reply), 5 (build, answered by listening/tiles). */
const story = (): Story => ({
  kind: 'story',
  titleHe: 't',
  sceneHe: 's',
  lines: [
    storyLine('narrator', 'مرحبا'),
    storyLine('a', 'مرحبا', { kind: 'meaning', optionsHe: ['x', 'y', 'z'], answer: 1 }),
    storyLine('b', 'كيفك', { kind: 'reply', distractors: [ar('شكرا'), ar('بخير')] }),
    storyLine('a', 'بخير'),
    storyLine('b', 'شكرا'),
    storyLine('a', 'مرحبا كيفك بخير', { kind: 'build', distractors: ['شكرا'] }),
    storyLine('b', 'شكرا'),
    storyLine('a', 'بخير'),
  ],
});

const lessonOf = (exercises: Exercise[], over: Partial<Lesson> = {}): Lesson => ({
  id: 'u01.l5',
  type: 'frame',
  newItems: [],
  reviewItems: [],
  exercises,
  ...over,
});
const typed = (text: string): Answer => ({ kind: 'typed', mode: 'ar', text });

/** Submits the right answer of the current plain exercise and moves on. */
function answerCurrent(s: SessionState): SessionState {
  const cur = current(s)!;
  const ex = cur.exercise;
  const answer: Answer = ex.kind === 'type_ar' ? typed(ex.answers[0]!) : { kind: 'choice', index: ex.kind === 'translate_select' || ex.kind === 'listen_select' ? ex.answer : 0 };
  return advance(submit(s, answer, ctx).state);
}

describe('skipSpeakingFromHere / skipListeningFromHere with a story slot', () => {
  const lesson = lessonOf([typeAr('أنا'), story(), speak('شوي')]);

  it('never drops the story (it is neither speak nor listen) and only takes the speak slot off the totals', () => {
    const s = createSession(lesson, open);
    const checks = s.exercises[1]!.storyChecks!;
    expect(checks).toBe(3);
    expect(s.totalGraded).toBe(1 + checks + 1);

    const dropped = skipSpeakingFromHere(s);
    expect(dropped.queue.map((q) => q.slot)).toEqual([0, 1]);
    expect(dropped.totalGraded).toBe(1 + checks);
    expect(dropped.exercises).toBe(s.exercises);
  });

  it('listening dropped from a story lesson leaves the story slot, its check count and the progress alone', () => {
    const s = answerCurrent(createSession(lesson, open));
    expect(current(s)!.exercise.kind).toBe('story');
    const dropped = skipListeningFromHere(s);
    // The story keeps asking all its checks (the build check is not removed mid-lesson, only by the prefs at creation).
    expect(dropped.queue).toEqual(s.queue);
    expect(dropped.totalGraded).toBe(s.totalGraded);
    expect(dropped.exercises[1]!.storyChecks).toBe(3);
    expect(progress(dropped)).toBe(progress(s));
  });

  it('drops the speak slot behind the story and the story is still the current slot with all its checks', () => {
    let s = answerCurrent(createSession(lesson, open));
    s = skipSpeakingFromHere(s);
    expect(current(s)!.exercise.kind).toBe('story');
    expect(s.queue.map((q) => q.slot)).toEqual([0, 1]);
    expect(s.totalGraded).toBe(1 + 3);
    expect(s.completedGraded).toBe(1);
    expect(progress(s)).toBeCloseTo(1 / 4);
  });
});

describe('skipListeningFromHere / skipSpeakingFromHere with warm-up slots', () => {
  const lesson = lessonOf([typeAr('أنا'), typeAr('شوي')]);

  it('drops a warm-up listening slot still to come and takes it off the totals', () => {
    const s = createSession(lesson, open, { warmup: [select('شكرا'), listen] });
    expect(s.exercises.map((x) => x.exercise.kind)).toEqual(['translate_select', 'listen_select', 'type_ar', 'type_ar']);
    expect(s.totalGraded).toBe(4);

    const dropped = skipListeningFromHere(s);
    expect(dropped.queue.map((q) => q.slot)).toEqual([0, 2, 3]);
    expect(dropped.totalGraded).toBe(3);
    // The slot stays in `exercises` (the queue indexes it), still marked as a warm-up.
    expect(dropped.exercises[1]).toMatchObject({ warmup: true, authoredIndex: -2 });
  });

  it('keeps an already answered warm-up slot and counts it as completed, not as removed', () => {
    let s = createSession(lesson, open, { warmup: [select('شكرا'), listen] });
    s = answerCurrent(s); // the first warm-up slot, right
    expect(progress(s)).toBeCloseTo(1 / 4);
    const dropped = skipListeningFromHere(s);
    expect(dropped.totalGraded).toBe(3);
    expect(dropped.completedGraded).toBe(1);
    expect(progress(dropped)).toBeCloseTo(1 / 3);
    expect(dropped.firstTry).toEqual(s.firstTry);
  });

  it('a dropped warm-up slot credits no item: the summary lists only what was played', () => {
    let s = createSession(lesson, open, { warmup: [listen, select('شكرا')] });
    s = skipListeningFromHere(s);
    while (!isFinished(s)) {
      if (isGraded(current(s)!.exercise)) s = answerCurrent(s);
      else s = advance(s);
    }
    const summary = finishSession(s, lesson);
    expect(summary.warmupItems).toEqual(['w.shukran']);
    expect(summary.itemGrades.map((g) => g.itemId).sort()).toEqual(['w.ana', 'w.shukran', 'w.shway']);
    expect(summary.graded).toBe(3);
  });

  it('skipping speaking leaves a listening warm-up slot where it is', () => {
    const s = createSession(lesson, open, { warmup: [listen, speak('شكرا')] });
    const dropped = skipSpeakingFromHere(s);
    expect(dropped.queue.map((q) => q.slot)).toEqual([0, 2, 3]);
    expect(dropped.totalGraded).toBe(3);
  });
});

// ---- checkpointResult ----

const WORDS = ['شكرا', 'شوي', 'أنا', 'مرحبا', 'كيفك'];
const ids = ['w.shukran', 'w.shway', 'w.ana', 'w.marhaba', 'w.kifak'];

/** A checkpoint of `n` user lines; line i is about word i % 5, option 0 is right. `speakEvery` makes every k-th line a speak line. */
function checkpointLessonOf(n: number, speakEvery = 0): Lesson {
  const lines: DialogueLine[] = Array.from({ length: n }, (_, i) => {
    const text = ar(WORDS[i % WORDS.length]!);
    return speakEvery > 0 && i % speakEvery === 0
      ? { speaker: 'user', text, userTask: 'speak' }
      : { speaker: 'user', text, userTask: 'select', options: [text, ar('خطأ')], answer: 0 };
  });
  return { id: 'checkpoint.u01', type: 'real_life', newItems: [], reviewItems: [], exercises: [{ kind: 'dialogue', lines }] };
}
const wordCtx: AnswerContext = {
  addressGender: 'm',
  lexicon: Object.fromEntries(WORDS.map((w, i) => [ids[i]!, item(ids[i]!, w)])),
};

function played(lesson: Lesson, n: number, missed: ReadonlySet<number>, prefs = open): SessionState {
  const answer: Answer = {
    kind: 'dialogue',
    lines: Array.from({ length: n }, (_, i) => ({ kind: 'choice', index: missed.has(i) ? 1 : 0 }) as const),
  };
  return submit(createSession(lesson, prefs), answer, wordCtx).state;
}

describe('checkpointResult', () => {
  it('scores the first-try share of the user lines and lists the items of the missed ones', () => {
    const lesson = checkpointLessonOf(10);
    const r = checkpointResult(played(lesson, 10, new Set([2, 7])));
    expect(r.assessed).toBe(true);
    expect(r.score).toBeCloseTo(0.8);
    expect(r.passed).toBe(0.8 >= CHECKPOINT_PASS_SCORE);
    // Lines 2 and 7 are about words 2 and 2 (7 % 5): one item, listed once.
    expect(r.missedItems).toEqual(['w.ana']);
  });

  it('a perfect run passes with no missed items', () => {
    const r = checkpointResult(played(checkpointLessonOf(5), 5, new Set()));
    expect(r).toEqual({ score: 1, passed: true, assessed: true, missedItems: [], assessedLines: 5, fromMemory: 0 });
  });

  it('fails below the pass score and lists every missed item once, in line order', () => {
    const r = checkpointResult(played(checkpointLessonOf(5), 5, new Set([0, 1, 2, 3, 4])));
    expect(r.score).toBe(0);
    expect(r.passed).toBe(false);
    expect(r.assessed).toBe(true);
    expect(r.missedItems).toEqual(['w.shukran', 'w.shway', 'w.ana', 'w.marhaba', 'w.kifak']);
  });

  it('is an unassessed pass when the dialogue was not played at all (nothing answered, speaking off)', () => {
    // Every user line is a speak line and speaking is off: the dialogue is dropped by the prefs.
    const lesson = checkpointLessonOf(4, 1);
    const s = createSession(lesson, { skipSpeaking: true, skipListening: false });
    expect(checkpointResult(s)).toEqual({ score: 1, passed: true, assessed: false, missedItems: [] });
  });
});
