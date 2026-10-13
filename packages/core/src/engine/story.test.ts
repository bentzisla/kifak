import { describe, expect, it } from 'vitest';
import type { Exercise, Lesson, LexiconItem } from '@app/content-schema';
import { buildReviewLesson } from '../practice';
import { pickWarmup } from '../practice/warmup';
import { newCard } from '../srs';
import {
  advance,
  checkAnswer,
  correctAnswerFor,
  createSession,
  finishSession,
  isFinished,
  opensNoFeedbackSheet,
  isUngradedNarration,
  progress,
  skipListeningFromHere,
  storyAskedChecks,
  storyBuildTiles,
  storyReplyOptions,
  submit,
  testedItems,
  type Answer,
  type AnswerContext,
  type SessionState,
} from './index';

type Story = Extract<Exercise, { kind: 'story' }>;

const ar = (text: string) => ({ ar: text, heTranslit: text });
function item(id: string, text: string): LexiconItem {
  return { id, kind: 'word', text: ar(text), he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft' };
}
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [item('w.marhaba', 'مرحبا'), item('w.shukran', 'شكرا'), item('w.kifak', 'كيفك'), item('w.bikheir', 'بخير')].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };
const open = { skipSpeaking: false, skipListening: false };
const mute = { skipSpeaking: false, skipListening: true };

const line = (speaker: string, text: string, check?: Story['lines'][number]['check']): Story['lines'][number] => ({
  speaker,
  text: ar(text),
  phrases: [{ ar: text, he: 'x' }],
  ...(check ? { check } : {}),
});

/** 8 lines; checks on line 1 (meaning), 2 (reply), 5 (build, 3 words), 7 (meaning). */
const story = (): Story => ({
  kind: 'story',
  titleHe: 't',
  sceneHe: 's',
  lines: [
    line('narrator', 'مرحبا'),
    line('a', 'مرحبا', { kind: 'meaning', optionsHe: ['x', 'y', 'z'], answer: 1 }),
    line('b', 'كيفك', { kind: 'reply', distractors: [ar('شكرا'), ar('بخير')] }),
    line('a', 'بخير'),
    line('b', 'شكرا'),
    line('a', 'مرحبا كيفك بخير', { kind: 'build', distractors: ['شكرا'] }),
    line('b', 'شكرا'),
    line('a', 'بخير', { kind: 'meaning', optionsHe: ['x', 'y', 'z'], answer: 0 }),
  ],
});

const select = (): Exercise => ({ kind: 'translate_select', promptHe: 'x', options: [ar('مرحبا'), ar('شكرا')], answer: 0 });
const lessonOf = (exercises: Exercise[], type: Lesson['type'] = 'story'): Lesson => ({
  id: 'u01.l6',
  type,
  newItems: [],
  reviewItems: [],
  exercises,
});

const right = (s: Story, opts = open): Answer => {
  const a = correctAnswerFor(s, ctx);
  if (a.kind !== 'story') throw new Error('shape');
  const asked = new Set(storyAskedChecks(s, opts).map((c) => c.line));
  return { kind: 'story', checks: a.checks.filter((c) => asked.has(c.line)) };
};
/** The right answer with the checks at `wrongLines` answered wrongly (a choice that is not the right one / no tiles). */
const withWrong = (s: Story, wrongLines: number[], opts = open): Answer => {
  const a = right(s, opts);
  if (a.kind !== 'story') throw new Error('shape');
  return {
    kind: 'story',
    checks: a.checks.map((c) =>
      wrongLines.includes(c.line) ? { line: c.line, answer: c.answer.kind === 'choice' ? { kind: 'choice', index: 99 } : { kind: 'tiles', tiles: ['x'] } } : c,
    ),
  };
};

describe('storyAskedChecks', () => {
  it('lists the checks in line order with their line index', () => {
    expect(storyAskedChecks(story(), open).map((c) => [c.line, c.check.kind])).toEqual([
      [1, 'meaning'],
      [2, 'reply'],
      [5, 'build'],
      [7, 'meaning'],
    ]);
  });
  it('leaves the build checks out when listening is skipped', () => {
    expect(storyAskedChecks(story(), mute).map((c) => c.line)).toEqual([1, 2, 7]);
  });
});

