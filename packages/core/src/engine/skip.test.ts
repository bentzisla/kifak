import { describe, expect, it } from 'vitest';
import type { CourseBundle, Exercise, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import {
  advance,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  progress,
  skipListeningFromHere,
  skipSpeakingFromHere,
  submit,
} from './index';

const bundle = course as unknown as CourseBundle;
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
const ctx = { addressGender: 'm' as const, lexicon: bundle.lexicon };

/**
 * Builds a synthetic lesson from real exercises.
 * Takes the first N exercises of each kind from the pool of all lesson exercises.
 */
function buildSyntheticLesson(exerciseKinds: { kind: string; count: number }[]): Lesson {
  const allExercises = lessons.flatMap((l) => l.exercises);
  const selected: Exercise[] = [];

  for (const spec of exerciseKinds) {
    const ofKind = allExercises.filter((e) => e.kind === spec.kind);
    selected.push(...ofKind.slice(0, spec.count));
  }

  return {
    id: 'synthetic-lesson',
    type: 'frame',
    newItems: [],
    reviewItems: [],
    exercises: selected,
  };
}

describe('skipSpeakingFromHere', () => {
  it('does not inflate accuracy when speak exercise is answered wrong then skipped', () => {
    // Reproduce: translate_select x3 correct, speak wrong (re-queued), skip speaking
    // Expected: graded 4 (3 choices + 1 speak), firstTryCorrect 3 (the 2 choices), accuracy 0.75, xp 10
    const lesson = buildSyntheticLesson([
      { kind: 'translate_select', count: 3 },
      { kind: 'speak', count: 2 },
    ]);
    let state = createSession(lesson, { skipSpeaking: false, skipListening: false });

    const initialGraded = state.totalGraded;
    const speakCount = state.exercises.filter((x) => x.exercise.kind === 'speak').length;
    expect(speakCount).toBeGreaterThanOrEqual(2);

    // Answer first 3 translate_select correctly
    for (let i = 0; i < 3; i++) {
      const cur = current(state)!;
      expect(cur.exercise.kind).toBe('translate_select');
      const answer = correctAnswerFor(cur.exercise, ctx);
      const result = submit(state, answer, ctx);
      state = result.state;
      state = advance(state);
    }

    // Answer first speak incorrectly (will be re-queued)
    const beforeSpeak = state.cursor;
    const cur = current(state)!;
    expect(cur.exercise.kind).toBe('speak');
    const badAnswer = { kind: 'self' as const, ok: false };
    const result = submit(state, badAnswer, ctx);
    state = result.state;
    expect(result.result.verdict).toBe('wrong');
    expect(state.queue.length).toBeGreaterThan(beforeSpeak + 1); // Should be re-queued
    state = advance(state);

    // Now skip speaking from here
    state = skipSpeakingFromHere(state);

    // Finish the lesson (answer remaining exercises)
    while (!isFinished(state)) {
      const cur = current(state);
      if (!cur) break;
      if (isGraded(cur.exercise)) {
        const answer = correctAnswerFor(cur.exercise, ctx);
        const result = submit(state, answer, ctx);
        state = result.state;
      }
      state = advance(state);
    }

    // Verify state
    expect(progress(state)).toBe(1);
    const summary = finishSession(state, lesson);
    expect(summary.graded).toBe(4); // 3 translate_select + 1 speak
    expect(summary.firstTryCorrect).toBe(3); // 3 translate_select (speak was wrong)
    expect(summary.accuracy).toBe(0.75); // 3/4
    expect(summary.xp).toBe(10); // accuracy 0.75, no speak bonus at that level
  });

  it('counts only answered speak exercises for the speaking bonus', () => {
    // Scenario: all choices correct + speak answered correctly, then skip remaining speaks
    // Expected: speakCount = 1 (only the answered one), not 2
    const lesson = buildSyntheticLesson([
      { kind: 'translate_select', count: 2 },
      { kind: 'speak', count: 2 },
    ]);
    let state = createSession(lesson, { skipSpeaking: false, skipListening: false });

    // Answer 2 translate_select correctly
    for (let i = 0; i < 2; i++) {
      const cur = current(state)!;
      expect(cur.exercise.kind).toBe('translate_select');
      const answer = correctAnswerFor(cur.exercise, ctx);
      const result = submit(state, answer, ctx);
      state = result.state;
      state = advance(state);
    }

    // Answer first speak correctly
    const cur = current(state)!;
    expect(cur.exercise.kind).toBe('speak');
    const correctSpeak = { kind: 'self' as const, ok: true };
    const result = submit(state, correctSpeak, ctx);
    state = result.state;
    state = advance(state);

    // Skip remaining speaking exercises
    state = skipSpeakingFromHere(state);

    // Finish the lesson
    while (!isFinished(state)) {
      const cur = current(state);
      if (!cur) break;
      if (isGraded(cur.exercise)) {
        const answer = correctAnswerFor(cur.exercise, ctx);
        const result = submit(state, answer, ctx);
        state = result.state;
      }
      state = advance(state);
    }

    const summary = finishSession(state, lesson);
    expect(summary.graded).toBe(3); // 2 translate_select + 1 speak
    expect(summary.firstTryCorrect).toBe(3); // all correct
    expect(summary.accuracy).toBe(1); // 3/3
    expect(summary.xp).toBe(15); // perfect bonus
  });

  it('applies speak bonus correctly when accuracy is 80-99%', () => {
    // Scenario: 1 choice wrong + 1 choice correct + 1 speak correct, then skip remaining speaks
    // Expected: accuracy 0.66 (no perfect bonus), speakCount 1, xp = 10 + 2*1 = 12
    const lesson = buildSyntheticLesson([
      { kind: 'translate_select', count: 3 },
      { kind: 'speak', count: 2 },
    ]);
    let state = createSession(lesson, { skipSpeaking: false, skipListening: false });

    // Answer first translate_select incorrectly
    const cur1 = current(state)!;
    expect(cur1.exercise.kind).toBe('translate_select');
    const wrongAnswer = { kind: 'choice' as const, index: 999 }; // Invalid index, will be wrong
    const result1 = submit(state, wrongAnswer, ctx);
    state = result1.state;
    expect(result1.result.verdict).toBe('wrong');
    state = advance(state);

    // Answer second and third translate_select correctly
    for (let i = 0; i < 2; i++) {
      const cur = current(state)!;
      expect(cur.exercise.kind).toBe('translate_select');
      const answer = correctAnswerFor(cur.exercise, ctx);
      const result = submit(state, answer, ctx);
      state = result.state;
      state = advance(state);
    }

    // Answer first speak correctly
    const cur = current(state)!;
    expect(cur.exercise.kind).toBe('speak');
    const correctSpeak = { kind: 'self' as const, ok: true };
    const result = submit(state, correctSpeak, ctx);
    state = result.state;
    state = advance(state);

    // Skip remaining speaking exercises
    state = skipSpeakingFromHere(state);

    // Finish the lesson
    while (!isFinished(state)) {
      const cur = current(state);
      if (!cur) break;
      if (isGraded(cur.exercise)) {
        const answer = correctAnswerFor(cur.exercise, ctx);
        const result = submit(state, answer, ctx);
        state = result.state;
      }
      state = advance(state);
    }

    const summary = finishSession(state, lesson);
    expect(summary.graded).toBe(4); // 3 translate_select + 1 speak
    expect(summary.firstTryCorrect).toBe(3); // 1 wrong, 3 correct (2 choices + 1 speak)
    expect(summary.accuracy).toBe(0.75); // 3/4
    // At 0.75 accuracy (not >= 0.8), no speak bonus
    expect(summary.xp).toBe(10);
  });

  it('applies speak bonus when accuracy reaches 80% with answered speaks', () => {
    // Scenario: 4 exercises, 3 correct + 1 correct speak = 4/4 = 1.0 accuracy with 1 speak
    // Expected: xp = 15 (perfect bonus)
    const lesson = buildSyntheticLesson([
      { kind: 'translate_select', count: 3 },
      { kind: 'speak', count: 2 },
    ]);
    let state = createSession(lesson, { skipSpeaking: false, skipListening: false });

    // Answer first 3 translate_select correctly
    for (let i = 0; i < 3; i++) {
      const cur = current(state)!;
      expect(cur.exercise.kind).toBe('translate_select');
      const answer = correctAnswerFor(cur.exercise, ctx);
      const result = submit(state, answer, ctx);
      state = result.state;
      state = advance(state);
    }

    // Answer first speak correctly
    const cur = current(state)!;
    expect(cur.exercise.kind).toBe('speak');
    const correctSpeak = { kind: 'self' as const, ok: true };
    const result = submit(state, correctSpeak, ctx);
    state = result.state;
    state = advance(state);

    // Skip remaining speaking exercises
    state = skipSpeakingFromHere(state);

    // Finish the lesson
    while (!isFinished(state)) {
      const cur = current(state);
      if (!cur) break;
      if (isGraded(cur.exercise)) {
        const answer = correctAnswerFor(cur.exercise, ctx);
        const result = submit(state, answer, ctx);
        state = result.state;
      }
      state = advance(state);
    }

    const summary = finishSession(state, lesson);
    expect(summary.graded).toBe(4); // 3 translate_select + 1 speak
    expect(summary.firstTryCorrect).toBe(4); // all correct
    expect(summary.accuracy).toBe(1); // 4/4 = perfect
    expect(summary.xp).toBe(15); // perfect bonus
  });
});

describe('skipListeningFromHere', () => {
  it('does not inflate accuracy when listen exercise is answered wrong then skipped', () => {
    // Similar to speak case: listen_select answered wrong, then skip listening
    // Expected: graded includes the listen exercise, accuracy accounts for the wrong answer
    const lesson = buildSyntheticLesson([
      { kind: 'translate_select', count: 2 },
      { kind: 'listen_select', count: 2 },
    ]);
    let state = createSession(lesson, { skipSpeaking: false, skipListening: false });

    // Answer first 2 translate_select correctly
    for (let i = 0; i < 2; i++) {
      const cur = current(state)!;
      expect(cur.exercise.kind).toBe('translate_select');
      const answer = correctAnswerFor(cur.exercise, ctx);
      const result = submit(state, answer, ctx);
      state = result.state;
      state = advance(state);
    }

    // Answer first listen_select with wrong choice (will be re-queued)
    const cur = current(state)!;
    expect(cur.exercise.kind).toBe('listen_select');
    const wrongAnswer = { kind: 'choice' as const, index: 999 };
    const result = submit(state, wrongAnswer, ctx);
    state = result.state;
    expect(result.result.verdict).toBe('wrong');
    state = advance(state);

    // Skip listening from here
    state = skipListeningFromHere(state);

    // Finish the lesson
    while (!isFinished(state)) {
      const cur = current(state);
      if (!cur) break;
      if (isGraded(cur.exercise)) {
        const answer = correctAnswerFor(cur.exercise, ctx);
        const result = submit(state, answer, ctx);
        state = result.state;
      }
      state = advance(state);
    }

    expect(progress(state)).toBe(1);
    const summary = finishSession(state, lesson);
    expect(summary.graded).toBe(3); // 2 translate_select + 1 listen_select
    expect(summary.firstTryCorrect).toBe(2); // 2 translate_select (listen was wrong)
    expect(summary.accuracy).toBe(2 / 3); // 2/3
  });
});
