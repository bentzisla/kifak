import { create } from 'zustand';

import { setContentGender } from '../content';
import { createChallengeSlice } from './challenge';
import { createContentSlice } from './content';
import { createPrefsSlice } from './prefs';
import { createProgressSlice } from './progress';
import { createReviewSlice } from './review';
import { createSignalsSlice } from './signals';
import { createSyncSlice } from './sync';
import { createTestOutSlice } from './testout';
import type { AppState } from './types';

export { deviceTimeZone } from './helpers';
export type { AppState } from './types';
export type { RecordCheckpointInput, RecordLessonInput } from './progress';
export type { RecordReviewInput, ReviewOrigin } from './review';
export { reviewResultOf } from './review';
export { finishedSectionId, sectionRefreshItems, sectionRefreshState, setSectionRefreshEnabled } from './refresh';
export { reviewStepState, setReviewStepsEnabled } from './reviewStep';
export { gateBeforeStep } from './routeGate';
export { catchUpGateState, openCatchUpLessons, wordCatchUpLessons } from './catchUp';
export { pathLineState } from './pathLine';
export { metOf } from './buildReview';
export type { PathLine, PathLineInput } from './pathLine';
export { chooseLessonSnapshot, clearLessonSnapshot, loadLessonSnapshot, saveLessonSnapshot, takeChosenLessonSnapshot } from './lessonSnapshot';
export type { SectionRefreshState } from './refresh';
export type { RecordTestOutInput, TestOutOutcome, TestOutSlice } from './testout';
export { cardKeyOf, requestedCard } from './signals';
export type { CardFeedback, CardRef, RemedyRequest, SignalsSlice } from './signals';
export type { ContentSlice, RefreshContentOptions } from './content';
export { setSyncTransport } from './sync';
export type { SyncReason, SyncSlice, SyncStatus } from './sync';
export type { ContentUnitState, UnitContentStatus } from './contentStatus';
export { effectiveLevels, zeroLevels } from './outcome';
export type { LevelChange, SessionOutcome } from './outcome';

/** The app store, composed from the slices (zustand "slices" pattern): see `./types` for how to add one. */
export const useAppStore = create<AppState>()((...a) => ({
  ...createProgressSlice(...a),
  ...createReviewSlice(...a),
  ...createPrefsSlice(...a),
  ...createChallengeSlice(...a),
  ...createContentSlice(...a),
  ...createSyncSlice(...a),
  ...createTestOutSlice(...a),
  ...createSignalsSlice(...a),
}));

// Learner-gendered Hebrew in content follows the saved gender (ADR 0004).
setContentGender(useAppStore.getState().prefs.addressGender);
useAppStore.subscribe((s) => setContentGender(s.prefs.addressGender));
