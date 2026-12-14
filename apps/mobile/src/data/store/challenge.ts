import { extraLessonOrder, lessonOrder, type Exercise, type Lesson } from '@app/content-schema';
import {
  emptyChallengeState,
  isCheckpointLessonId,
  isReadingUnitId,
  isLeech,
  isUnlearned,
  isReviewLessonId,
  isUnitTestLessonId,
  medianLatenciesByKind,
  partnersOf,
  pickRemedy,
  pickWarmup,
  remedyCardsOf,
  remedySlotOf,
  reviewPressure,
  stepIdOf,
  unitIdOfLessonId,
  warmupSizeFor,
  type ChallengeState,
  type LatencySample,
  type RemedyCard,
  type RemedySlot,
  type SessionOptions,
} from '@app/core';
import type { StateCreator } from 'zustand';

import { course, lexicon, msaForms } from '../content';
import { importanceOfId } from '../importance';
import { playedLessons, reviewStatesOf, today } from './helpers';
import { effectiveLevels } from './outcome';
import { sectionOfUnit } from './refresh';
import { requestedCard } from './signals';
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
   *  - a unit test (ADR 0008 §6) and a reading lesson (ADR 0025 §10) get `{}`: no levels, no warm-up, no medians, the authored exercises as they are;
   *  - `warmup`: 3 to 8 review exercises by review pressure (`warmupSizeFor`, ADR 0019 §2) to play before the lesson (ADR 0008 §3; the most neglected due or never-graded
   *    items, never a mastered one, ADR 0012 §4), `[]` for a checkpoint, a review, a learner with no card yet (so never
   *    in the very first lesson) and when nothing is eligible. The lesson being started is never a source of its own warm-up.
   *  - ADR 0018: `msaForms` and `contrastPartners` (the active confusion pairs) for the learning signals; the warm-up gives
   *    a picked item in a pair its contrast exercise; `remedy`: the card to open a path lesson with (`pickRemedy`: a
   *    "לא הבנתי" request, else a linked card whose trigger fires), never in a checkpoint, review or unit test.
   */
  sessionOptionsFor(lesson: Lesson, now?: Date): SessionOptions;
};

export const createChallengeSlice: StateCreator<AppState, [], [], ChallengeSlice> = (_set, get) => ({
  challengeState: emptyChallengeState(),
  latencyHistory: [],

  sessionOptionsFor(lesson, now = new Date()) {
    // A unit test (ADR 0008 §6) plays the authored exercises as they are: no warm-up, no levels, no transforms, no latency grades.
    if (isUnitTestLessonId(lesson.id)) return {};
    // A reading lesson (ADR 0025 §10) teaches reading only: no warm-up of earlier vocabulary (in letters not taught yet),
    // no challenge transforms, no remedy card, the authored drill as it is.
    if (isReadingUnitId(unitIdOfLessonId(lesson.id) ?? '')) return {};
    const { prefs, challengeState, latencyHistory, cards, steps, path, lessonProgress, introduced, confusionPairs } = get();
    const states = reviewStatesOf(cards);
    const contrastPartners = partnersOf(confusionPairs);
    const pathLesson = !isCheckpointLessonId(lesson.id) && !isReviewLessonId(lesson.id);

    let warmup: Exercise[] = [];
    if (states.length > 0 && !isCheckpointLessonId(lesson.id) && !isReviewLessonId(lesson.id)) {
      warmup = pickWarmup({
        // ADR 0019 §4: an item whose intro card was never shown is not warmed up (its first review shows the card),
        // not tested inside another item's exercise and not a distractor.
        states,
        notIntroduced: new Set(states.filter((s) => !introduced.has(s.itemId)).map((s) => s.itemId)),
        now,
        importanceOf: importanceOfId,
        lessons: playedLessons(steps, path, lessonProgress).filter((l) => l.id !== lesson.id),
        lexicon,
        learned: new Set(Object.keys(cards)),
        lessonOrder: lessonOrder(course),
        extraLessons: extraLessonOrder(course),
        seed: `${lesson.id}|${today(now)}`,
        enabledKinds: course.course.enabledExerciseKinds,
        skipSpeaking: !prefs.micOn,
        // ADR 0012 §4: an item never graded since its intro joins the warm-up three completed lessons later.
        lessonCompletedAt: Object.values(lessonProgress).map((p) => p.completedAt),
        contrasts: contrastPartners,
        // ADR 0019 §2: 3 exercises for a light queue, up to 8 for a heavy one.
        max: warmupSizeFor(reviewPressure(states, now, importanceOfId)),
        reintroduce: new Set(states.filter((s) => isUnlearned(s.card)).map((s) => s.itemId)),
      });
    }
    const remedy = pathLesson ? remedyFor(get(), lesson, now) : undefined;

    return {
      levels: effectiveLevels(challengeState, prefs.challenge),
      lexicon,
      lessonType: lesson.type,
      medianLatencyMs: medianLatenciesByKind(latencyHistory),
      warmup,
      msaForms,
      contrastPartners,
      ...(remedy ? { remedy } : {}),
    };
  },
});

/** The step ids of the section `lessonId` is in (ADR 0018 §4: "3 mistakes of a type within the current section"). */
function sectionStepIds(state: Pick<AppState, 'steps'>, lessonId: string): Set<string> {
  const section = sectionOfUnit(unitIdOfLessonId(lessonId) ?? '');
  if (section === undefined) return new Set();
  const unitOf = (s: AppState['steps'][number]) => (s.kind === 'lesson' ? unitIdOfLessonId(s.lessonId) : s.unitId);
  return new Set(state.steps.filter((s) => sectionOfUnit(unitOf(s) ?? '') === section).map(stepIdOf));
}

/** The remedy card to open `lesson` with (ADR 0018 §4-§5), from the played lessons' linked cards and the learner's signals. */
function remedyFor(state: AppState, lesson: Lesson, now: Date): RemedySlot | undefined {
  const played = playedLessons(state.steps, state.path, state.lessonProgress);
  const picked = pickRemedy({
    cards: remedyCardsOf(played),
    requested: state.remedyRequests.map(requestedCard).filter((c): c is RemedyCard => c !== undefined),
    leeches: new Set(Object.entries(state.cards).filter(([, c]) => isLeech(c)).map(([id]) => id)),
    pairs: state.confusionPairs,
    mistakes: state.mistakes,
    sectionSteps: sectionStepIds(state, lesson.id),
    shown: state.remedyShown,
    now,
    lessonId: lesson.id,
  });
  return picked ? remedySlotOf(picked) : undefined;
}