describe('storyReplyOptions / storyBuildTiles', () => {
  const s = story();
  const l = s.lines[2]!;
  it('is deterministic, holds the line and its distractors, and points at the line', () => {
    const a = storyReplyOptions(l);
    expect(storyReplyOptions(l)).toEqual(a);
    expect(a.options).toHaveLength(3);
    expect(a.options[a.correct]).toBe(l.text);
    expect(a.options.map((o) => o.ar).sort()).toEqual(['بخير', 'شكرا', 'كيفك'].sort());
  });
  it('throws on a line without a reply check', () => {
    expect(() => storyReplyOptions(s.lines[1]!)).toThrow();
  });
  it('build tiles are the words plus the distractors', () => {
    expect(storyBuildTiles(s.lines[5]!).sort()).toEqual(['بخير', 'شكرا', 'كيفك', 'مرحبا'].sort());
    expect(storyBuildTiles(s.lines[5]!)).toEqual(storyBuildTiles(s.lines[5]!));
  });
});

describe('checkAnswer for a story', () => {
  const s = story();
  it('grades each check by its own rules and the story is always correct', () => {
    const r = checkAnswer(s, right(s), ctx);
    expect(r.verdict).toBe('correct');
    expect(r.lines!.map((x) => x.verdict)).toEqual(['correct', 'correct', 'correct', 'correct']);
  });
  it('a story with wrong checks is still correct as a whole', () => {
    const r = checkAnswer(s, withWrong(s, [1, 2, 5, 7]), ctx);
    expect(r.verdict).toBe('correct');
    expect(r.lines!.map((x) => x.verdict)).toEqual(['wrong', 'wrong', 'wrong', 'wrong']);
  });
  it('dont_know on a check is wrong and shows the right answer', () => {
    const r = checkAnswer(s, { kind: 'story', checks: [{ line: 1, answer: { kind: 'dont_know' } }, { line: 2, answer: { kind: 'dont_know' } }] }, ctx);
    expect(r.lines!.map((x) => x.verdict)).toEqual(['wrong', 'wrong']);
    expect(r.lines![0]!.correctAnswer).toBe('y');
    expect(r.lines![1]!.correctAnswer).toBe(s.lines[2]!.text);
  });
  it('a reply is right by the shuffled option index the player shows', () => {
    const { correct } = storyReplyOptions(s.lines[2]!);
    const r = checkAnswer(s, { kind: 'story', checks: [{ line: 2, answer: { kind: 'choice', index: correct } }] }, ctx);
    expect(r.lines![0]!.verdict).toBe('correct');
  });
  it('a build check is matched on the tiles', () => {
    const ok = checkAnswer(s, { kind: 'story', checks: [{ line: 5, answer: { kind: 'tiles', tiles: ['مرحبا', 'كيفك', 'بخير'] } }] }, ctx);
    const bad = checkAnswer(s, { kind: 'story', checks: [{ line: 5, answer: { kind: 'tiles', tiles: ['كيفك', 'مرحبا', 'بخير'] } }] }, ctx);
    expect([ok.lines![0]!.verdict, bad.lines![0]!.verdict]).toEqual(['correct', 'wrong']);
  });
  it('throws for a line without a check and for a wrong answer kind', () => {
    expect(() => checkAnswer(s, { kind: 'story', checks: [{ line: 0, answer: { kind: 'choice', index: 0 } }] }, ctx)).toThrow();
    expect(() => checkAnswer(s, { kind: 'choice', index: 0 }, ctx)).toThrow();
  });
  it('testedItems is the union over the lines that carry a check', () => {
    expect(testedItems(s, lexicon).sort()).toEqual(['w.bikheir', 'w.kifak', 'w.marhaba']);
  });
});

function playStory(s: Story, answer: Answer, prefs = open): SessionState {
  const lesson = lessonOf([s, select()]);
  let st = createSession(lesson, prefs);
  st = submit(st, answer, ctx).state;
  st = advance(st);
  return st;
}

