import type { PathStep } from '@app/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { catchUpGateState, openCatchUpLessons, wordCatchUpLessons } from './catchUp';
import { allLessons, playedLessons } from './helpers';

// Real course lessons: pretend u01.l2 was added behind a learner who is at u01.l4 (ADR 0023).
const ids = allLessons().map((l) => l.id).filter((id) => id.startsWith('u01.')).slice(0, 4);
const steps: PathStep[] = ids.map((lessonId) => ({ kind: 'lesson', lessonId }));

describe('catch-up lessons in the store (ADR 0023)', () => {
  it('an unplayed catch-up lesson is not a played lesson, so no review draws on it', () => {
    const played = playedLessons(steps, { nextIndex: 3, newBefore: [1] }, {}).map((l) => l.id);
    expect(played).toEqual([ids[0], ids[2]]);
    // Once played it has progress, and counts.
    const after = playedLessons(steps, { nextIndex: 3, newBefore: [1] }, { [ids[1]!]: { lessonId: ids[1]!, bestAccuracy: 1, completedAt: '2026-10-24T10:00:00.000Z' } });
    expect(after.map((l) => l.id)).toEqual(ids.slice(0, 3));
  });

  it('the gate stays open when the next lesson needs nothing the catch-up lesson teaches', () => {
    expect(catchUpGateState({ steps, path: { nextIndex: 3 }, introduced: new Set() })).toEqual({ kind: 'open' });
  });

  it('closes on the catch-up lesson whose new items the next lesson uses', () => {
    // u01.l2's own items are used later in u01, so u01.l4 needs some of them unless they were introduced elsewhere.
    const gate = catchUpGateState({ steps, path: { nextIndex: 3, newBefore: [1] }, introduced: new Set() });
    expect(gate).toEqual({ kind: 'catchUp', lessonId: ids[1] });
    // Words met elsewhere no longer make it needed, but an open catch-up lesson still comes first (Ben, 2026-11-15).
    const all = new Set(allLessons().flatMap((l) => l.newItems));
    expect(catchUpGateState({ steps, path: { nextIndex: 3, newBefore: [1] }, introduced: all })).toEqual({ kind: 'catchUp', lessonId: ids[1] });
  });
});

describe('word catch-up lessons (the level count, ADR 0023 §5)', () => {
  it('leave out a lesson behind the learner that teaches no words (a story lesson added later)', () => {
    const story = allLessons().find((l) => l.type === 'story' && l.newItems.length === 0)!;
    const teaching = allLessons().find((l) => l.newItems.length > 0 && l.id !== story.id)!;
    const s: PathStep[] = [{ kind: 'lesson', lessonId: teaching.id }, { kind: 'lesson', lessonId: story.id }, { kind: 'lesson', lessonId: 'u29.l1' }];
    expect(wordCatchUpLessons(s, { nextIndex: 3, newBefore: [0, 1] })).toEqual([teaching.id]);
    expect(wordCatchUpLessons(s, { nextIndex: 3, newBefore: [1] })).toEqual([]);
  });
});

describe('open catch-up lessons (the Today card, Ben 2026-11-12)', () => {
  it('include the story and grammar lessons behind the learner that teach no words, in path order', () => {
    // Ben, 2026-11-12: with the word catch-up lessons done, u09.l9, u13.l6, u16.l7 … were left on the path only.
    const story = allLessons().find((l) => l.type === 'story' && l.newItems.length === 0)!;
    const grammar = allLessons().find((l) => l.type === 'grammar' && l.newItems.length === 0)!;
    const s: PathStep[] = [
      { kind: 'lesson', lessonId: grammar.id },
      { kind: 'checkpoint', unitId: 'u09' },
      { kind: 'lesson', lessonId: story.id },
      { kind: 'lesson', lessonId: 'u29.l1' },
    ];
    expect(openCatchUpLessons(s, { nextIndex: 4, newBefore: [0, 1, 2] })).toEqual([grammar.id, story.id]);
    expect(wordCatchUpLessons(s, { nextIndex: 4, newBefore: [0, 1, 2] })).toEqual([]);
    expect(openCatchUpLessons(s, { nextIndex: 4 })).toEqual([]);
  });
});

describe('Continue plays every open catch-up lesson first (Ben, 2026-11-15)', () => {
  it('a story or grammar lesson behind the learner closes the gate too, the first in path order', () => {
    const story = allLessons().find((l) => l.type === 'story' && l.newItems.length === 0)!;
    const grammar = allLessons().find((l) => l.type === 'grammar' && l.newItems.length === 0)!;
    const s: PathStep[] = [{ kind: 'lesson', lessonId: grammar.id }, { kind: 'lesson', lessonId: story.id }, { kind: 'lesson', lessonId: 'u29.l1' }];
    expect(catchUpGateState({ steps: s, path: { nextIndex: 3, newBefore: [0, 1] }, introduced: new Set() })).toEqual({ kind: 'catchUp', lessonId: grammar.id });
    expect(catchUpGateState({ steps: s, path: { nextIndex: 3, newBefore: [1] }, introduced: new Set() })).toEqual({ kind: 'catchUp', lessonId: story.id });
    expect(catchUpGateState({ steps: s, path: { nextIndex: 3, newBefore: [] }, introduced: new Set() })).toEqual({ kind: 'open' });
  });
});
