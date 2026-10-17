import { lessonOrder, type Exercise, type Lesson } from '@app/content-schema';
import {
  emptyChallengeState,
  isCheckpointLessonId,
  isReviewLessonId,
  isUnitTestLessonId,
  medianLatenciesByKind,
  pickWarmup,
  type ChallengeState,
  type LatencySample,
  type SessionOptions,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { course, lexicon } from '../content';
import { importanceOfId } from '../importance';
import { playedLessons, reviewStatesOf, today } from './helpers';
import { effectiveLevels } from './outcome';
import type { AppState } from './types';

/** The challenge engine's device state (ADR 0008 §4-§5) and what the lesson player needs from it. */
export type ChallengeSlice = {
  /**
   * The per-skill accuracy windows and levels, loaded by `init()` and refreshed after every lesson. Persisted in the
   * repo's key/value store (`challenge_state`). Screens read levels from `sessionOptionsFor` / `SessionOutcome`, not from here.
   */
  challengeState: ChallengeState;
  /** The last 300 first-try answer times (`latency_history`, oldest first): the baseline of the personal medians. */
  latencyHistory: LatencySample[];

  /**
   * The options to start a lesson player with: `createSession(lesson, prefs, store.sessionOptionsFor(lesson))`.
   * Synchronous, built from what the store already holds (so call it after `init()`); `now` defaults to the clock.
   *  - `levels`: the challenge level of each skill (`challengeState`); all 0 when `prefs.challenge` is 'gentle';
   *  - `lexicon` and `lessonType`: what the challenge transforms read (`real_life` lessons are never transformed);
   *  - `medianLatencyMs`: the learner's median answer time per exercise kind, for the easy / slow FSRS grades;
   *  - a unit test (ADR 0008 §6) gets `{}`: no levels, no warm-up, no medians, the authored exercises as they are;
   *  - `warmup`: up to 3 review exercises to play before the lesson (ADR 0008 §3; the most neglected due or never-graded
   *    items, never a mastered one, ADR 0012 §4), `[]` for a checkpoint, a review, a learner with no card yet (so never
   *    in the very first lesson) and when nothing is eligible. The lesson being started is never a source of its own warm-up.
   */
  sessionOptionsFor(lesson: Lesson, now?: Date): SessionOptions;
};

export const createChallengeSlice: StateCreator<AppState, [], [], ChallengeSlice> = (_set, get) => ({
  challengeState: emptyChallengeState(),
  latencyHistory: [],

  sessionOptionsFor(lesson, now = new Date()) {
    // A unit test (ADR 0008 §6) plays the authored exercises as they are: no warm-up, no levels, no transforms, no latency grades.
    if (isUnitTestLessonId(lesson.id)) return {};
    const { prefs, challengeState, latencyHistory, cards, steps, path, lessonProgress } = get();
    const states = reviewStatesOf(cards);

    let warmup: Exercise[] = [];
    if (states.length > 0 && !isCheckpointLessonId(lesson.id) && !isReviewLessonId(lesson.id)) {
      warmup = pickWarmup({
        states,
        now,
        importanceOf: importanceOfId,
        lessons: playedLessons(steps, path.nextIndex, lessonProgress).filter((l) => l.id !== lesson.id),
        lexicon,
        learned: new Set(Object.keys(cards)),
        lessonOrder: lessonOrder(course),
        seed: `${lesson.id}|${today(now)}`,
        enabledKinds: course.course.enabledExerciseKinds,
        skipSpeaking: !prefs.micOn,
        // ADR 0012 §4: an item never graded since its intro joins the warm-up three completed lessons later.
        lessonCompletedAt: Object.values(lessonProgress).map((p) => p.completedAt),
      });
    }

    return {
      levels: effectiveLevels(challengeState, prefs.challenge),
      lexicon,
      lessonType: lesson.type,
      medianLatencyMs: medianLatenciesByKind(latencyHistory),
      warmup,
    };
  },
});