describe('a story in a session', () => {
  it('is one slot that counts one graded answer per asked check, and the story itself none', () => {
    const st = createSession(lessonOf([story(), select()]), open);
    expect(st.queue).toHaveLength(2);
    expect(st.totalGraded).toBe(5); // 4 checks + 1 select
  });

  it('is never re-queued, even when every check is wrong', () => {
    const s = story();
    const { state, result } = submit(createSession(lessonOf([s]), open), withWrong(s, [1, 2, 5, 7]), ctx);
    expect(result.verdict).toBe('correct');
    expect(state.queue).toHaveLength(1);
    expect(advance(state).cursor).toBe(1);
    expect(isFinished(advance(state))).toBe(true);
  });

  it('counts accuracy per check by its first attempt', () => {
    const s = story();
    let st = createSession(lessonOf([s, select()]), open);
    st = advance(submit(st, withWrong(s, [2, 5]), ctx).state);
    expect(st.completedGraded).toBe(4);
    st = advance(submit(st, { kind: 'choice', index: 0 }, ctx).state);
    const sum = finishSession(st, lessonOf([s, select()]));
    expect(sum.graded).toBe(5);
    expect(sum.firstTryCorrect).toBe(3);
    expect(sum.accuracy).toBeCloseTo(3 / 5);
  });

  it('runs correctRun through the checks in line order', () => {
    const s = story();
    const st = submit(createSession(lessonOf([s]), open), withWrong(s, [5]), ctx).state;
    // meaning, reply right (2), build wrong (reset), meaning right (1)
    expect(st.correctRun).toBe(1);
    expect(st.longestCorrectRun).toBe(2);
  });

  it('progress moves through the story with intra and by its checks once submitted', () => {
    const s = story();
    const st = createSession(lessonOf([s, select()]), open);
    expect(progress(st, 0)).toBe(0);
    expect(progress(st, 0.5)).toBeCloseTo(0.4); // half of the story's 4 of 5
    const after = submit(st, right(s), ctx).state;
    expect(progress(after)).toBeCloseTo(4 / 5);
    expect(progress(advance(after))).toBeCloseTo(4 / 5);
  });

  it('records item outcomes per check from the line text', () => {
    const s = story();
    const st = submit(createSession(lessonOf([s]), open), withWrong(s, [2]), ctx).state;
    expect(st.itemOutcomes['w.kifak']?.wrong).toBe(true);
    expect(st.itemOutcomes['w.marhaba']?.wrong).toBe(false);
    expect(st.itemOutcomes['w.bikheir']?.wrong).toBe(false);
    const sum = finishSession(st, lessonOf([s]));
    expect(sum.itemGrades.find((g) => g.itemId === 'w.kifak')?.grade).toBe('again');
    expect(sum.itemGrades.find((g) => g.itemId === 'w.marhaba')?.grade).toBe('good');
  });

  it('reports a skill outcome per check: meaning and reply recognition, build production', () => {
    const s = story();
    const st = submit(createSession(lessonOf([s]), open, {}), withWrong(s, [5]), ctx).state;
    const sum = finishSession(st, lessonOf([s]));
    expect(sum.skillOutcomes).toEqual([
      { skill: 'recognition', firstTryCorrect: true, weight: 1 },
      { skill: 'recognition', firstTryCorrect: true, weight: 1 },
      { skill: 'production', firstTryCorrect: false, weight: 1 },
      { skill: 'recognition', firstTryCorrect: true, weight: 1 },
    ]);
    expect(sum.latencies).toEqual([]);
  });

  it('is never removed by the prefs; with sound off the build checks are not counted', () => {
    const s = story();
    const quiet = createSession(lessonOf([s, select()]), { skipSpeaking: true, skipListening: true });
    expect(quiet.exercises.map((x) => x.exercise.kind)).toEqual(['story', 'translate_select']);
    expect(quiet.totalGraded).toBe(3 + 1);
    const st = submit(quiet, right(s, mute), ctx).state;
    expect(st.completedGraded).toBe(3);
    expect(finishSession(st, lessonOf([s])).graded).toBe(4);
  });

  it('skipListeningFromHere leaves the story in, and a story answered without its build checks adjusts the count', () => {
    const s = story();
    let st = createSession(lessonOf([s, select()]), open);
    st = skipListeningFromHere(st);
    expect(st.queue).toHaveLength(2);
    expect(st.totalGraded).toBe(5);
    st = submit(st, right(s, mute), ctx).state;
    expect(st.totalGraded).toBe(4);
    expect(st.completedGraded).toBe(3);
  });

  it('is not transformed by the challenge levels', () => {
    const s = story();
    const levels = { recognition: 3, production: 3, listening: 3, speaking: 3 } as never;
    const st = createSession(lessonOf([s], 'frame'), open, { levels, lexicon });
    expect(st.exercises[0]!.exercise).toEqual(s);
  });

  it('opens no feedback sheet', () => {
    expect(opensNoFeedbackSheet(story())).toBe(true);
    expect(opensNoFeedbackSheet(select())).toBe(false);
  });
});

