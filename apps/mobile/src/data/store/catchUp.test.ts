import type { PathStep } from '@app/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { catchUpGateState } from './catchUp';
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
    const all = new Set(allLessons().flatMap((l) => l.newItems));
    expect(catchUpGateState({ steps, path: { nextIndex: 3, newBefore: [1] }, introduced: all })).toEqual({ kind: 'open' });
  });
});
