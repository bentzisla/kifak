import { importanceOf, newCard, review, reviewFor, type SyncEvent } from '@app/core';
import { SYNC_SCHEMA_VERSION, SyncEvent as SyncEventSchema, type ClientStats } from '@app/sync-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite', async () => (await import('../testing/fakeExpoSqlite')).fakeExpoSqliteModule());
// `drizzle-orm/expo-sqlite` also re-exports a live-query module that imports the real expo-sqlite; the repo only needs the driver.
vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));

import { lexicon } from '../content';
import { idN, session } from '../testing/eventLogContract';
import { ensureBaseline } from '../persist';
import type { ProgressRepo } from '../types';
import { syncNow, type SyncInput } from './engine';
import { FakeServer } from '../testing/fakeServer';
import { hasChanges, rebuildCaches, STALE_KEY } from './rebuild';
import { loadRejectedEvents, MAX_REJECTED_KEPT, recordRejectedEvents, REJECTED_KEY } from './rejected';
import { at, createDevice, derived, gradesOf, itemsOf, lessonTarget, pairs, snapshot, steps, summary, type Device } from '../testing/testKit';
import { SyncTransportError, type SyncTransport } from './transport';
import { loadUnparsedEvents, MAX_UNPARSED_KEPT, UNPARSED_KEY } from './unparsed';

const NO_STATS: ClientStats = { learnedItems: 0, strengthenedWeek: 0, currentStepId: null };
const NOW = at(20, 12);

afterEach(() => vi.unstubAllGlobals());

const input = (repo: ProgressRepo, transport: SyncTransport, over: Partial<SyncInput> = {}): SyncInput => ({
  repo,
  transport,
  now: NOW,
  lexicon,
  clientStats: NO_STATS,
  ...over,
});

/** Valid session events that need no course: n events, one minute apart, ids `idBase + i`. */
function plainEvents(idBase: number, count: number, over: Partial<Extract<SyncEvent, { type: 'session' }>> = {}): SyncEvent[] {
  return Array.from({ length: count }, (_, i) => session(idBase + i, at(10, 8, i).toISOString(), { xp: 10, stepId: undefined, completedStep: false, ...over }));
}

async function appendAll(repo: ProgressRepo, events: readonly SyncEvent[]): Promise<void> {
  for (const e of events) await repo.appendEvent(e);
}

/** Everything a failed sync must leave alone, including the bookkeeping. */
async function fullState(repo: ProgressRepo) {
  return {
    ...(await snapshot(repo)),
    unsynced: (await repo.listEvents({ unsyncedOnly: true })).map((e) => e.id),
    syncState: await repo.getSyncState(),
    stale: await repo.getKv(STALE_KEY),
    rejected: await repo.getKv(REJECTED_KEY),
    prefs: await repo.loadPrefs(),
  };
}

