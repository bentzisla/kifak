import { describe, expect, it } from 'vitest';
import type { CourseBundle, Lesson } from '@app/content-schema';
import course from '../../../../generated/content/course.json';
import { advance, correctAnswerFor, createSession, current, isFinished, isGraded, progress, skipListeningFromHere, submit } from './index';

const bundle = course as unknown as CourseBundle;
const lessons: Lesson[] = bundle.units.flatMap((u) => u.lessonsData);
const ctx = { addressGender: 'm' as const, lexicon: bundle.lexicon };
const LISTEN = ['listen_select', 'listen_type'];

describe('skipListeningFromHere', () => {
  it('drops the remaining listening exercises from progress and accuracy', () => {
    const lesson = lessons.find((l) => l.exercises.some((e) => LISTEN.includes(e.kind)))!;
    let s = createSession(lesson, { skipSpeaking: false, skipListening: false });
    const n = s.exercises.filter((x) => LISTEN.includes(x.exercise.kind)).length;
    const total = s.totalGraded;
    s = skipListeningFromHere(s);
    expect(s.totalGraded).toBe(total - n);
    while (!isFinished(s)) {
      const cur = current(s)!;
      expect(LISTEN).not.toContain(cur.exercise.kind);
      if (isGraded(cur.exercise)) s = submit(s, correctAnswerFor(cur.exercise, ctx), ctx).state;
      s = advance(s);
    }
    expect(progress(s)).toBe(1);
  });
});
