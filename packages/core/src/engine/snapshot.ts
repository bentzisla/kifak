import type { Lesson } from '@app/content-schema';

import { fnv1a64Hex } from '../tts/ttsKey';
import { advance, current, isFinished, type SessionState } from './session';

/*
 * A lesson in progress, kept on the device so that a lesson the app lost (killed in the background, a crash, a closed
 * tab) can be picked up where it stopped instead of starting over (open item I36, audit PLY-09). Pure: the app stores
 * the snapshot as JSON and passes the clock in.
 *
 * The session state is plain data (core's `SessionState` is immutable and serialisable), so the snapshot is the state
 * itself plus what tells whether it still fits: the lesson, the lesson's content (a content update that changed the
 * lesson throws the snapshot away), its age, and the two "not now" switches the player keeps beside the state.
 */

/** Bumped when the snapshot's shape or `SessionState` changes in a way an older snapshot cannot be read as. */
export const SESSION_SNAPSHOT_VERSION = 1;
/** A lesson left for longer than this starts over: the learner no longer remembers where they were. */
export const SESSION_SNAPSHOT_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export interface SessionSnapshot {
  readonly v: number;
  readonly lessonId: string;
  /** The path step the lesson was opened for (the route's `step`), so the result lands on the same step. */
  readonly stepIndex: number;
  /** `lessonFingerprint` of the lesson the session was built from. */
  readonly fingerprint: string;
  /** When it was saved (ISO). */
  readonly savedAt: string;
  /** "אי אפשר לדבר עכשיו" / "אי אפשר להקשיב עכשיו" was pressed in this lesson. */
  readonly skipSpeaking: boolean;
  readonly cantListen: boolean;
  readonly state: SessionState;
}

/** Identifies a lesson's content: any change to its exercises gives a new value. */
export function lessonFingerprint(lesson: Pick<Lesson, 'id' | 'exercises'>): string {
  return fnv1a64Hex(`${lesson.id}|${JSON.stringify(lesson.exercises)}`);
}

/** Worth keeping: something was answered (right or not), and the lesson is not over. */
export function isResumable(state: SessionState): boolean {
  return state.attempts > 0 && !isFinished(state);
}

/**
 * The snapshot of `state`, or undefined when there is nothing worth keeping (`isResumable`). A state that shows an
 * answer's feedback is saved as if "המשך" was pressed: the answer is already graded, and the learner comes back to the
 * next exercise rather than to a feedback sheet without the answer it was about.
 */
export function snapshotOf(
  state: SessionState,
  o: { stepIndex: number; fingerprint: string; savedAt: Date; skipSpeaking?: boolean; cantListen?: boolean },
): SessionSnapshot | undefined {
  const settled = state.phase === 'feedback' ? advance(state) : state;
  if (!isResumable(settled)) return undefined;
  return {
    v: SESSION_SNAPSHOT_VERSION,
    lessonId: settled.lessonId,
    stepIndex: o.stepIndex,
    fingerprint: o.fingerprint,
    savedAt: o.savedAt.toISOString(),
    skipSpeaking: !!o.skipSpeaking,
    cantListen: !!o.cantListen,
    state: settled,
  };
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isCount = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;

/**
 * A stored snapshot (already JSON-parsed), if it can be resumed now: the right version, a well-formed state that is
 * mid-lesson, saved at most `maxAgeMs` before `now` (and not in the future), and, when `lesson` is given, built from
 * that lesson's current content. Anything else is undefined; it never throws.
 */
export function readSnapshot(
  raw: unknown,
  o: { now: Date; lesson?: Pick<Lesson, 'id' | 'exercises'>; maxAgeMs?: number },
): SessionSnapshot | undefined {
  if (!isRecord(raw) || raw.v !== SESSION_SNAPSHOT_VERSION) return undefined;
  const { lessonId, stepIndex, fingerprint, savedAt, state } = raw;
  if (typeof lessonId !== 'string' || typeof fingerprint !== 'string' || typeof savedAt !== 'string') return undefined;
  if (typeof stepIndex !== 'number' || !Number.isInteger(stepIndex) || stepIndex < -1) return undefined;
  const at = Date.parse(savedAt);
  const age = o.now.getTime() - at;
  if (!Number.isFinite(at) || age < 0 || age > (o.maxAgeMs ?? SESSION_SNAPSHOT_MAX_AGE_MS)) return undefined;
  if (o.lesson && (o.lesson.id !== lessonId || lessonFingerprint(o.lesson) !== fingerprint)) return undefined;
  if (!isWellFormed(state, lessonId)) return undefined;
  // JSON writes an `undefined` array entry as null: `promptKeys` holds undefined for a slot with no prompt.
  const keys = state.promptKeys;
  const restored = Array.isArray(keys) ? { ...state, promptKeys: keys.map((k: unknown) => (typeof k === 'string' ? k : undefined)) } : state;
  return { ...(raw as unknown as SessionSnapshot), state: restored };
}

/** Enough of `SessionState` to be sure the player can draw it: the exercises the queue points at, a cursor inside it. */
function isWellFormed(state: unknown, lessonId: string): state is SessionState {
  if (!isRecord(state) || state.lessonId !== lessonId || state.phase !== 'answering') return false;
  const { exercises, queue, cursor, totalGraded, completedGraded, attempts, correctRun, longestCorrectRun } = state;
  if (!Array.isArray(exercises) || !Array.isArray(queue)) return false;
  if (![cursor, totalGraded, completedGraded, attempts, correctRun, longestCorrectRun].every(isCount)) return false;
  if (!isRecord(state.firstTry) || !isRecord(state.itemOutcomes) || !isRecord(state.firstTryInfo) || typeof state.tracking !== 'boolean') return false;
  for (const ex of exercises) if (!isRecord(ex) || !isRecord(ex.exercise) || typeof ex.authoredIndex !== 'number') return false;
  for (const q of queue) if (!isRecord(q) || !isCount(q.slot) || q.slot >= exercises.length || !isCount(q.attempt)) return false;
  const s = state as unknown as SessionState;
  return isResumable(s) && current(s) !== undefined;
}