describe.each(pairs)('sync engine: %s', (_name, makePair) => {
  let A: Device;
  let B: Device;
  let server: FakeServer;

  beforeEach(async () => {
    const [a, b] = await makePair();
    A = await createDevice('A', a, 1000);
    B = await createDevice('B', b, 2000);
    server = new FakeServer();
  });

  /** A and B each play lessons and a review while offline; both lessons overlap, and B's first play is the earlier. */
  async function playOffline(): Promise<void> {
    await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good'), { accuracy: 0.8 }), at(5, 9));
    await A.play(lessonTarget(1), summary(gradesOf('u01.l2', 'good')), at(5, 10));
    await A.play(lessonTarget(2), summary(gradesOf('u01.l3', 'hard', { [itemsOf('u01.l3')[0]!]: 'again' })), at(6, 8));
    await A.play({ kind: 'review' }, summary([[itemsOf('u01.l1')[0]!, 'again'], [itemsOf('u01.l1')[1]!, 'easy']], { accuracy: 0.5 }), at(6, 9));
    await A.setPrefs({ name: 'דנה', dailyGoalMinutes: 15, addressGender: 'f' }, at(5, 7));
    await A.repo.savePrefs({ ...(await A.repo.loadPrefs()), audioOn: false }); // a device pref: never synced

    await B.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good', { [itemsOf('u01.l1')[0]!]: 'again' }), { accuracy: 0.6 }), at(5, 8));
    await B.play(lessonTarget(1), summary(gradesOf('u01.l2', 'hard'), { accuracy: 0.7 }), at(7, 8));
    await B.play({ kind: 'review' }, summary([[itemsOf('u01.l1')[0]!, 'easy'], [itemsOf('u01.l2')[0]!, 'good']]), at(7, 9));
    await B.setPrefs({ dailyGoalMinutes: 20, speechCheck: false }, at(6, 7));
    await B.repo.savePrefs({ ...(await B.repo.loadPrefs()), theme: 'dark' });
  }

  describe('two devices that were offline', () => {
    it.each([
      ['A then B', ['A', 'B', 'A', 'B']],
      ['B then A', ['B', 'A', 'B', 'A']],
      ['A, B, B, A', ['A', 'B', 'B', 'A']],
    ] as const)('converge to the derivation of the whole log (%s)', async (_label, order) => {
      await playOffline();
      const aBefore = await snapshot(A.repo);

      for (const who of order) {
        const report = await (who === 'A' ? A : B).sync(server);
        expect(report.status).toBe('ok');
        expect(report.complete).toBe(true);
      }

      const events = await A.repo.listEvents();
      expect(events).toHaveLength(server.stored.length);
      expect(events).toHaveLength(9); // 4 + 3 sessions, 2 prefs events
      const want = derived(events);
      const [a, b] = [await snapshot(A.repo), await snapshot(B.repo)];
      expect(a).toEqual(b);
      for (const s of [a, b]) {
        expect(s.cards).toEqual(want.cards);
        expect(s.completedSteps).toEqual(want.completedSteps);
        expect(s.xpByDay).toEqual(want.xpByDay);
        expect(s.totalXp).toBe(want.totalXp);
        expect(s.streak).toEqual(want.streak);
        expect(s.lessons).toEqual(Object.entries(want.lessonBest).map(([lessonId, v]) => ({ lessonId, bestAccuracy: v.bestAccuracy, completedAt: v.completedAt })));
      }

      // And the numbers are the real ones: both devices' sessions, three days in a row, the latest writer's prefs.
      const sessionXp = events.reduce((sum, e) => sum + (e.type === 'session' ? e.xp : 0), 0);
      expect(a.totalXp).toBe(sessionXp);
      expect(a.streak).toEqual({ current: 3, longest: 3, lastDay: '2026-10-07' });
      expect(a.completedSteps.map(([id]) => id)).toEqual(['lesson:u01.l1', 'lesson:u01.l2', 'lesson:u01.l3']);
      expect(a.accountPrefs).toMatchObject({ name: 'דנה', addressGender: 'f', dailyGoalMinutes: 20, speechCheck: false, translit: null });
      // The sync changed what A had: B's earlier review of the shared items moved A's cards.
      expect(a.cards).not.toEqual(aBefore.cards);
      // Device prefs stay where they are.
      expect((await A.repo.loadPrefs()).audioOn).toBe(false);
      expect((await B.repo.loadPrefs()).audioOn).toBe(true);
      expect((await B.repo.loadPrefs()).theme).toBe('dark');
      expect((await A.repo.loadPrefs()).theme).toBe('system');
    });

    it('a second sync of a converged device is a no-op', async () => {
      await playOffline();
      for (const who of [A, B, A, B]) await who.sync(server);
      const before = await snapshot(A.repo);
      const requests = server.requests.length;

      const report = await A.sync(server);

      expect(report).toMatchObject({ status: 'ok', rounds: 1, accepted: 0, rejected: 0, pulled: 0, skipped: 0, complete: true, rebuilt: null, changed: false });
      expect(server.requests).toHaveLength(requests + 1);
      expect(server.requests.at(-1)!.push).toEqual([]);
      expect(await snapshot(A.repo)).toEqual(before);
      expect(server.stored).toHaveLength(9);
    });

    it('lesson best: accuracy and completedAt both converge (the earliest time and the best accuracy win)', async () => {
      await playOffline();
      for (const who of [A, B, A, B]) await who.sync(server);

      const a = new Map((await A.repo.getLessonProgress()).map((p) => [p.lessonId, p]));
      const b = new Map((await B.repo.getLessonProgress()).map((p) => [p.lessonId, p]));
      expect(a.get('u01.l1')?.bestAccuracy).toBe(0.8);
      expect(b.get('u01.l1')?.bestAccuracy).toBe(0.8);
      // B played u01.l1 first (08:00), A at 09:00: A takes B's earlier time, so both have what the derivation says.
      expect(b.get('u01.l1')?.completedAt).toBe(at(5, 8).toISOString());
      expect(a.get('u01.l1')?.completedAt).toBe(at(5, 8).toISOString());
      expect([...a.entries()].sort()).toEqual([...b.entries()].sort());
    });
  });

  describe('rebuilding the caches', () => {
    it('is a no-op on a device that only has its own events: the replay equals the live review', async () => {
      await playOffline();
      const before = await snapshot(A.repo);

      const changes = await rebuildCaches(A.repo, { lexicon });

      expect(hasChanges(changes)).toBe(false);
      expect(await snapshot(A.repo)).toEqual(before);
    });

    it('only runs when events from another device arrived', async () => {
      await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 9));
      await B.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 8));

      const first = await A.sync(server);
      expect(first).toMatchObject({ pulled: 0, rebuilt: null, changed: false });
      expect(await A.repo.getKv(STALE_KEY)).toBeNull();

      await B.sync(server);
      const second = await A.sync(server);
      expect(second).toMatchObject({ pulled: 1, changed: true });
      expect(second.rebuilt).not.toBeNull();
      expect(second.rebuilt!.cards).toBeGreaterThan(0);
      expect(await A.repo.getKv(STALE_KEY)).toBe('0');
    });

    it('keeps XP, streak and cards equal to the derivation when the cache was ahead of the log', async () => {
      // The cache has XP the log does not (e.g. a baseline day the server would have rejected): the rebuild brings it back.
      await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 9));
      await A.repo.appendXp({ amount: 7, source: 'lesson', localDay: '2026-10-05' });
      await A.repo.appendXp({ amount: 3, source: 'lesson', localDay: '2026-09-01' });

      const changes = await rebuildCaches(A.repo, { lexicon });

      expect(changes.xpDays).toBe(2);
      expect(await A.repo.xpOnDay('2026-10-05')).toBe(15);
      expect(await A.repo.xpOnDay('2026-09-01')).toBe(0);
      expect(await A.repo.totalXp()).toBe(15);
      expect(hasChanges(await rebuildCaches(A.repo, { lexicon }))).toBe(false);
    });
  });

  describe('a pre-sync install (baseline) and a device that started after it', () => {
    it('converge', async () => {
      // A is an install that predates the event log.
      const t0 = at(4, 8);
      const legacyCard = review(newCard(t0), 'good', t0);
      await A.repo.upsertCards([{ itemId: 'w.aah', card: legacyCard }]);
      await A.repo.appendXp({ amount: 40, source: 'lesson', localDay: '2026-10-02' });
      await A.repo.appendXp({ amount: 25, source: 'lesson', localDay: '2026-10-03' });
      await A.repo.setStreak({ current: 2, longest: 4, lastDay: '2026-10-03' });
      await A.repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.9, now: at(2, 8) });
      await A.repo.recordLessonCompletion({ lessonId: 'u01.l2', accuracy: 0.8, now: at(3, 8) });
      await A.repo.setPath({ nextIndex: 2, includeSection0: false });
      expect(await ensureBaseline(A.repo, steps, at(4, 9), () => idN(5000))).toMatchObject({ written: true });
      A.streak = await A.repo.getStreak();
      await A.play(lessonTarget(2), summary(gradesOf('u01.l3', 'good')), at(4, 10));

      // B is a new install that played the same first lessons after the baseline.
      await B.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 8));
      await B.play(lessonTarget(1), summary(gradesOf('u01.l2', 'good')), at(5, 9));

      for (const who of [A, B, A, B]) expect((await who.sync(server)).status).toBe('ok');

      const events = await A.repo.listEvents();
      expect(events.map((e) => e.type).sort()).toEqual(['baseline', 'session', 'session', 'session']);
      const want = derived(events);
      const [a, b] = [await snapshot(A.repo), await snapshot(B.repo)];
      expect(a).toEqual(b);
      expect(a.cards).toEqual(want.cards);
      expect(a.completedSteps).toEqual(want.completedSteps);
      expect(a.xpByDay).toEqual(want.xpByDay);
      expect(a.streak).toEqual(want.streak);

      // The baseline's own history, then the sessions of both devices on top of it.
      expect(a.completedSteps.map(([id]) => id)).toEqual(['lesson:u01.l1', 'lesson:u01.l2', 'lesson:u01.l3']);
      expect(a.xpByDay['2026-10-02']).toBe(40);
      expect(a.xpByDay['2026-10-03']).toBe(25);
      expect(a.totalXp).toBe(65 + events.reduce((sum, e) => sum + (e.type === 'session' ? e.xp : 0), 0));
      expect(a.streak).toEqual({ current: 4, longest: 4, lastDay: '2026-10-05' }); // the legacy run (2 days) + 10-04 + 10-05
      // B's review of 'w.aah' lands on the baseline card, not on a new card.
      expect(a.cards['w.aah']).toEqual(reviewFor(importanceOf(lexicon['w.aah']))(legacyCard, 'good', at(5, 8)));
    });
  });

  describe('account prefs', () => {
    it('are last-writer-wins per field across devices; device prefs are never touched', async () => {
      await A.setPrefs({ name: 'Dana', dailyGoalMinutes: 15 }, at(5, 7));
      await B.setPrefs({ name: 'Ben', speechCheck: false }, at(6, 7));
      await A.setPrefs({ speechCheck: true, translit: true }, at(7, 7));
      await B.setPrefs({ dailyGoalMinutes: 30 }, at(5, 6)); // older than A's goal: loses
      await A.repo.savePrefs({ ...(await A.repo.loadPrefs()), micOn: false });

      for (const who of [A, B, A, B]) await who.sync(server);

      const want = { name: 'Ben', dailyGoalMinutes: 15, speechCheck: true, translit: true, addressGender: 'm', includeSection0: false, challenge: 'adaptive' };
      expect((await snapshot(A.repo)).accountPrefs).toEqual(want);
      expect((await snapshot(B.repo)).accountPrefs).toEqual(want);
      expect((await A.repo.loadPrefs()).micOn).toBe(false);
      expect((await B.repo.loadPrefs()).micOn).toBe(true);
    });

    it('a newer local change is not overwritten by an older remote one, and nothing is reported as changed', async () => {
      await A.setPrefs({ dailyGoalMinutes: 15 }, at(5, 7));
      await B.setPrefs({ dailyGoalMinutes: 45 }, at(6, 7));
      await A.sync(server);

      const report = await B.sync(server);

      expect(report.pulled).toBe(1);
      expect(report.rebuilt?.prefs).toBe(false);
      expect((await B.repo.loadPrefs()).dailyGoalMinutes).toBe(45);
    });

    it('a change from the other device is reported, so the store can refresh', async () => {
      await A.setPrefs({ includeSection0: false, name: 'Dana' }, at(5, 7));
      await A.sync(server);

      const report = await B.sync(server);

      expect(report.rebuilt?.prefs).toBe(true);
      expect(report.changed).toBe(true);
      expect(await B.repo.loadPrefs()).toMatchObject({ includeSection0: false, name: 'Dana', onboarded: false });
    });
  });

  describe('push', () => {
    it('sends the oldest events first, in batches of maxPushPerRequest, until nothing is left', async () => {
      const events = plainEvents(3000, 120);
      await appendAll(A.repo, events);

      const report = await A.sync(server, NOW, { maxPushPerRequest: 50 });

      expect(report).toMatchObject({ status: 'ok', rounds: 3, accepted: 120, complete: true });
      expect(server.requests.map((r) => r.push.length)).toEqual([50, 50, 20]);
      expect(server.requests.flatMap((r) => r.push.map((e) => e.id))).toEqual(events.map((e) => e.id));
      expect(server.stored).toHaveLength(120);
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toEqual([]);
    });

    it('stops after maxRounds and finishes on the next call', async () => {
      await appendAll(A.repo, plainEvents(3000, 120));

      const first = await A.sync(server, NOW, { maxPushPerRequest: 50, maxRounds: 2 });
      expect(first).toMatchObject({ status: 'ok', rounds: 2, accepted: 100, complete: false });
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toHaveLength(20);

      const second = await A.sync(server, NOW, { maxPushPerRequest: 50, maxRounds: 2 });
      expect(second).toMatchObject({ rounds: 1, accepted: 20, complete: true });
    });

    it('keeps a request under maxPushBytes, but always sends at least one event', async () => {
      await appendAll(A.repo, plainEvents(3000, 3));

      const report = await A.sync(server, NOW, { maxPushBytes: 1 });

      expect(report).toMatchObject({ rounds: 3, accepted: 3, complete: true });
      expect(server.requests.map((r) => r.push.length)).toEqual([1, 1, 1]);
    });

    it('sends the protocol request: device id, schema version, cursor and the client stats', async () => {
      await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 9));
      const stats: ClientStats = { learnedItems: 7, strengthenedWeek: 7, currentStepId: 'lesson:u01.l1', completedLessons: 1 };

      const report = await syncNow(input(A.repo, server, { clientStats: stats }));

      const [request] = server.requests;
      expect(request).toMatchObject({ deviceId: (await A.repo.getSyncState()).deviceId, schemaVersion: SYNC_SCHEMA_VERSION, cursor: null, clientStats: stats });
      expect(request!.push.map((e) => SyncEventSchema.safeParse(e).success)).toEqual([true]);
      expect(report.stats).toMatchObject({ learnedItems: 7, currentStepId: 'lesson:u01.l1' });
      expect(await A.repo.getSyncState()).toEqual({ deviceId: request!.deviceId, cursor: '0', lastSyncAt: NOW.toISOString() });
    });
  });

  describe('rejected events', () => {
    it('are marked, kept with their reason, never re-sent, and the rest of the batch goes through', async () => {
      const good = await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 9));
      const bad = session(9999, at(5, 10).toISOString(), { xp: 60 }); // the server allows 50
      await A.repo.appendEvent(bad);

      const first = await A.sync(server);

      expect(first).toMatchObject({ status: 'ok', accepted: 1, rejected: 1, complete: true });
      expect(server.events.map((e) => e.id)).toEqual([good.id]);
      expect(await loadRejectedEvents(A.repo)).toEqual([{ id: bad.id, reason: 'invalid_event: xp', at: NOW.toISOString() }]);
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toEqual([]);
      expect(await A.repo.countEvents()).toBe(2); // it stays in the local log

      const second = await A.sync(server);

      expect(second).toMatchObject({ accepted: 0, rejected: 0, rounds: 1 });
      expect(server.requests.at(-1)!.push).toEqual([]);
      expect(server.requests.flatMap((r) => r.push).filter((e) => e.id === bad.id)).toHaveLength(1);
      await B.sync(server);
      expect((await B.repo.listEvents()).map((e) => e.id)).toEqual([good.id]);
    });

    it('the list keeps the newest ones', async () => {
      const entries = Array.from({ length: MAX_REJECTED_KEPT + 20 }, (_, i) => ({ id: idN(i), reason: 'invalid_event: xp' }));
      await recordRejectedEvents(A.repo, entries, NOW);
      await recordRejectedEvents(A.repo, entries.slice(-5), NOW); // known ids are not added twice

      const kept = await loadRejectedEvents(A.repo);
      expect(kept).toHaveLength(MAX_REJECTED_KEPT);
      expect(kept[0]!.id).toBe(idN(20));
      expect(kept.at(-1)!.id).toBe(idN(MAX_REJECTED_KEPT + 19));
    });
  });

  describe('pull', () => {
    it('follows the cursor while hasMore is true, and rebuilds the caches once at the end', async () => {
      const events = plainEvents(4000, 12, { xp: 10 });
      await appendAll(B.repo, events);
      await B.sync(server);
      server.requests.length = 0;
      server.pageSize = 5;

      const report = await A.sync(server);

      expect(report).toMatchObject({ status: 'ok', rounds: 3, pulled: 12, complete: true });
      expect(server.requests.map((r) => r.cursor)).toEqual([null, '5', '10']);
      expect((await A.repo.getSyncState()).cursor).toBe('12');
      expect((await A.repo.listEvents()).map((e) => e.id)).toEqual(events.map((e) => e.id));
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toEqual([]); // pulled events are never pushed back
      expect(await A.repo.totalXp()).toBe(120);
      expect(report.rebuilt).toMatchObject({ xpDays: 1 });
    });

    it('pulls and pushes in the same round, and its own events come back only as known ids', async () => {
      await appendAll(B.repo, plainEvents(4000, 2));
      await B.sync(server);
      await appendAll(A.repo, plainEvents(3000, 2));

      const first = await A.sync(server);
      expect(first).toMatchObject({ accepted: 2, pulled: 2, rounds: 1, complete: true });
      expect(server.requests.at(-1)!.push).toHaveLength(2);

      // The next sync pulls A's own two events once more (seq after its cursor, not in that request): known ids, no news.
      const echo = await A.sync(server);
      expect(echo).toMatchObject({ pulled: 0, rebuilt: null, changed: false });
    });

    it('skips what the schema does not accept, applies the rest and moves the cursor on', async () => {
      const events = plainEvents(4000, 2);
      await appendAll(B.repo, events);
      await B.sync(server);
      server.injectIntoNextPull({ type: 'session', id: idN(7), xp: 9999 }, { type: 'mystery', id: idN(8) }, 'junk');

      const report = await A.sync(server);

      expect(report).toMatchObject({ status: 'ok', pulled: 2, skipped: 3, complete: true });
      expect((await A.repo.listEvents()).map((e) => e.id)).toEqual(events.map((e) => e.id));
      expect((await A.repo.getSyncState()).cursor).toBe('2');
    });

    describe('what this app cannot read (a newer app wrote it)', () => {
      /** A session of a newer app: a session kind this app's schema does not know yet. */
      const future = (n: number) => ({ ...session(n, at(9, 8).toISOString(), { xp: 10, stepId: undefined, completedStep: false }), sessionKind: 'duel' });
      /** The parser of the "updated app": it knows the new kind (and reads it as a review). */
      const newerParse = (raw: unknown) => {
        const r = raw as { sessionKind?: string };
        const parsed = SyncEventSchema.safeParse(r?.sessionKind === 'duel' ? { ...r, sessionKind: 'review' } : raw);
        return parsed.success ? parsed.data : null;
      };

      it('is kept raw (junk is not), and the first run of a newer app reads it into the log', async () => {
        server.injectIntoNextPull(future(7), 'junk', { no: 'id' });

        const first = await syncNow(input(A.repo, server, { appVersion: '1.9.81' }));

        expect(first).toMatchObject({ status: 'ok', skipped: 3, recovered: 0 });
        expect(await A.repo.countEvents()).toBe(0);
        expect((await loadUnparsedEvents(A.repo)).events.map((e) => e.id)).toEqual([idN(7)]);

        // The same app again: nothing to gain from reading them again.
        expect(await syncNow(input(A.repo, server, { appVersion: '1.9.81', parseEvent: newerParse }))).toMatchObject({ recovered: 0 });
        expect(await A.repo.countEvents()).toBe(0);

        const updated = await syncNow(input(A.repo, server, { appVersion: '1.9.82', parseEvent: newerParse }));

        expect(updated).toMatchObject({ status: 'ok', recovered: 1, changed: true });
        expect((await A.repo.listEvents()).map((e) => e.id)).toEqual([idN(7)]);
        expect(await A.repo.listEvents({ unsyncedOnly: true })).toEqual([]); // it came from the server: never pushed back
        expect((await loadUnparsedEvents(A.repo)).events).toEqual([]);
        expect(updated.rebuilt).not.toBeNull(); // the caches follow the new event
      });

      it('stays kept while even the newer app cannot read it', async () => {
        server.injectIntoNextPull({ ...future(7), sessionKind: 'other' });
        await syncNow(input(A.repo, server, { appVersion: '1.9.81' }));

        await syncNow(input(A.repo, server, { appVersion: '1.9.82', parseEvent: newerParse }));

        expect(await loadUnparsedEvents(A.repo)).toMatchObject({ appVersion: '1.9.82', events: [{ id: idN(7) }] });
      });

      it('beyond the list size, a newer app pulls the whole history again', async () => {
        await appendAll(B.repo, plainEvents(4000, 1));
        await B.sync(server);
        server.injectIntoNextPull(...Array.from({ length: MAX_UNPARSED_KEPT + 3 }, (_, i) => future(100 + i)));
        await syncNow(input(A.repo, server, { appVersion: '1.9.81' }));
        const kept = await loadUnparsedEvents(A.repo);
        expect(kept.events).toHaveLength(MAX_UNPARSED_KEPT);
        expect(kept.overflow).toBe(true);
        expect((await A.repo.getSyncState()).cursor).not.toBeNull();
        const before = server.requests.length;

        await syncNow(input(A.repo, server, { appVersion: '1.9.82', parseEvent: newerParse }));

        expect(server.requests[before]!.cursor).toBeNull(); // the first request of the newer app starts from the beginning
        expect(JSON.parse((await A.repo.getKv(UNPARSED_KEY))!)).toMatchObject({ overflow: false, events: [] });
      });
    });

    it('drops an answer when the store was reset while the request was on the wire (DATA-01)', async () => {
      await appendAll(B.repo, plainEvents(4100, 2));
      await B.sync(server);
      await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 9));
      // Another caller resets the store while the request is out: the answer must not land in the new, empty log.
      const resetting: SyncTransport = {
        sync: async (req) => {
          const answer = await server.sync(req);
          await A.repo.resetAll();
          return answer;
        },
      };

      const report = await syncNow(input(A.repo, resetting));

      expect(report.status).toBe('error');
      expect(await A.repo.countEvents()).toBe(0);
      expect((await A.repo.getSyncState()).cursor).toBeNull();
      // The next sync of the reset store pulls everything (B's two events and A's own lesson, from its old id).
      const next = await A.sync(server);
      expect(next).toMatchObject({ status: 'ok', pulled: 3 });
    });

    it('drops an answer when the device id was renewed while the request was on the wire', async () => {
      await appendAll(B.repo, plainEvents(4100, 2));
      await B.sync(server);
      const renewing: SyncTransport = {
        sync: async (req) => {
          const answer = await server.sync(req);
          await A.repo.renewDeviceId();
          return answer;
        },
      };

      expect((await syncNow(input(A.repo, renewing))).status).toBe('error');
      expect(await A.repo.countEvents()).toBe(0);
      expect((await A.repo.getSyncState()).cursor).toBeNull();
    });

    it('a lost answer is harmless: the events are pushed again, the server stores them once, nothing local changes', async () => {
      await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 9));
      server.loseNextAnswer();
      expect((await A.sync(server)).status).toBe('offline');
      expect(server.stored).toHaveLength(1);
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toHaveLength(1);
      const mine = await snapshot(A.repo);

      const report = await A.sync(server);

      expect(report).toMatchObject({ status: 'ok', accepted: 1, pulled: 0, rebuilt: null });
      expect(server.stored).toHaveLength(1);
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toEqual([]);
      expect(await snapshot(A.repo)).toEqual(mine);
    });

    it('a pulled copy of an event that is still unsynced here settles it, so it is not pushed again', async () => {
      // The server already holds the last ten of A's sixty events (say, from a restored backup of A).
      const events = plainEvents(3000, 60);
      await appendAll(A.repo, events);
      await appendAll(B.repo, events.slice(50));
      await B.sync(server);
      server.requests.length = 0;

      const report = await A.sync(server, NOW, { maxPushPerRequest: 50 });

      expect(report).toMatchObject({ status: 'ok', rounds: 1, accepted: 50, pulled: 0, complete: true });
      expect(server.stored).toHaveLength(60);
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toEqual([]);
    });
  });

  describe('failures', () => {
    it.each([
      ['offline', new SyncTransportError('offline')],
      ['unauthorized', new SyncTransportError('unauthorized')],
      ['upgrade_required', new SyncTransportError('upgrade_required')],
      ['error', new SyncTransportError('error')],
      ['error', new TypeError('Network request failed')],
    ] as const)('%s: changes nothing, and the events are sent on the next try', async (status, failure) => {
      await playOffline();
      await B.sync(server);
      const before = await fullState(A.repo);
      server.failNext(failure);

      const report = await A.sync(server);

      expect(report).toMatchObject({ status, rounds: 1, accepted: 0, rejected: 0, pulled: 0, complete: false, rebuilt: null, changed: false });
      expect(await fullState(A.repo)).toEqual(before);

      const retry = await A.sync(server);
      expect(retry.status).toBe('ok');
      expect((await A.repo.listEvents({ unsyncedOnly: true }))).toEqual([]);
    });

    it.each([
      ['an empty body', {}],
      ['null', null],
      ['pull that is not a list', { accepted: [], rejected: [], pull: 'x', cursor: '1', hasMore: false }],
      ['a cursor that is not text', { accepted: [], rejected: [], pull: [], cursor: 1, hasMore: false }],
      ['a malformed rejection', { accepted: [], rejected: [{ id: 3 }], pull: [], cursor: '1', hasMore: false }],
    ])('an unusable answer (%s) is an error and changes nothing', async (_label, body) => {
      await playOffline();
      const before = await fullState(A.repo);
      server.answerNextWith(body);

      const report = await A.sync(server);

      expect(report).toMatchObject({ status: 'error', accepted: 0, pulled: 0, rebuilt: null });
      expect(await fullState(A.repo)).toEqual(before);
    });

    it('a failure in a later round keeps what the earlier rounds applied', async () => {
      await appendAll(A.repo, plainEvents(3000, 120));
      const flaky: SyncTransport = {
        async sync(req) {
          if (server.requests.length === 2) throw new SyncTransportError('offline');
          return server.sync(req);
        },
      };

      const report = await syncNow(input(A.repo, flaky, { maxPushPerRequest: 50 }));

      expect(report).toMatchObject({ status: 'offline', rounds: 3, accepted: 100, complete: false });
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toHaveLength(20);
      // Round 2 got the 50 events of round 1 back (the server only leaves out what the same request pushes).
      expect((await A.repo.getSyncState()).cursor).toBe('50');
    });

    it('stops at the first 429 (no more requests this call), keeps the earlier rounds and says when to come back', async () => {
      const events = plainEvents(3000, 120);
      await appendAll(A.repo, events);
      server.rateLimit(2, 7_000); // the Worker's 10 a minute, here 2

      const report = await A.sync(server, NOW, { maxPushPerRequest: 25 });

      expect(report).toMatchObject({ status: 'rate_limited', rounds: 3, accepted: 50, complete: false, retryAfterMs: 7_000 });
      expect(server.requests).toHaveLength(3); // rounds 4 and 5 were never sent
      expect(server.stored).toHaveLength(50); // the refused request stored nothing
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toHaveLength(70);

      // The minute passes: the next call continues with the oldest unsynced event, and every event arrives once.
      server.newWindow();
      const rest = await A.sync(server, NOW, { maxPushPerRequest: 25 });
      expect(rest).toMatchObject({ status: 'rate_limited', rounds: 3, accepted: 50, complete: false });
      server.newWindow();
      const last = await A.sync(server, NOW, { maxPushPerRequest: 25 });
      expect(last).toMatchObject({ status: 'ok', accepted: 20, complete: true });
      expect(server.stored.map((s) => s.id)).toEqual(events.map((e) => e.id));
      expect(await A.repo.listEvents({ unsyncedOnly: true })).toEqual([]);
    });

    it('a 429 without a Retry-After says null, and one on the very first request changes nothing', async () => {
      await appendAll(A.repo, plainEvents(3000, 3));
      const before = await fullState(A.repo);
      server.rateLimit(0, null);

      const report = await A.sync(server);

      expect(report).toMatchObject({ status: 'rate_limited', rounds: 1, accepted: 0, pulled: 0, complete: false, retryAfterMs: null });
      expect(await fullState(A.repo)).toEqual(before);
    });

    it('a local failure while applying the answer rolls the round back', async () => {
      const events = plainEvents(4000, 3);
      await appendAll(B.repo, events);
      await B.sync(server);
      let calls = 0;
      const flaky: ProgressRepo = {
        ...A.repo,
        async appendEvents(events) {
          if (++calls === 1) throw new Error('disk full');
          return A.repo.appendEvents(events);
        },
      };

      const report = await syncNow(input(flaky, server));

      expect(report).toMatchObject({ status: 'error', message: 'disk full', pulled: 0, complete: false });
      expect(await A.repo.countEvents()).toBe(0);
      expect((await A.repo.getSyncState()).cursor).toBeNull();
      expect(await A.repo.getKv(STALE_KEY)).toBeNull();

      expect(await A.sync(server)).toMatchObject({ status: 'ok', pulled: 3 });
    });

    it('a rebuild that fails keeps the caches marked stale, and the next sync rebuilds them even with nothing to pull', async () => {
      await B.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 8));
      await B.sync(server);
      const flaky: ProgressRepo = {
        ...A.repo,
        async upsertCards() {
          throw new Error('disk full');
        },
      };

      const first = await syncNow(input(flaky, server));

      expect(first).toMatchObject({ status: 'error', pulled: 1, rebuilt: null, changed: true });
      expect(await A.repo.countEvents()).toBe(1); // the events and the cursor were saved ...
      expect((await A.repo.getSyncState()).cursor).toBe('1');
      expect(await A.repo.getKv(STALE_KEY)).toBe('1'); // ... and so was the reminder that the caches are behind
      expect(await A.repo.countCards()).toBe(0);

      const second = await A.sync(server);

      expect(second).toMatchObject({ status: 'ok', pulled: 0 });
      expect(second.rebuilt?.cards).toBeGreaterThan(0);
      expect(await A.repo.getKv(STALE_KEY)).toBe('0');
      expect((await snapshot(A.repo)).cards).toEqual(derived(await A.repo.listEvents()).cards);
    });
  });

  describe('one at a time', () => {
    it('two calls on the same repo never overlap: the second waits, then sees what the first left', async () => {
      await A.play(lessonTarget(0), summary(gradesOf('u01.l1', 'good')), at(5, 9));
      let active = 0;
      let overlapped = false;
      const slow: SyncTransport = {
        async sync(req) {
          if (++active > 1) overlapped = true;
          await new Promise((resolve) => setTimeout(resolve, 5));
          try {
            return await server.sync(req);
          } finally {
            active -= 1;
          }
        },
      };

      const [first, second] = await Promise.all([syncNow(input(A.repo, slow)), syncNow(input(A.repo, slow))]);

      expect(overlapped).toBe(false);
      expect(first).toMatchObject({ status: 'ok', accepted: 1 });
      expect(second).toMatchObject({ status: 'ok', accepted: 0 });
      expect(server.stored).toHaveLength(1);
    });
  });
});
