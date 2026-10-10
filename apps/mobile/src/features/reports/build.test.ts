import { EXERCISE_REPORT_REASONS, PROBLEM_REPORT_LIMITS, ProblemReport, SCREEN_REPORT_REASONS } from '@app/sync-protocol';
import { describe, expect, it } from 'vitest';

import { newId } from '@/data/ids';

import { buildExerciseReport, buildFromTarget, buildScreenReport, offeredReasons, reasonsOf, toCode, type ReportEnv } from './build';

const env: ReportEnv = { appVersion: '1.5.2', platform: 'android', contentVersion: '0.1.0' };
const now = new Date('2026-10-10T10:20:30.123Z');
const facts = { lessonId: 'u03.l2', exerciseId: 'u03.l2#4', exerciseKind: 'listen_select', prompt: 'listen: سلام | 1. שלום ✓', answer: '2. להתראות', verdict: 'wrong' as const };

describe('buildExerciseReport', () => {
  it('builds a report the Worker accepts, with the time, the version and the context', () => {
    const id = newId();
    const r = buildExerciseReport({ id, now, env, reason: 'marked_wrong', note: 'התשובה שלי נכונה', route: '/lesson/u03.l2', facts })!;

    expect(ProblemReport.safeParse(r).success).toBe(true);
    expect(r).toMatchObject({
      id,
      source: 'exercise',
      reason: 'marked_wrong',
      note: 'התשובה שלי נכונה',
      at: '2026-10-10T10:20:30.123Z',
      appVersion: '1.5.2',
      platform: 'android',
      contentVersion: '0.1.0',
      route: '/lesson/u03.l2',
      lessonId: 'u03.l2',
      exerciseId: 'u03.l2#4',
      exerciseKind: 'listen_select',
      prompt: facts.prompt,
      answer: facts.answer,
      verdict: 'wrong',
    });
  });

  it('leaves out an empty note and what is not known', () => {
    const r = buildExerciseReport({ id: newId(), now, env: { appVersion: '1.5.2', platform: 'web' }, reason: 'unclear', note: '   ', facts: { lessonId: 'u01.l1', exerciseKind: 'speak', verdict: 'correct' } })!;
    expect(r).not.toHaveProperty('note');
    expect(r).not.toHaveProperty('contentVersion');
    expect(r).not.toHaveProperty('route');
    expect(r).not.toHaveProperty('prompt');
    expect(r).not.toHaveProperty('answer');
  });

  it('cuts the note, the question and the answer to 300 characters', () => {
    const r = buildExerciseReport({ id: newId(), now, env, reason: 'other', note: 'ב'.repeat(900), facts: { ...facts, prompt: 'א'.repeat(900), answer: 'ج'.repeat(900) } })!;
    expect(r.note!.length).toBeLessThanOrEqual(PROBLEM_REPORT_LIMITS.note);
    expect(r.prompt!.length).toBeLessThanOrEqual(PROBLEM_REPORT_LIMITS.prompt);
    expect(r.answer!.length).toBeLessThanOrEqual(PROBLEM_REPORT_LIMITS.answer);
  });

  it('scrubs the free text: emails, tokens and long digit runs do not leave the device', () => {
    const r = buildExerciseReport({ id: newId(), now, env, reason: 'other', note: 'כתבו לי ל-dana@example.com או 0501234567', facts })!;
    expect(r.note).not.toContain('dana@example.com');
    expect(r.note).not.toContain('0501234567');
  });

  it('scrubs the route: ids become :param', () => {
    const r = buildExerciseReport({ id: newId(), now, env, reason: 'other', route: '/friend/4f9c2b7e-1d3a-4e8f-9a6b-0c1d2e3f4a5b?x=1', facts })!;
    expect(r.route).toBe('/friend/:param');
  });

  it('turns ids into the plain code alphabet', () => {
    const r = buildExerciseReport({ id: newId(), now, env, reason: 'other', facts: { ...facts, lessonId: 'review.2026-10-10', exerciseId: 'warm up 1', exerciseKind: 'listen select' } })!;
    expect(r.lessonId).toBe('review.2026-10-10');
    expect(r.exerciseId).toBe('warm-up-1');
    expect(r.exerciseKind).toBe('listen-select');
  });

  it('does not offer "my answer was right" for a correct verdict, and builds nothing for it', () => {
    expect(buildExerciseReport({ id: newId(), now, env, reason: 'marked_wrong', facts: { ...facts, verdict: 'correct' } })).toBeNull();
  });

  it('builds nothing from a reason that is not an exercise reason', () => {
    expect(buildExerciseReport({ id: newId(), now, env, reason: 'display' as never, facts })).toBeNull();
  });
});

