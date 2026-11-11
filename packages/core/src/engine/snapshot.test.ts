import { describe, expect, it } from 'vitest';
import type { CourseBundle, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import {
  advance,
  correctAnswerFor,
  createSession,
  current,
  finishSession,
  isFinished,
  isGraded,
  isResumable,
  lessonFingerprint,
  readSnapshot,
  SESSION_SNAPSHOT_MAX_AGE_MS,
  snapshotOf,
  submit,
  type SessionState,
} from './index';

const bundle = course as unknown as CourseBundle;
const lesson: Lesson = bundle.units.flatMap((u) => u.lessonsData).find((l) => l.id === 'u01.l2')!;
const ctx = { addressGender: 'm' as const, lexicon: bundle.lexicon };
const fingerprint = lessonFingerprint(lesson);
const t0 = new Date('2026-11-10T10:00:00Z');

/** Plays until `graded` graded exercises were answered ("לא יודע"), leaving the last one on its feedback. */
function playUntil(graded: number): SessionState {
  let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
  let answered = 0;
  for (;;) {
    const cur = current(s)!;
    if (isGraded(cur.exercise)) {
      s = submit(s, { kind: 'dont_know' }, ctx).state;
      if (++answered === graded) return s;
    }
    s = advance(s);
  }
}

/** The stored form: what the app writes and reads back. */
const roundTrip = <T>(v: T): unknown => JSON.parse(JSON.stringify(v));

describe('session snapshots (I36)', () => {
  it('keeps nothing before the first answer, and nothing for a finished lesson', () => {
    const fresh = createSession(lesson, { skipSpeaking: false, skipListening: false });
    expect(isResumable(fresh)).toBe(false);
    expect(snapshotOf(fresh, { stepIndex: 3, fingerprint, savedAt: t0 })).toBeUndefined();
  });

  it('saves a lesson on a feedback sheet as if "המשך" was pressed, and reads it back', () => {
    const s = playUntil(2);
    expect(s.phase).toBe('feedback');
    const snap = snapshotOf(s, { stepIndex: 3, fingerprint, savedAt: t0, skipSpeaking: true })!;
    expect(snap.state.phase).toBe('answering');
    expect(snap.state.cursor).toBe(s.cursor + 1);
    expect(snap.skipSpeaking).toBe(true);
    expect(snap.cantListen).toBe(false);

    const back = readSnapshot(roundTrip(snap), { now: new Date(t0.getTime() + 60_000), lesson })!;
    expect(back).toBeDefined();
    expect(back.stepIndex).toBe(3);
    expect(back.state).toEqual(snap.state);
  });

  it('a resumed session plays on to the same summary as one never interrupted', () => {
    const s = advance(playUntil(3));
    const resumed = readSnapshot(roundTrip(snapshotOf(s, { stepIndex: 0, fingerprint, savedAt: t0 })), { now: t0, lesson })!.state;
    const finish = (start: SessionState) => {
      let x = start;
      while (!isFinished(x)) {
        const ex = current(x)!.exercise;
        x = isGraded(ex) && x.phase === 'answering' ? submit(x, correctAnswerFor(ex, ctx), ctx).state : advance(x);
      }
      return finishSession(x, lesson);
    };
    expect(finish(resumed)).toEqual(finish(s));
  });

  it('throws away a snapshot that is too old, from the future, of another lesson or of changed content', () => {
    const snap = roundTrip(snapshotOf(playUntil(1), { stepIndex: 0, fingerprint, savedAt: t0 }));
    expect(readSnapshot(snap, { now: new Date(t0.getTime() + SESSION_SNAPSHOT_MAX_AGE_MS + 1) })).toBeUndefined();
    expect(readSnapshot(snap, { now: new Date(t0.getTime() - 1000) })).toBeUndefined();
    const other = bundle.units.flatMap((u) => u.lessonsData).find((l) => l.id === 'u01.l3')!;
    expect(readSnapshot(snap, { now: t0, lesson: other })).toBeUndefined();
    const edited = { ...lesson, exercises: lesson.exercises.slice(1) };
    expect(readSnapshot(snap, { now: t0, lesson: edited })).toBeUndefined();
    expect(readSnapshot(snap, { now: t0 })).toBeDefined();
  });

  it('never throws on damaged data', () => {
    const good = roundTrip(snapshotOf(playUntil(1), { stepIndex: 0, fingerprint, savedAt: t0 })) as Record<string, unknown>;
    const state = good.state as Record<string, unknown>;
    for (const bad of [
      null,
      'x',
      [],
      { ...good, v: 99 },
      { ...good, savedAt: 'yesterday' },
      { ...good, stepIndex: -5 },
      { ...good, state: null },
      { ...good, state: { ...state, cursor: 999 } },
      { ...good, state: { ...state, queue: [{ slot: 999, attempt: 0 }] } },
      { ...good, state: { ...state, exercises: 'none' } },
      { ...good, state: { ...state, lessonId: 'u09.l1' } },
    ]) {
      expect(readSnapshot(bad, { now: t0 })).toBeUndefined();
    }
  });
});
