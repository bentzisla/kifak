import { describe, expect, it } from 'vitest';
import type { ArText, DeepChapter, Exercise, Lesson } from '@app/content-schema';
import { advance, createSession, current, isFinished, submit, type Answer, type AnswerContext } from '../engine';
import type { PathStep } from '../progress/path';
import { buildChapterLesson, chapterPassed, deepLessonId, isDeepLessonId, planDeepLesson } from './chapter';

const ar = (text: string): ArText => ({ ar: text, heTranslit: text });
const ctx: AnswerContext = { addressGender: 'm', lexicon: {} };
const prefs = { skipSpeaking: false, skipListening: false };

const pick = (n: number): Exercise => ({ kind: 'read_select', prompt: ar(`ك${n}`), options: [`a${n}`, `b${n}`], answer: 0 });
const covered: Lesson = { id: 'u03.l1', type: 'frame', newItems: ['w.ahwe'], reviewItems: ['w.shukran'], exercises: [] };
const chapter: DeepChapter = {
  id: 'u03.d1',
  covers: 'u03.l1',
  titleHe: 'בבית הקפה',
  minutes: 10,
  steps: [
    { kind: 'scene', bodyHe: 'סצנה' },
    { kind: 'predict', promptHe: 'מה לדעתך?', optionsHe: ['א', 'ב'], answer: 0, revealHe: 'כי' },
    { kind: 'insight', move: 'why', titleHe: 'למה', bodyHe: 'הסבר' },
    { kind: 'insight', move: 'contrast', titleHe: 'לחזקים', bodyHe: 'עוד', for: 'challenge' },
    { kind: 'exercise', exercise: pick(0) },
  ],
  check: [pick(1), pick(2), pick(3), pick(4), pick(5)],
};

const right: Answer = { kind: 'choice', index: 0 };
const wrong: Answer = { kind: 'choice', index: 1 };

/** Plays the chapter: cards are passed, practice is right, the check answers come from `checkAnswers` in order. */
function play(level: 'normal' | 'challenge', checkAnswers: Answer[]) {
  const built = buildChapterLesson(chapter, covered, level);
  let s = createSession(built.lesson, prefs, { seed: 7 });
  const seen: number[] = [];
  let k = 0;
  while (!isFinished(s)) {
    const cur = current(s)!;
    seen.push(cur.authoredIndex);
    if (cur.exercise.kind === 'tip_card') { s = advance(s); continue; }
    // A presented choice may be shuffled: answer by the text of the authored right option.
    const authored = built.lesson.exercises[cur.authoredIndex] as Extract<Exercise, { kind: 'read_select' }>;
    const shown = cur.exercise as Extract<Exercise, { kind: 'read_select' }>;
    const want = cur.authoredIndex >= built.checkStart && cur.attempt === 0 ? checkAnswers[k++]! : right;
    const rightText = authored.options[authored.answer]!;
    const index = want.kind === 'choice' && want.index === 0 ? shown.options.indexOf(rightText) : shown.options.findIndex((o) => o !== rightText);
    s = advance(submit(s, { kind: 'choice', index }, ctx).state);
  }
  return { built, state: s, seen };
}