describe('buildScreenReport', () => {
  it('builds a screen report with the route and no lesson fields outside a lesson', () => {
    const r = buildScreenReport({ id: newId(), now, env, reason: 'display', route: '/lesson-complete' })!;
    expect(ProblemReport.safeParse(r).success).toBe(true);
    expect(r).toMatchObject({ source: 'screen', reason: 'display', route: '/lesson-complete' });
    expect(r).not.toHaveProperty('lessonId');
    expect(r).not.toHaveProperty('verdict');
  });

  it('inside a lesson it carries the lesson and the exercise like an exercise report', () => {
    const r = buildScreenReport({ id: newId(), now, env, reason: 'stuck', route: '/lesson/u03.l2', facts: { ...facts, answer: undefined, verdict: undefined } })!;
    expect(r).toMatchObject({ source: 'screen', lessonId: 'u03.l2', exerciseId: 'u03.l2#4', exerciseKind: 'listen_select', prompt: facts.prompt });
    expect(r).not.toHaveProperty('answer');
    expect(r).not.toHaveProperty('verdict');
  });

  it('builds nothing from an exercise reason', () => {
    expect(buildScreenReport({ id: newId(), now, env, reason: 'audio' as never })).toBeNull();
  });
});

describe('offeredReasons', () => {
  it('offers "marked wrong" only after a wrong or almost verdict', () => {
    expect(offeredReasons('exercise', 'wrong')).toEqual([...EXERCISE_REPORT_REASONS]);
    expect(offeredReasons('exercise', 'almost')).toEqual([...EXERCISE_REPORT_REASONS]);
    expect(offeredReasons('exercise', 'correct')).toEqual(EXERCISE_REPORT_REASONS.filter((r) => r !== 'marked_wrong'));
  });

  it('offers the screen reasons for a screen', () => {
    expect(offeredReasons('screen')).toEqual([...SCREEN_REPORT_REASONS]);
  });
});

describe('toCode', () => {
  it('keeps the allowed alphabet, replaces the rest and caps the length', () => {
    expect(toCode('u03.l2#4', 80)).toBe('u03.l2#4');
    expect(toCode('שלום x', 80)).toBe('-----x');
    expect(toCode('a'.repeat(100), 40)).toHaveLength(40);
    expect(toCode('', 40)).toBeUndefined();
    expect(toCode(undefined, 40)).toBeUndefined();
  });
});

describe('buildFromTarget', () => {
  const input = { id: '01a1255e-da55-7707-8707-070707070707', now, env };

  it('builds an exercise report for an exercise target', () => {
    const r = buildFromTarget({ source: 'exercise', facts, route: '/lesson/u03.l2' }, { ...input, reason: 'unclear' })!;
    expect(r).toMatchObject({ source: 'exercise', reason: 'unclear', lessonId: 'u03.l2', route: '/lesson/u03.l2' });
  });

  it('builds a screen report for a screen target, with the lesson when inside one', () => {
    expect(buildFromTarget({ source: 'screen', route: '/(tabs)/learn' }, { ...input, reason: 'text', note: 'x' })).toMatchObject({ source: 'screen', reason: 'text', note: 'x' });
    expect(buildFromTarget({ source: 'screen', route: '/lesson/u03.l2', facts }, { ...input, reason: 'stuck' })).toMatchObject({ lessonId: 'u03.l2', verdict: 'wrong' });
  });

  it('offers the reasons of its source', () => {
    expect(reasonsOf({ source: 'exercise', facts: { ...facts, verdict: 'correct' } })).not.toContain('marked_wrong');
    expect(reasonsOf({ source: 'screen', route: '/' })).toEqual([...SCREEN_REPORT_REASONS]);
  });

  it('refuses a reason of the other source', () => {
    expect(buildFromTarget({ source: 'screen', route: '/' }, { ...input, reason: 'several_correct' })).toBeNull();
  });
});
