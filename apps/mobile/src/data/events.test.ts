import type { Grade } from '@app/core';
import { MAX_XP_PER_SESSION, SyncEvent } from '@app/sync-protocol';
import { describe, expect, it } from 'vitest';

import { buildSessionEvent, type SessionEventInput } from './events';
import { newId } from './ids';

const now = new Date('2026-10-05T08:30:00.000Z');

function input(over: Partial<SessionEventInput> = {}): SessionEventInput {
  return {
    id: newId(),
    now,
    sessionKind: 'lesson',
    stepId: 'lesson:u01.l3',
    completedStep: true,
    localDay: '2026-10-05',
    xp: 15,
    accuracy: 1,
    applied: [
      { itemId: 'w.salam', grade: 'good' },
      { itemId: 'c.kif_halak', grade: 'again' },
    ],
    newItems: ['w.salam'],
    ...over,
  };
}

describe('buildSessionEvent', () => {
  it('carries the mistake and contrast of a grade (ADR 0018), and the wire format keeps them', () => {
    const event = buildSessionEvent(
      input({
        applied: [
          { itemId: 'w.bait', grade: 'again', mistake: { type: 'confusion', otherItemId: 'w.bint' } },
          { itemId: 'w.bint', grade: 'good', contrast: 'w.bait' },
          { itemId: 'w.kalb', grade: 'again', mistake: { type: 'gender' } },
        ],
      }),
    );
    const at = '2026-10-05T08:30:00.000Z';
    expect(event.reviews).toEqual([
      { itemId: 'w.bait', grade: 'again', at, mistake: { type: 'confusion', otherItemId: 'w.bint' } },
      { itemId: 'w.bint', grade: 'good', at, contrast: 'w.bait' },
      { itemId: 'w.kalb', grade: 'again', at, mistake: { type: 'gender' } },
    ]);
    expect(SyncEvent.parse(event)).toEqual(event);
  });

  it('builds a lesson event with every field of the wire format', () => {
    const i = input();
    expect(buildSessionEvent(i)).toEqual({
      id: i.id,
      type: 'session',
      createdAt: '2026-10-05T08:30:00.000Z',
      sessionKind: 'lesson',
      stepId: 'lesson:u01.l3',
      completedStep: true,
      localDay: '2026-10-05',
      xp: 15,
      accuracy: 1,
      reviews: [
        { itemId: 'w.salam', grade: 'good', at: '2026-10-05T08:30:00.000Z' },
        { itemId: 'c.kif_halak', grade: 'again', at: '2026-10-05T08:30:00.000Z' },
      ],
      newItems: ['w.salam'],
    });
  });

  it.each<[string, Partial<SessionEventInput>]>([
    ['a lesson', {}],
    ['a checkpoint', { sessionKind: 'checkpoint', stepId: 'checkpoint:u01', newItems: [] }],
    ['a review (no step)', { sessionKind: 'review', stepId: undefined, completedStep: false, xp: 10, newItems: undefined }],
    ['a replay that completes nothing new', { completedStep: false, accuracy: 0.5, xp: 10 }],
    ['a session with no graded items', { applied: [], accuracy: 0, xp: 0 }],
  ])('passes SyncEvent for %s', (_name, over) => {
    const result = SyncEvent.safeParse(buildSessionEvent(input(over)));
    expect(result.success, JSON.stringify(result.error?.issues)).toBe(true);
  });

  it('carries the active time (ADR 0029 §1) as whole seconds within the wire bound, and leaves the key out when unmeasured', () => {
    const timed = buildSessionEvent(input({ activeSeconds: 312.4 }));
    expect(timed.activeSeconds).toBe(312);
    expect(SyncEvent.safeParse(timed).success).toBe(true);
    const long = buildSessionEvent(input({ activeSeconds: 999_999 }));
    expect(long.activeSeconds).toBe(4 * 60 * 60);
    expect(SyncEvent.safeParse(long).success).toBe(true);
    expect(Object.keys(buildSessionEvent(input()))).not.toContain('activeSeconds');
    expect(Object.keys(buildSessionEvent(input({ activeSeconds: Number.NaN })))).not.toContain('activeSeconds');
    expect(Object.keys(buildSessionEvent(input({ activeSeconds: -3 })))).not.toContain('activeSeconds');
  });

  it('leaves out stepId for a review and newItems when there are none (the keys are absent, not undefined)', () => {
    const review = buildSessionEvent(input({ sessionKind: 'review', stepId: undefined, newItems: [] }));
    expect(Object.keys(review)).not.toContain('stepId');
    expect(Object.keys(review)).not.toContain('newItems');
    expect(Object.keys(buildSessionEvent(input({ newItems: undefined })))).not.toContain('newItems');
  });

  it('gives every review the time the session finished, and copies the grades it was given', () => {
    const applied: { itemId: string; grade: Grade }[] = [{ itemId: 'w.a', grade: 'easy' }];
    const e = buildSessionEvent(input({ applied }));

    expect(e.reviews).toEqual([{ itemId: 'w.a', grade: 'easy', at: now.toISOString() }]);
    applied[0]!.grade = 'again';
    expect(e.reviews[0]!.grade).toBe('easy');
  });

  it('carries only what was applied: a review that skipped items without a card has no entry for them', () => {
    const e = buildSessionEvent(input({ sessionKind: 'review', stepId: undefined, completedStep: false, applied: [{ itemId: 'w.has_card', grade: 'good' }] }));
    expect(e.reviews.map((r) => r.itemId)).toEqual(['w.has_card']);
  });

  describe('keeps the numbers inside what the server accepts, because a rejected event never syncs', () => {
    it('caps xp at the per-session limit, floors it at 0, rounds it, and turns NaN into 0', () => {
      expect(buildSessionEvent(input({ xp: MAX_XP_PER_SESSION + 25 })).xp).toBe(MAX_XP_PER_SESSION);
      expect(buildSessionEvent(input({ xp: -5 })).xp).toBe(0);
      expect(buildSessionEvent(input({ xp: 12.6 })).xp).toBe(13);
      expect(buildSessionEvent(input({ xp: Number.NaN })).xp).toBe(0);
      expect(buildSessionEvent(input({ xp: MAX_XP_PER_SESSION })).xp).toBe(MAX_XP_PER_SESSION);
    });

    it('clamps accuracy to 0..1', () => {
      expect(buildSessionEvent(input({ accuracy: 1.2 })).accuracy).toBe(1);
      expect(buildSessionEvent(input({ accuracy: -0.1 })).accuracy).toBe(0);
      expect(buildSessionEvent(input({ accuracy: Number.NaN })).accuracy).toBe(0);
      expect(buildSessionEvent(input({ accuracy: 0.8 })).accuracy).toBe(0.8);
    });

    it('stays valid at the extremes', () => {
      for (const e of [buildSessionEvent(input({ xp: 1e9, accuracy: 9 })), buildSessionEvent(input({ xp: -1e9, accuracy: -9 }))]) {
        expect(SyncEvent.safeParse(e).success).toBe(true);
      }
    });
  });

  it('uses the given id and the given time, and nothing else from the environment', () => {
    const a = buildSessionEvent(input({ id: '0199c3a0-0000-7000-8000-000000000001' }));
    const b = buildSessionEvent(input({ id: '0199c3a0-0000-7000-8000-000000000001' }));
    expect(a).toEqual(b);
    expect(buildSessionEvent(input({ now: new Date('2026-10-06T01:02:03.004Z') })).createdAt).toBe('2026-10-06T01:02:03.004Z');
  });
});