describe('deep lesson chapters (ADR 0026)', () => {
  it('ids', () => {
    expect(deepLessonId('u03.d1')).toBe('deep.u03.d1');
    expect(isDeepLessonId('deep.u03.d1')).toBe(true);
    expect(isDeepLessonId('u03.l1')).toBe(false);
  });

  it('builds a lesson: beats become cards in place, the check follows, the covered lesson gives the items', () => {
    const b = buildChapterLesson(chapter, covered);
    expect(b.lesson).toMatchObject({ id: 'deep.u03.d1', type: 'frame', titleHe: 'בבית הקפה', newItems: ['w.ahwe'], reviewItems: ['w.shukran'] });
    expect(b.lesson.exercises.map((e) => e.kind)).toEqual(['tip_card', 'tip_card', 'tip_card', 'read_select', ...Array(5).fill('read_select')]);
    expect(Object.keys(b.beats).map(Number)).toEqual([0, 1, 2]);
    expect(b.beats[1]).toMatchObject({ kind: 'predict' });
    expect(b.checkStart).toBe(4);
    expect(b.covers).toBe('u03.l1');
  });

  it('a beat for another level is left out', () => {
    const b = buildChapterLesson(chapter, covered, 'challenge');
    expect(Object.values(b.beats).map((x) => x.kind === 'insight' && x.titleHe)).toContain('לחזקים');
    expect(b.checkStart).toBe(5);
  });

  it('refuses a lesson the chapter does not cover', () => {
    expect(() => buildChapterLesson(chapter, { ...covered, id: 'u03.l2' })).toThrow(/covers u03.l1/);
  });

  it('is played in the authored order', () => {
    const { seen, built } = play('normal', Array(5).fill(right));
    expect(seen.slice(0, built.lesson.exercises.length)).toEqual(built.lesson.exercises.map((_, i) => i));
  });

  it('passes with 4 of 5 checks right on the first try, fails with 3', () => {
    const four = play('normal', [right, wrong, right, right, right]);
    expect(chapterPassed(four.state, four.built.checkStart)).toBe(true);
    const three = play('normal', [wrong, right, wrong, right, right]);
    expect(chapterPassed(three.state, three.built.checkStart)).toBe(false);
  });

  it('a mistake in the practice before the check does not count', () => {
    const b = buildChapterLesson(chapter, covered);
    let s = createSession(b.lesson, prefs);
    while (!isFinished(s)) {
      const cur = current(s)!;
      if (cur.exercise.kind === 'tip_card') { s = advance(s); continue; }
      const practiceFirst = cur.authoredIndex < b.checkStart && cur.attempt === 0;
      s = advance(submit(s, practiceFirst ? wrong : right, ctx).state);
    }
    expect(chapterPassed(s, b.checkStart)).toBe(true);
  });

  it('a hinted check answer is no pass', () => {
    const b = buildChapterLesson({ ...chapter, steps: [], check: [pick(1), pick(2), pick(3)] }, covered);
    let s = createSession(b.lesson, prefs);
    let n = 0;
    while (!isFinished(s)) s = advance(submit(s, right, ctx, undefined, { hinted: n++ === 0 }).state);
    expect(chapterPassed(s, b.checkStart)).toBe(false); // 2 of 3
  });
});

describe('planDeepLesson', () => {
  const ch = (lessonId: string, minutes: number): DeepChapter => ({ ...chapter, id: `${lessonId}.d`, covers: lessonId, minutes });
  const steps: PathStep[] = [
    { kind: 'lesson', lessonId: 'u03.l1' },
    { kind: 'lesson', lessonId: 'u03.l2' },
    { kind: 'lesson', lessonId: 'u03.l3' },
    { kind: 'lesson', lessonId: 'u03.l4' },
    { kind: 'checkpoint', unitId: 'u03' },
    { kind: 'lesson', lessonId: 'u04.l1' },
  ];
  const chapters = new Map(['u03.l1', 'u03.l2', 'u03.l3', 'u03.l4', 'u04.l1'].map((id) => [id, ch(id, 9)]));
  const of = (id: string) => chapters.get(id);

  it('takes the chapters from the next step on while they fit', () => {
    expect(planDeepLesson(20, steps, 0, of).chapters.map((c) => c.covers)).toEqual(['u03.l1', 'u03.l2']);
    expect(planDeepLesson(20, steps, 1, of)).toMatchObject({ minutes: 18 });
  });

  it('stops at a checkpoint and at a lesson with no chapter', () => {
    expect(planDeepLesson(60, steps, 0, of).chapters.map((c) => c.covers)).toEqual(['u03.l1', 'u03.l2', 'u03.l3', 'u03.l4']);
    expect(planDeepLesson(60, steps, 0, (id) => (id === 'u03.l2' ? undefined : of(id))).chapters).toHaveLength(1);
  });

  it('always takes one chapter, and none when the next step has none', () => {
    expect(planDeepLesson(20, steps, 0, (id) => ({ ...of(id)!, minutes: 25 })).chapters).toHaveLength(1);
    expect(planDeepLesson(20, steps, 4, of).chapters).toEqual([]);
    expect(planDeepLesson(20, steps, 6, of).chapters).toEqual([]);
  });
});