describe('a dialogue with no learner line (an old story)', () => {
  const narrated: Exercise = {
    kind: 'dialogue',
    lines: [
      { speaker: 'a', text: ar('مرحبا') },
      { speaker: 'b', text: ar('شكرا') },
    ],
  };
  const withUser: Exercise = { kind: 'dialogue', lines: [{ speaker: 'user', text: ar('مرحبا'), userTask: 'select', options: [ar('مرحبا'), ar('شكرا')], answer: 0 }] };
  const lesson = lessonOf([narrated, select()], 'real_life');

  it('is recognised, opens no feedback sheet, and a dialogue with a learner line does', () => {
    expect(isUngradedNarration(narrated)).toBe(true);
    expect(opensNoFeedbackSheet(narrated)).toBe(true);
    expect(isUngradedNarration(withUser)).toBe(false);
    expect(opensNoFeedbackSheet(withUser)).toBe(false);
  });

  it('stays in the lesson with sound off', () => {
    expect(createSession(lesson, mute).exercises.map((x) => x.exercise.kind)).toEqual(['dialogue', 'translate_select']);
    expect(skipListeningFromHere(createSession(lesson, open)).queue).toHaveLength(2);
  });

  it('is not a graded answer: not in totalGraded, accuracy or correctRun', () => {
    let st = createSession(lesson, open);
    expect(st.totalGraded).toBe(1);
    st = submit(st, { kind: 'dialogue', lines: [] }, ctx).state;
    expect(st.totalGraded).toBe(1);
    expect(st.completedGraded).toBe(0);
    expect(st.correctRun).toBe(0);
    expect(st.firstTry).toEqual({});
    st = advance(st);
    st = advance(submit(st, { kind: 'choice', index: 0 }, ctx).state);
    const sum = finishSession(st, lesson);
    expect(sum.graded).toBe(1);
    expect(sum.accuracy).toBe(1);
  });

  it('progress treats it like a card', () => {
    const st = createSession(lesson, open);
    expect(progress(st, 0.5)).toBeCloseTo(0.25);
    const passed = advance(submit(st, { kind: 'dialogue', lines: [] }, ctx).state);
    expect(progress(passed)).toBeCloseTo(0.5);
  });
});

describe('reviews and warm-ups never take a story', () => {
  const s = story();
  const lessons: Lesson[] = [{ id: 'u01.l1', type: 'frame', newItems: ['w.marhaba', 'w.kifak', 'w.bikheir'], reviewItems: [], exercises: [s, select()] }];
  it('buildReviewLesson skips stories', () => {
    const review = buildReviewLesson({ items: ['w.marhaba', 'w.kifak', 'w.bikheir'], lessons, lexicon, seedOrNow: 'x' });
    expect(review.exercises.length).toBeGreaterThan(0);
    expect(review.exercises.some((e) => e.kind === 'story')).toBe(false);
  });
  it('pickWarmup skips stories', () => {
    const now = new Date('2026-06-10T08:00:00Z');
    const last = new Date(now.getTime() - 10 * 86_400_000);
    const states = ['w.marhaba', 'w.kifak', 'w.bikheir'].map((itemId) => ({
      itemId,
      card: { ...newCard(last), state: 2, stability: 2, reps: 4, lapses: 0, last_review: last.toISOString(), due: new Date(now.getTime() - 5 * 86_400_000).toISOString() },
    }));
    const out = pickWarmup({
      states,
      now,
      importanceOf: () => 3,
      lessons,
      lexicon,
      learned: new Set(Object.keys(lexicon)),
      lessonOrder: ['u01.l1'],
      seed: 's',
    });
    expect(out.length).toBeGreaterThan(0);
    expect(out.some((e) => e.kind === 'story')).toBe(false);
  });
});
