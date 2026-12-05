import { buildUnitTest, recordActivity, testOutOffer, TESTOUT_RUNS, type LessonRun, type SessionSummary, type StepId, type TestOutOffer } from '@app/core';
import type { StateCreator } from 'zustand';

import { course } from '../content';
import { newId } from '../ids';
import { writeTestOut } from '../persist';
import { settlePath } from './contentSync';
import { afterSaved, getRepo, today } from './helpers';
import { loadNumbers } from './load';
import { levelClosedPatch, outcomeOf, type SessionOutcome } from './outcome';
import type { AppState } from './types';

export type RecordTestOutInput = {
  /** `unittest`: the silent unit test (`buildUnitTest`). `checkpoint`: the unit's checkpoint, reached through the offer. */
  kind: 'unittest' | 'checkpoint';
  unitId: string;
  result: SessionSummary;
  now: Date;
};

/** What a finished test-out earned, for the Lesson Complete screen: the usual outcome plus `testOut`. */
export type TestOutOutcome = SessionOutcome & { testOut: NonNullable<SessionOutcome['testOut']> };

/** The "jump ahead" offer (ADR 0008 §6): the learner's recent lesson plays, the offer they make, and recording a test-out. */
export type TestOutSlice = {
  /**
   * The last (up to 3) lesson plays, oldest first: `recordLessonResult` appends one, a test-out clears them. Persisted per
   * store in the repo's key/value store (`testout_runs`) and loaded with the rest of the store state. Reviews,
   * checkpoints and unit tests never add to it.
   */
  recentLessonRuns: LessonRun[];

  /**
   * The offer the learner's recent plays make right now (`testOutOffer`): a jump to the unit's checkpoint, or to its unit
   * test, with the lesson steps passing would complete. `null` when there is none. Reads the completed steps from the repo.
   */
  testOutOfferNow(): Promise<TestOutOffer | null>;

  /**
   * A finished unit test or test-out checkpoint (`writeTestOut`, one transaction): XP 15 for a pass and 5 for a try that
   * failed, a streak day, the grades, and, when passed, the unit's remaining lesson steps marked completed with their new
   * items scheduled `good`. A failed try leaves the path where it was. Clears `recentLessonRuns`. The outcome carries
   * `testOut: { passed, completedLessons }` (and, for a checkpoint, its verdict).
   */
  recordTestOutResult(input: RecordTestOutInput): Promise<TestOutOutcome>;
};

export const createTestOutSlice: StateCreator<AppState, [], [], TestOutSlice> = (set, get) => ({
  recentLessonRuns: [],

  async testOutOfferNow() {
    const { steps, recentLessonRuns } = get();
    if (recentLessonRuns.length < TESTOUT_RUNS) return null; // nothing to read from the repo for
    const completed = new Set<StepId>((await getRepo().getCompletedSteps()).keys());
    const offer = testOutOffer({ bundle: course, steps, completed, runs: recentLessonRuns });
    // With the mic off a checkpoint cannot check speaking, and an unchecked pass skips nothing (writeTestOut): offer the
    // silent unit test instead, when the unit has enough exercises for one.
    if (offer?.target.kind === 'checkpoint' && !get().prefs.micOn) {
      return buildUnitTest(course, offer.unitId, 0) ? { ...offer, target: { kind: 'unittest', unitId: offer.unitId } } : null;
    }
    return offer;
  },

  async recordTestOutResult({ kind, unitId, result, now }) {
    const r = getRepo();
    const day = today(now);
    const streak = recordActivity(get().streak, day);
    const steps = get().steps;
    const before = get().path;
    const written = await writeTestOut(r, {
      kind,
      unitId,
      result,
      now,
      dayOf: today,
      day,
      newEventId: newId,
      streak,
      bundle: course,
      steps,
      includeSection0: get().prefs.includeSection0,
    });
    const outcome: TestOutOutcome = {
      ...outcomeOf(written, get()),
      ...levelClosedPatch(steps, before, written),
      testOut: { passed: written.passed, completedLessons: written.completedLessons },
    };

    // Saved: from here on nothing rejects (see `afterSaved`).
    set((s) => ({
      streak,
      recentLessonRuns: [],
      // `written.nextIndex` is an index into `steps`; a content update may have replaced them meanwhile (settled below).
      ...(s.steps === steps ? { path: { nextIndex: written.nextIndex, newBefore: written.newBefore } } : {}),
    }));
    await afterSaved('test-out', async () => {
      const [numbers, progress] = await Promise.all([loadNumbers(r, now, get().prefs.dailyGoalMinutes), r.getLessonProgress()]);
      set({ ...numbers, lessonProgress: Object.fromEntries(progress.map((p) => [p.lessonId, p])) });
      if (get().steps !== steps) await settlePath();
    });
    get().scheduleContentRefresh(now); // the frontier moved: fetch what is now ahead
    get().scheduleSync();
    return outcome;
  },
});
