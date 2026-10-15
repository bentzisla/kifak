/*
 * Test helper (not a test file): the behaviour every `ProgressRepo` must have for the event log, run against both
 * implementations: SQLite (`db/eventStore.test.ts`, on node:sqlite) and localStorage (`repo.web.test.ts`).
 * That is how "localStorage parity" is checked instead of assumed.
 */
import type { BaselineEvent, SessionEvent, SyncEvent } from '@app/core';
import { SyncEvent as SyncEventSchema } from '@app/sync-protocol';
import { beforeEach, describe, expect, it } from 'vitest';

import type { ProgressRepo } from '../types';

export type EventLogRepo = Pick<
  ProgressRepo,
  | 'transaction'
  | 'appendEvent'
  | 'appendEvents'
  | 'listEvents'
  | 'markSynced'
  | 'markAllUnsynced'
  | 'countEvents'
  | 'getCompletedSteps'
  | 'upsertCompletedStep'
  | 'getSyncState'
  | 'renewDeviceId'
  | 'setSyncState'
>;

export const idN = (n: number): string => `0199c3a0-0000-7000-8000-${String(n).padStart(12, '0')}`;

export function session(n: number, createdAt: string, extra: Partial<SessionEvent> = {}): SessionEvent {
  return {
    id: idN(n),
    type: 'session',
    createdAt,
    sessionKind: 'lesson',
    stepId: 'lesson:u01.l1',
    completedStep: true,
    localDay: '2026-10-05',
    xp: 15,
    accuracy: 1,
    reviews: [{ itemId: 'w.salam', grade: 'good', at: createdAt }],
    newItems: ['w.salam'],
    ...extra,
  };
}

export function baseline(n: number, createdAt: string): BaselineEvent {
  return {
    id: idN(n),
    type: 'baseline',
    createdAt,
    cards: {},
    completedSteps: ['lesson:u01.l1'],
    xpByDay: { '2026-10-01': 10 },
  };
}

