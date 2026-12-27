import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Gender, Lesson, LexiconItem } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import type { ChallengeLevel } from '../challenge/controller';
import type { Skill } from '../challenge/skills';
import {
  advance,
  checkpointLesson,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  submit,
  type AnswerContext,
  type SessionState,
} from './index';
import { voicedByAsker } from './say-he-to-ar';
import type { Exercise as PlayedExercise } from '@app/content-schema';

/** As the session plays it: a say_he_to_ar in the asker's gender (`voicedByAsker`). */
const asPlayed = (e: PlayedExercise): PlayedExercise => (e.kind === 'say_he_to_ar' ? voicedByAsker(e) : e);

const bundle = course as unknown as CourseBundle;
const ctxFor = (g: Gender): AnswerContext => ({ addressGender: g, lexicon: bundle.lexicon });
const open = { skipSpeaking: false, skipListening: false };
const uniform = (level: ChallengeLevel): Record<Skill, ChallengeLevel> => ({
  recognition: level,
  production: level,
  listening: level,
  speaking: level,
});

// ---- a small synthetic lexicon and lesson -------------------------------------------------------------

function item(over: Partial<LexiconItem> & Pick<LexiconItem, 'id' | 'text'>): LexiconItem {
  return { kind: 'word', he: ['x'], audio: [], introducedIn: 'u01.l1', reviewStatus: 'draft', ...over };
}
const ar = (text: string) => ({ ar: text, heTranslit: text });
const lexicon: Record<string, LexiconItem> = Object.fromEntries(
  [
    item({ id: 'w.shukran', text: ar('شكرا') }),
    item({ id: 'w.shway', text: ar('شوي') }),
    item({ id: 'w.ana', text: ar('أنا') }),
  ].map((i) => [i.id, i]),
);
const ctx: AnswerContext = { addressGender: 'm', lexicon };

const translate: Exercise = { kind: 'translate_select', promptHe: 'תודה', options: [ar('شكرا'), ar('شوي'), ar('أنا')], answer: 0 };
const tiles: Exercise = {
  kind: 'tile_build',
  promptHe: 'אני קצת',
  answer: ar('أنا شوي'),
  distractors: ['شكرا', 'من', 'هو', 'هي'],
};
const listen: Exercise = { kind: 'listen_select', prompt: 'w.shukran', options: ['תודה', 'קצת', 'אני'], answer: 0 };
const readSelect: Exercise = { kind: 'read_select', prompt: ar('شوي'), options: ['קצת', 'תודה'], answer: 0 };

const lessonOf = (exercises: Exercise[], over: Partial<Lesson> = {}): Lesson => ({
  id: 't.l2',
  type: 'frame',
  newItems: [],
  reviewItems: [],
  exercises,
  ...over,
});

function playPerfect(lesson: Lesson, g: Gender, opts?: Parameters<typeof createSession>[2]): { s: SessionState; kinds: string[] } {
  const c = ctxFor(g);
  let s = createSession(lesson, open, opts);
  const kinds: string[] = [];
  while (!isFinished(s)) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      kinds.push(cur.exercise.kind);
      const r = submit(s, correctAnswerFor(cur.exercise, c), c);
      expect(r.result.verdict).toBe('correct');
      s = r.state;
    }
    s = advance(s);
  }
  return { s, kinds };
}

// ---- transforms inside sessions (L-07b) ------------------------------------------------------------------

