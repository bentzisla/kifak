import { advance, createSession, current, isGraded, lessonFingerprint, snapshotOf, submit, type SessionState } from '@app/core';
import { describe, expect, it, vi } from 'vitest';

const kv = new Map<string, string>();
vi.mock('./helpers', () => ({
  getRepo: () => ({
    getKv: async (k: string) => kv.get(k) ?? null,
    setKv: async (k: string, v: string) => void kv.set(k, v),
  }),
}));

import { getLesson, lexicon } from '../content';
import { chooseLessonSnapshot, clearLessonSnapshot, loadLessonSnapshot, saveLessonSnapshot, takeChosenLessonSnapshot } from './lessonSnapshot';

const now = new Date('2026-11-10T10:00:00Z');

function oneAnswerInto(lessonId: string): SessionState {
  const lesson = getLesson(lessonId)!;
  let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
  while (!isGraded(current(s)!.exercise)) s = advance(s);
  return submit(s, { kind: 'dont_know' }, { addressGender: 'm', lexicon }).state;
}

const snapOf = (lessonId: string, savedAt = now) =>
  snapshotOf(oneAnswerInto(lessonId), { stepIndex: 2, fingerprint: lessonFingerprint(getLesson(lessonId)!), savedAt })!;

describe('the stored lesson snapshot (I36)', () => {
  it('reads back what was saved, and nothing after it is cleared', async () => {
    kv.clear();
    await saveLessonSnapshot(snapOf('u01.l2'));
    const back = await loadLessonSnapshot(now);
    expect(back?.lessonId).toBe('u01.l2');
    expect(back?.stepIndex).toBe(2);
    await clearLessonSnapshot('u01.l2');
    expect(await loadLessonSnapshot(now)).toBeUndefined();
  });

  it("clearing another lesson leaves the stored one on offer", async () => {
    kv.clear();
    await saveLessonSnapshot(snapOf('u01.l2'));
    await clearLessonSnapshot('u01.l3');
    expect((await loadLessonSnapshot(now))?.lessonId).toBe('u01.l2');
  });

  it('offers nothing a day later, or when the stored text is damaged', async () => {
    kv.clear();
    await saveLessonSnapshot(snapOf('u01.l2'));
    expect(await loadLessonSnapshot(new Date(now.getTime() + 25 * 3600 * 1000))).toBeUndefined();
    kv.set('lesson_snapshot', '{"v":1,"lessonId":"u01.l2"');
    expect(await loadLessonSnapshot(now)).toBeUndefined();
  });

  it('hands the chosen snapshot to its own lesson once', () => {
    const snap = snapOf('u01.l2');
    chooseLessonSnapshot(snap);
    expect(takeChosenLessonSnapshot('u01.l3')).toBeUndefined();
    chooseLessonSnapshot(snap);
    expect(takeChosenLessonSnapshot('u01.l2')).toBe(snap);
    expect(takeChosenLessonSnapshot('u01.l2')).toBeUndefined();
  });
});