/** `make` returns a repo over an EMPTY store each time it is called. */
export function defineEventLogContract(name: string, make: () => Promise<EventLogRepo> | EventLogRepo): void {
  describe(`${name}: events`, () => {
    let repo: EventLogRepo;
    beforeEach(async () => {
      repo = await make();
    });

    it('stores events and returns them exactly as appended, in (createdAt, id) order, and they are valid sync events', async () => {
      const b = baseline(1, '2026-10-05T07:00:00.000Z');
      const s1 = session(2, '2026-10-05T08:00:00.000Z');
      const s2 = session(3, '2026-10-05T08:00:00.000Z', { stepId: 'lesson:u01.l2' }); // same instant: the id breaks the tie
      await repo.appendEvent(s2);
      await repo.appendEvent(b);
      await repo.appendEvent(s1);

      const stored = await repo.listEvents();

      expect(stored).toEqual([b, s1, s2]);
      expect(await repo.countEvents()).toBe(3);
      for (const e of stored) expect(SyncEventSchema.safeParse(e).success).toBe(true);
    });

    it('ignores an event whose id is already stored, even with different content (set union by id)', async () => {
      const first = session(1, '2026-10-05T08:00:00.000Z');
      await repo.appendEvent(first);
      await repo.appendEvent({ ...first, xp: 1 });
      await repo.appendEvent(first);

      expect(await repo.listEvents()).toEqual([first]);
      expect(await repo.countEvents()).toBe(1);
    });

    it('is empty at first', async () => {
      expect(await repo.listEvents()).toEqual([]);
      expect(await repo.countEvents()).toBe(0);
    });

    it('appendEvents stores a batch unsynced, in the same order and shape as appendEvent, and returns how many were new', async () => {
      const b = baseline(1, '2026-10-05T07:00:00.000Z');
      const s1 = session(2, '2026-10-05T08:00:00.000Z');
      const s2 = session(3, '2026-10-05T09:00:00.000Z', { stepId: 'lesson:u01.l2' });

      expect(await repo.appendEvents([s2, b, s1])).toBe(3);

      expect(await repo.listEvents()).toEqual([b, s1, s2]);
      expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(1), idN(2), idN(3)]);
      expect(await repo.countEvents()).toBe(3);
    });

    it('appendEvents ignores ids that are stored already (even with other content) and repeats inside the batch, and counts only the new ones', async () => {
      const first = session(1, '2026-10-05T08:00:00.000Z');
      await repo.appendEvent(first);
      await repo.markSynced([first.id]);
      const second = session(2, '2026-10-05T09:00:00.000Z');

      expect(await repo.appendEvents([{ ...first, xp: 1 }, second, second, session(3, '2026-10-05T10:00:00.000Z')])).toBe(2);
      expect(await repo.appendEvents([first, second])).toBe(0);
      expect(await repo.appendEvents([])).toBe(0);

      expect((await repo.listEvents()).map((e) => e.id)).toEqual([idN(1), idN(2), idN(3)]);
      expect((await repo.listEvents())[0]).toEqual(first); // unchanged
      expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(2), idN(3)]); // the synced mark is kept
    });

    it('appendEvents is undone with its transaction', async () => {
      await expect(
        repo.transaction(async () => {
          await repo.appendEvents([session(1, '2026-10-05T08:00:00.000Z'), session(2, '2026-10-05T09:00:00.000Z')]);
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      expect(await repo.countEvents()).toBe(0);

      await repo.transaction(async () => {
        expect(await repo.appendEvents([session(1, '2026-10-05T08:00:00.000Z')])).toBe(1);
        expect(await repo.countEvents()).toBe(1);
      });
      expect(await repo.countEvents()).toBe(1);
    });

    it('filters by sync state, type and limit, and combines them', async () => {
      const events: SyncEvent[] = [
        baseline(1, '2026-10-05T07:00:00.000Z'),
        session(2, '2026-10-05T08:00:00.000Z'),
        session(3, '2026-10-05T09:00:00.000Z'),
        session(4, '2026-10-05T10:00:00.000Z'),
      ];
      for (const e of events) await repo.appendEvent(e);
      await repo.markSynced([idN(1), idN(3)]);

      expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(2), idN(4)]);
      expect((await repo.listEvents({ types: ['baseline'] })).map((e) => e.id)).toEqual([idN(1)]);
      expect((await repo.listEvents({ types: ['session', 'prefs'] })).map((e) => e.id)).toEqual([idN(2), idN(3), idN(4)]);
      expect(await repo.listEvents({ types: [] })).toEqual([]);
      expect((await repo.listEvents({ limit: 2 })).map((e) => e.id)).toEqual([idN(1), idN(2)]); // the oldest first
      expect((await repo.listEvents({ unsyncedOnly: true, types: ['session'], limit: 1 })).map((e) => e.id)).toEqual([idN(2)]);
      expect(await repo.listEvents({ limit: 0 })).toEqual([]);
    });

    it('markAllUnsynced makes every event unsynced again, forgets the cursor and keeps the device id and the events', async () => {
      await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
      await repo.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
      await repo.markSynced([idN(1)]);
      const { deviceId } = await repo.getSyncState();
      await repo.setSyncState({ cursor: 'c9', lastSyncAt: '2026-10-05T10:00:00.000Z' });

      await repo.markAllUnsynced();

      expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(1), idN(2)]);
      expect(await repo.countEvents()).toBe(2);
      expect(await repo.getSyncState()).toEqual({ deviceId, cursor: null, lastSyncAt: null });
      await repo.markAllUnsynced(); // idempotent
      expect((await repo.listEvents({ unsyncedOnly: true })).length).toBe(2);
    });

    it('markSynced ignores unknown ids, is idempotent and handles more ids than one statement takes', async () => {
      await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
      await repo.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
      const manyUnknown = Array.from({ length: 1_200 }, (_, i) => idN(1_000 + i));

      await repo.markSynced([...manyUnknown, idN(2)]);
      await repo.markSynced([idN(2)]);
      await repo.markSynced([]);

      expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(1)]);
      expect(await repo.countEvents()).toBe(2);
    });
  });

  describe(`${name}: completed steps`, () => {
    let repo: EventLogRepo;
    beforeEach(async () => {
      repo = await make();
    });

    it('is empty at first', async () => {
      expect((await repo.getCompletedSteps()).size).toBe(0);
    });

    it('keeps the earliest completedAt and the highest accuracy', async () => {
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T09:00:00.000Z', 0.6);
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 0.5); // earlier, worse
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-06T08:00:00.000Z', 0.9); // later, better
      await repo.upsertCompletedStep('checkpoint:u01', '2026-10-07T08:00:00.000Z', 0);

      expect([...(await repo.getCompletedSteps())]).toEqual([
        ['checkpoint:u01', { completedAt: '2026-10-07T08:00:00.000Z', bestAccuracy: 0 }],
        ['lesson:u01.l1', { completedAt: '2026-10-05T08:00:00.000Z', bestAccuracy: 0.9 }],
      ]);
    });

    it('compares times as times, whatever their spelling, and stores them in one format', async () => {
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T10:00:00+02:00', 0.5); // = 08:00:00.000Z
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T09:00:00Z', 0.5);

      expect((await repo.getCompletedSteps()).get('lesson:u01.l1')?.completedAt).toBe('2026-10-05T08:00:00.000Z');
    });

    it('clamps accuracy to 0..1 and rejects a timestamp that is not one', async () => {
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 7);
      await repo.upsertCompletedStep('lesson:u01.l2', '2026-10-05T08:00:00.000Z', Number.NaN);

      expect((await repo.getCompletedSteps()).get('lesson:u01.l1')?.bestAccuracy).toBe(1);
      expect((await repo.getCompletedSteps()).get('lesson:u01.l2')?.bestAccuracy).toBe(0);
      await expect(Promise.resolve().then(() => repo.upsertCompletedStep('lesson:u01.l3', 'yesterday', 1))).rejects.toThrow(RangeError);
      expect((await repo.getCompletedSteps()).has('lesson:u01.l3')).toBe(false);
    });
  });

  describe(`${name}: sync state`, () => {
    let repo: EventLogRepo;
    beforeEach(async () => {
      repo = await make();
    });

    it('creates the device id on first use and never changes it', async () => {
      const first = await repo.getSyncState();

      expect(first.deviceId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
      expect(first).toEqual({ deviceId: first.deviceId, cursor: null, lastSyncAt: null });
      expect(await repo.getSyncState()).toEqual(first);
      await repo.setSyncState({ cursor: 'c1' });
      expect((await repo.getSyncState()).deviceId).toBe(first.deviceId);
    });

    it('updates only the fields given, and null clears one', async () => {
      await repo.setSyncState({ cursor: 'c1', lastSyncAt: '2026-10-05T08:00:00.000Z' });
      await repo.setSyncState({ cursor: 'c2' });
      expect(await repo.getSyncState()).toMatchObject({ cursor: 'c2', lastSyncAt: '2026-10-05T08:00:00.000Z' });

      await repo.setSyncState({ lastSyncAt: null });
      expect(await repo.getSyncState()).toMatchObject({ cursor: 'c2', lastSyncAt: null });

      await repo.setSyncState({});
      expect(await repo.getSyncState()).toMatchObject({ cursor: 'c2', lastSyncAt: null });
    });

    it('renewDeviceId gives a new id and forgets the cursor, but keeps the events and which of them are synced', async () => {
      await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
      await repo.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
      await repo.markSynced([idN(1)]);
      await repo.setSyncState({ cursor: 'c9', lastSyncAt: '2026-10-05T10:00:00.000Z' });
      const before = await repo.getSyncState();

      await repo.renewDeviceId();

      const after = await repo.getSyncState();
      expect(after).toEqual({ deviceId: expect.stringMatching(/^[0-9a-f]{8}-[0-9a-f]{4}-7/), cursor: null, lastSyncAt: null });
      expect(after.deviceId).not.toBe(before.deviceId);
      expect(await repo.getSyncState()).toEqual(after);
      expect(await repo.countEvents()).toBe(2);
      expect((await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id)).toEqual([idN(2)]);
    });

    it('creates the device id by itself when setSyncState is the first call', async () => {
      await repo.setSyncState({ cursor: 'c1' });
      const state = await repo.getSyncState();
      expect(state.cursor).toBe('c1');
      expect(state.deviceId.length).toBeGreaterThan(0);
    });
  });

  describe(`${name}: transaction`, () => {
    let repo: EventLogRepo;
    beforeEach(async () => {
      repo = await make();
    });

    it('commits every write and returns the value of fn', async () => {
      const out = await repo.transaction(async () => {
        await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
        await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 1);
        return 'done';
      });

      expect(out).toBe('done');
      expect(await repo.countEvents()).toBe(1);
      expect((await repo.getCompletedSteps()).size).toBe(1);
    });

    it('lets fn read what it wrote before the commit', async () => {
      await repo.transaction(async () => {
        await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
        expect(await repo.countEvents()).toBe(1);
        await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 1);
        expect((await repo.getCompletedSteps()).size).toBe(1);
      });
    });

    it('undoes every write when fn throws, rethrows, and keeps what was there before', async () => {
      await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
      await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T08:00:00.000Z', 0.5);

      await expect(
        repo.transaction(async () => {
          await repo.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
          await repo.upsertCompletedStep('lesson:u01.l1', '2026-10-05T07:00:00.000Z', 1);
          await repo.upsertCompletedStep('lesson:u01.l2', '2026-10-05T09:00:00.000Z', 1);
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');

      expect((await repo.listEvents()).map((e) => e.id)).toEqual([idN(1)]);
      expect([...(await repo.getCompletedSteps())]).toEqual([['lesson:u01.l1', { completedAt: '2026-10-05T08:00:00.000Z', bestAccuracy: 0.5 }]]);
    });

    it('also undoes the writes when fn throws synchronously', async () => {
      await expect(
        repo.transaction(() => {
          void repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
          throw new Error('sync boom');
        }),
      ).rejects.toThrow('sync boom');
      expect(await repo.countEvents()).toBe(0);
    });

    it('never overlaps two transactions, and a failed one does not block the next', async () => {
      const log: string[] = [];
      let release!: () => void;
      const gate = new Promise<void>((resolve) => (release = resolve));

      const first = repo.transaction(async () => {
        log.push('first:start');
        await repo.appendEvent(session(1, '2026-10-05T08:00:00.000Z'));
        await gate;
        log.push('first:end');
        throw new Error('first fails');
      });
      const second = repo.transaction(async () => {
        log.push('second:start');
        await repo.appendEvent(session(2, '2026-10-05T09:00:00.000Z'));
        log.push('second:end');
        return 2;
      });
      await new Promise((resolve) => setTimeout(resolve, 10));
      expect(log).toEqual(['first:start']); // the second one waits
      release();

      await expect(first).rejects.toThrow('first fails');
      expect(await second).toBe(2);
      expect(log).toEqual(['first:start', 'first:end', 'second:start', 'second:end']);
      expect((await repo.listEvents()).map((e) => e.id)).toEqual([idN(2)]);
    });
  });
}

export type DeviceStateRepo = Pick<ProgressRepo, 'transaction' | 'appendEvent' | 'lastSessionFor' | 'getKv' | 'setKv'>;

/**
 * What both repos must do for ADR 0008's device state: the key/value store (`getKv` / `setKv`) and the "last session of a
 * step" lookup behind the replay-XP rule (`lastSessionFor`). `make` returns a repo over an EMPTY store each time.
 */
export function defineDeviceStateContract(name: string, make: () => Promise<DeviceStateRepo> | DeviceStateRepo): void {
  describe(`${name}: key/value store`, () => {
    let repo: DeviceStateRepo;
    beforeEach(async () => {
      repo = await make();
    });

    it('returns null for a key that was never set, and what was set for one that was', async () => {
      expect(await repo.getKv('challenge_state')).toBeNull();
      await repo.setKv('challenge_state', '{"a":1}');
      expect(await repo.getKv('challenge_state')).toBe('{"a":1}');
      expect(await repo.getKv('latency_history')).toBeNull();
    });

    it('overwrites a value, keeps keys apart, and stores any text (Hebrew, quotes, a long JSON array)', async () => {
      const long = JSON.stringify(Array.from({ length: 300 }, (_, i) => ({ kind: 'type_ar', ms: 1000 + i, firstTryCorrect: i % 2 === 0 })));
      await repo.setKv('a', 'one');
      await repo.setKv('b', 'שלום "עולם"\n');
      await repo.setKv('a', long);

      expect(await repo.getKv('a')).toBe(long);
      expect(await repo.getKv('b')).toBe('שלום "עולם"\n');
    });

    it('commits with the transaction, reads its own writes inside it, and is undone when it throws', async () => {
      await repo.setKv('k', 'before');

      await repo.transaction(async () => {
        await repo.setKv('k', 'inside');
        expect(await repo.getKv('k')).toBe('inside');
      });
      expect(await repo.getKv('k')).toBe('inside');

      await expect(
        repo.transaction(async () => {
          await repo.setKv('k', 'lost');
          await repo.setKv('new', 'lost too');
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      expect(await repo.getKv('k')).toBe('inside');
      expect(await repo.getKv('new')).toBeNull();
    });
  });

  describe(`${name}: lastSessionFor`, () => {
    const l1 = 'lesson:u01.l1';
    const at = (hour: number) => `2026-10-05T${String(hour).padStart(2, '0')}:00:00.000Z`;
    let repo: DeviceStateRepo;
    beforeEach(async () => {
      repo = await make();
    });

    it('is undefined when the step was never played, and ignores other steps, reviews and baselines', async () => {
      expect(await repo.lastSessionFor(l1)).toBeUndefined();
      await repo.appendEvent(session(1, at(8), { stepId: 'lesson:u01.l2' }));
      const { stepId: _stepId, ...review } = session(2, at(9), { sessionKind: 'review' });
      await repo.appendEvent(review);
      await repo.appendEvent(baseline(3, at(7)));
      expect(await repo.lastSessionFor(l1)).toBeUndefined();
    });

    it('returns the latest session of the step, with its time and accuracy', async () => {
      await repo.appendEvent(session(1, at(8), { accuracy: 0.5 }));
      await repo.appendEvent(session(3, at(10), { accuracy: 0.8 }));
      await repo.appendEvent(session(2, at(10), { accuracy: 0.9 })); // same instant: the greater id wins, like listEvents' order
      await repo.appendEvent(session(4, at(9), { accuracy: 1 }));

      expect(await repo.lastSessionFor(l1)).toEqual({ createdAt: at(10), accuracy: 0.8 });
    });

    it('since is exclusive and until is inclusive', async () => {
      await repo.appendEvent(session(1, at(8)));

      expect(await repo.lastSessionFor(l1, { since: new Date(at(8)) })).toBeUndefined();
      expect(await repo.lastSessionFor(l1, { since: new Date('2026-10-05T07:59:59.999Z') })).toEqual({ createdAt: at(8), accuracy: 1 });
      expect(await repo.lastSessionFor(l1, { until: new Date(at(8)) })).toEqual({ createdAt: at(8), accuracy: 1 });
      expect(await repo.lastSessionFor(l1, { until: new Date('2026-10-05T07:59:59.999Z') })).toBeUndefined();
    });

    it('minAccuracy picks the latest session that is accurate enough, with float slack at the threshold', async () => {
      await repo.appendEvent(session(1, at(8), { accuracy: 19 / 20 }));
      await repo.appendEvent(session(2, at(9), { accuracy: 0.6 }));

      expect(await repo.lastSessionFor(l1)).toEqual({ createdAt: at(9), accuracy: 0.6 });
      expect(await repo.lastSessionFor(l1, { minAccuracy: 0.95 })).toEqual({ createdAt: at(8), accuracy: 0.95 });
      expect(await repo.lastSessionFor(l1, { minAccuracy: 0.96 })).toBeUndefined();
    });

    it('sees an event written earlier in the same transaction', async () => {
      await repo.transaction(async () => {
        await repo.appendEvent(session(1, at(8)));
        expect(await repo.lastSessionFor(l1)).toEqual({ createdAt: at(8), accuracy: 1 });
      });
    });
  });
}

export type LessonProgressRepo = Pick<ProgressRepo, 'transaction' | 'recordLessonCompletion' | 'upsertLessonProgress' | 'getLessonProgress'>;

/** `upsertLessonProgress`, the merge the sync cache rebuild uses: the earliest time and the best accuracy win, in any order. */
export function defineLessonProgressContract(name: string, make: () => Promise<LessonProgressRepo> | LessonProgressRepo): void {
  describe(`${name}: upsertLessonProgress`, () => {
    let repo: LessonProgressRepo;
    beforeEach(async () => {
      repo = await make();
    });

    it('inserts a lesson that has no progress yet', async () => {
      await repo.upsertLessonProgress({ lessonId: 'u01.l1', bestAccuracy: 0.8, completedAt: '2026-10-05T09:00:00.000Z' });
      expect(await repo.getLessonProgress()).toEqual([{ lessonId: 'u01.l1', bestAccuracy: 0.8, completedAt: '2026-10-05T09:00:00.000Z' }]);
    });

    it('keeps the earliest completedAt and the highest bestAccuracy, whatever the order', async () => {
      const a = { lessonId: 'u01.l1', bestAccuracy: 0.6, completedAt: '2026-10-05T09:00:00.000Z' };
      const b = { lessonId: 'u01.l1', bestAccuracy: 0.9, completedAt: '2026-10-06T09:00:00.000Z' }; // later, better
      const c = { lessonId: 'u01.l1', bestAccuracy: 0.5, completedAt: '2026-10-05T08:00:00.000Z' }; // earlier, worse
      for (const order of [[a, b, c], [c, b, a], [b, a, c], [a, a, a]]) {
        const fresh = await make();
        for (const p of order) await fresh.upsertLessonProgress(p);
        const want = order.includes(b) ? 0.9 : 0.6;
        const wantAt = order.includes(c) ? c.completedAt : a.completedAt;
        expect(await fresh.getLessonProgress()).toEqual([{ lessonId: 'u01.l1', bestAccuracy: want, completedAt: wantAt }]);
      }
    });

    it('lowers a completedAt that recordLessonCompletion set later than another device did, and never raises one', async () => {
      await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.8, now: new Date('2026-10-05T09:00:00.000Z') });

      await repo.upsertLessonProgress({ lessonId: 'u01.l1', bestAccuracy: 0.8, completedAt: '2026-10-05T08:00:00.000Z' });
      await repo.upsertLessonProgress({ lessonId: 'u01.l1', bestAccuracy: 0.1, completedAt: '2026-10-09T08:00:00.000Z' });

      expect(await repo.getLessonProgress()).toEqual([{ lessonId: 'u01.l1', bestAccuracy: 0.8, completedAt: '2026-10-05T08:00:00.000Z' }]);
    });

    it('compares times as times, stores them in one format, clamps the accuracy and rejects a timestamp that is not one', async () => {
      await repo.upsertLessonProgress({ lessonId: 'u01.l1', bestAccuracy: 7, completedAt: '2026-10-05T10:00:00+02:00' }); // 08:00:00.000Z
      await repo.upsertLessonProgress({ lessonId: 'u01.l1', bestAccuracy: 0.2, completedAt: '2026-10-05T09:00:00Z' });
      await repo.upsertLessonProgress({ lessonId: 'u01.l2', bestAccuracy: Number.NaN, completedAt: '2026-10-05T09:00:00Z' });

      expect(await repo.getLessonProgress()).toEqual(
        expect.arrayContaining([
          { lessonId: 'u01.l1', bestAccuracy: 1, completedAt: '2026-10-05T08:00:00.000Z' },
          { lessonId: 'u01.l2', bestAccuracy: 0, completedAt: '2026-10-05T09:00:00.000Z' },
        ]),
      );
      await expect(Promise.resolve().then(() => repo.upsertLessonProgress({ lessonId: 'u01.l3', bestAccuracy: 1, completedAt: 'yesterday' }))).rejects.toThrow(RangeError);
      expect((await repo.getLessonProgress()).map((p) => p.lessonId).sort()).toEqual(['u01.l1', 'u01.l2']);
    });

    it('is undone with its transaction', async () => {
      await repo.upsertLessonProgress({ lessonId: 'u01.l1', bestAccuracy: 0.5, completedAt: '2026-10-05T09:00:00.000Z' });
      await expect(
        repo.transaction(async () => {
          await repo.upsertLessonProgress({ lessonId: 'u01.l1', bestAccuracy: 1, completedAt: '2026-10-05T08:00:00.000Z' });
          await repo.upsertLessonProgress({ lessonId: 'u01.l2', bestAccuracy: 1, completedAt: '2026-10-05T08:00:00.000Z' });
          throw new Error('boom');
        }),
      ).rejects.toThrow('boom');
      expect(await repo.getLessonProgress()).toEqual([{ lessonId: 'u01.l1', bestAccuracy: 0.5, completedAt: '2026-10-05T09:00:00.000Z' }]);
    });
  });
}