describe('createSession with challenge levels', () => {
  const lesson = lessonOf([translate, tiles, listen, readSelect]);

  it('re-presents the exercises for the levels and records the original kind and UI flags', () => {
    const s = createSession(lesson, open, { levels: uniform(3), lexicon });
    expect(s.exercises.map((x) => x.exercise.kind)).toEqual(['type_ar', 'type_ar', 'listen_type', 'read_select']);
    expect(s.exercises.map((x) => x.originalKind)).toEqual(['translate_select', 'tile_build', 'listen_select', 'read_select']);
    expect(s.exercises.map((x) => x.ui?.hideSlowAudio)).toEqual([false, false, true, false]);
    expect(s.exercises.map((x) => x.authoredIndex)).toEqual([0, 1, 2, 3]);
    // The queue, the cursor and the exercise handed to the UI all see the transformed exercise.
    expect(current(s)).toMatchObject({ slot: 0, exercise: { kind: 'type_ar' }, originalKind: 'translate_select' });
  });

  it('applies only the transforms of each skill level', () => {
    const levels = { ...uniform(0), production: 1 as ChallengeLevel };
    const s = createSession(lesson, open, { levels, lexicon });
    expect(s.exercises.map((x) => x.exercise.kind)).toEqual(['translate_select', 'tile_build', 'listen_select', 'read_select']);
    expect((s.exercises[1]!.exercise as Extract<Exercise, { kind: 'tile_build' }>).distractors).toHaveLength(2);
  });

  it('level 0 changes nothing but still records the original kind', () => {
    const s = createSession(lesson, open, { levels: uniform(0), lexicon });
    expect(s.exercises.map((x) => x.exercise)).toEqual(lesson.exercises);
    expect(s.exercises.every((x) => x.ui?.hideSlowAudio === false)).toBe(true);
  });

  it('without levels the session is exactly as before: no original kind, no UI flags, the authored objects', () => {
    for (const s of [createSession(lesson, open), createSession(lesson, open, {}), createSession(lesson, open, { lexicon })]) {
      expect(s.exercises.map((x) => x.exercise)).toEqual(lesson.exercises);
      s.exercises.forEach((x, i) => {
        expect(x.exercise).toBe(lesson.exercises[i]);
        expect(x).not.toHaveProperty('originalKind');
        expect(x).not.toHaveProperty('ui');
      });
    }
  });

  it('never transforms real_life or story lessons, checkpoints, reviews or unit tests', () => {
    const untouched = (l: Lesson, opts?: Parameters<typeof createSession>[2]) => {
      const s = createSession(l, open, { levels: uniform(3), lexicon, ...opts });
      expect(s.exercises.map((x) => x.exercise)).toEqual(l.exercises);
      expect(s.exercises.every((x) => x.originalKind === undefined && x.ui === undefined)).toBe(true);
    };
    untouched(lessonOf([translate, tiles, listen], { type: 'real_life' }));
    untouched(lessonOf([translate, tiles, listen], { type: 'story' }));
    untouched(lessonOf([translate, tiles, listen], { id: 'review.2026-10-05' }));
    untouched(lessonOf([translate, tiles, listen], { id: 'checkpoint.u01', type: 'listening' }));
    // A unit test (ADR 0008 §6) is a synthetic `frame` lesson that tests the authored exercises as they are.
    untouched(lessonOf([translate, tiles, listen], { id: 'unittest.u12', type: 'frame' }));
    // The caller's lessonType wins over the lesson's own.
    untouched(lessonOf([translate, tiles, listen], { type: 'frame' }), { lessonType: 'real_life' });
    untouched(lessonOf([translate, tiles, listen], { type: 'frame' }), { lessonType: 'story' });
    // ... and a real_life lesson with a different lessonType is transformed.
    const s = createSession(lessonOf([translate], { type: 'real_life' }), open, { levels: uniform(3), lexicon, lessonType: 'frame' });
    expect(s.exercises[0]!.exercise.kind).toBe('type_ar');
    const st = createSession(lessonOf([translate], { type: 'story' }), open, { levels: uniform(3), lexicon, lessonType: 'frame' });
    expect(st.exercises[0]!.exercise.kind).toBe('type_ar');
  });

  it('the real course: real_life and story lessons and checkpoints are untouched, every other lesson stays playable', () => {
    const units = bundle.units;
    let transformedSlots = 0;
    let untouchedSlots = 0;
    for (const unit of units) {
      const lessons: Lesson[] = [...unit.lessonsData];
      const cp = checkpointLesson(unit);
      if (cp) lessons.push(cp);
      for (const lesson of lessons) {
        const opts = { levels: uniform(3), lexicon: bundle.lexicon };
        const s = createSession(lesson, open, opts);
        if (lesson.type === 'real_life' || lesson.type === 'story') {
          // Only a new word that would be typed is replaced (Ben, 2026-12-27), which is no challenge transform.
          const own = s.exercises.filter((x) => x.originalKind === undefined);
          expect(own.map((x) => x.exercise), lesson.id).toEqual(own.map((x) => asPlayed(lesson.exercises[x.authoredIndex]!)));
          expect(s.exercises, lesson.id).toHaveLength(lesson.exercises.length);
          untouchedSlots += s.exercises.length;
          continue;
        }
        transformedSlots += s.exercises.filter((x) => x.exercise !== lesson.exercises[x.authoredIndex]).length;
        // Whatever the transforms did, the learner can still answer it right: accuracy stays 1.
        for (const g of ['m', 'f'] as const) {
          const { s: done } = playPerfect(lesson, g, opts);
          expect(finishSession(done, lesson).accuracy, `${lesson.id} (${g})`).toBe(1);
        }
      }
    }
    expect(transformedSlots).toBeGreaterThan(0);
    expect(untouchedSlots).toBeGreaterThan(0);
  });

  it('prefs still remove exercises before any transform', () => {
    const s = createSession(lesson, { skipSpeaking: false, skipListening: true }, { levels: uniform(3), lexicon });
    expect(s.exercises.map((x) => x.authoredIndex)).toEqual([0, 1, 3]);
    expect(s.totalGraded).toBe(3);
  });

  it('a transformed session grades the shown exercise and keeps the skill of the authored one', () => {
    const { s } = playPerfect(lesson, 'm', { levels: uniform(3), lexicon });
    const summary = finishSession(s, lesson);
    expect(summary.accuracy).toBe(1);
    expect(summary.graded).toBe(4);
    expect(summary.skillOutcomes!.map((o) => o.skill)).toEqual(['recognition', 'production', 'listening', 'recognition']);
  });

  it('a wrong answer to a transformed exercise is re-queued as the transformed exercise', () => {
    let s = createSession(lessonOf([translate]), open, { levels: uniform(1), lexicon });
    s = advance(submit(s, { kind: 'typed', mode: 'ar', text: 'خطأ' }, ctx).state);
    const retry = current(s)!;
    expect(retry).toMatchObject({ isRetry: true, exercise: { kind: 'type_ar' }, originalKind: 'translate_select' });
    expect(finishSession(s, lessonOf([translate])).skillOutcomes).toEqual([{ skill: 'recognition', firstTryCorrect: false, weight: 1 }]);
  });
});
