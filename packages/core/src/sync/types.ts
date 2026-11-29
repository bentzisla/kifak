import type { LocalDay } from '../progress/localDay';
import type { CardJson, Grade } from '../srs/fsrs';
import type { MistakeType } from '../engine/mistakes';

/*
 * Domain types of the offline-first event log (ADR 0007 §3). Plain TS on purpose: `@app/sync-protocol`
 * mirrors them with Zod, so field names here are the wire format and must not drift.
 */

/** `'lesson:u01.l1'` | `'checkpoint:u05'` | `'unittest:u12'`. Stored instead of an index so content updates cannot move a learner. */
export type StepId = string;

/**
 * One graded item inside a finished session. `at` is when it was answered (ISO UTC).
 * `latencyMs`, `kind` and `skill` are part of the wire format (`@app/sync-protocol`) but the app does not write them:
 * a session grades an item once, from every exercise that touched it, so there is no single kind, skill or time to
 * report (audit C6). `replayCard` reads `latencyMs` only to order reviews that share an instant. The one exception
 * (ADR 0027 §2a): `skill: 'speaking'` on a `good` or `easy` entry means the item was said aloud from
 * memory in the session and the recognizer heard it (`spokenItems`).
 */
export type ReviewEntry = {
  itemId: string;
  grade: Grade;
  at: string;
  latencyMs?: number;
  kind?: string;
  skill?: 'recognition' | 'production' | 'listening' | 'speaking';
  /**
   * ADR 0018 §2: why the item's first wrong first try in the session was wrong (on an `again` grade only). `otherItemId`
   * is the item a `confusion` was with. The confusion pairs (ADR 0018 §3) are derived from these.
   */
  mistake?: { type: MistakeType; otherItemId?: string };
  /** ADR 0018 §3: a first-try correct choice in the session put this item next to its confusion partner `contrast`. */
  contrast?: string;
  /**
   * ADR 0019 §3 as amended by decision D10: the grade came only from recognition. On a `hard` it moves a card only when it is
   * due and never changes its difficulty (`GradeContext.recognitionOnly`); an older client reads the entry as a plain `hard`.
   * On a `good` (a card's first graded answer, `settleRecognitionGrade`, since 1.10.82) it schedules as a plain `good`, and only
   * tells the proven level (`provenItems`) that it was no recall.
   */
  recognitionOnly?: true;
};

/** A finished lesson, review, checkpoint, warm-up or unit test. Immutable once written. */
export type SessionEvent = {
  id: string;
  type: 'session';
  createdAt: string;
  sessionKind: 'lesson' | 'review' | 'checkpoint' | 'warmup' | 'unittest';
  stepId?: StepId;
  completedStep: boolean;
  localDay: LocalDay;
  xp: number;
  accuracy: number;
  reviews: ReviewEntry[];
  newItems?: string[];
  /** ADR 0029 §1: how long the session took, pauses cut (`activeSecondsOf`); absent when it was not measured. */
  activeSeconds?: number;
};

/** Snapshot of everything a device knew before it started syncing (written once by the migration). */
export type BaselineEvent = {
  id: string;
  type: 'baseline';
  createdAt: string;
  cards: Record<string, CardJson>;
  completedSteps: StepId[];
  xpByDay: Record<LocalDay, number>;
  lessonBest?: Record<string, { bestAccuracy: number; completedAt: string }>;
  streak?: { current: number; longest: number; lastDay: LocalDay | null };
};

export type AccountPrefs = {
  name?: string;
  addressGender: 'm' | 'f';
  includeSection0: boolean;
  dailyGoalMinutes: 5 | 10 | 15 | 20 | 30 | 45 | 60;
  translit: boolean | null;
  speechCheck: boolean;
  challenge?: 'adaptive' | 'gentle';
};

/** Some account prefs changed. Each field merges on its own: the latest `updatedAt` wins. */
export type PrefsEvent = {
  id: string;
  type: 'prefs';
  createdAt: string;
  updatedAt: string;
  values: Partial<AccountPrefs>;
};

export type SyncEvent = SessionEvent | BaselineEvent | PrefsEvent;
