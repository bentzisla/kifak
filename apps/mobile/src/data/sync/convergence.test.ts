import type { Grade } from '@app/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite', async () => (await import('../testing/fakeExpoSqlite')).fakeExpoSqliteModule());
// `drizzle-orm/expo-sqlite` also re-exports a live-query module that imports the real expo-sqlite; the repo only needs the driver.
vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));

import { FakeServer } from '../testing/fakeServer';
import { SyncTransportError } from './transport';
import { at, createDevice, derived, itemsOf, lessonTarget, pairs, snapshot, summary, type Device } from '../testing/testKit';

afterEach(() => vi.unstubAllGlobals());

/** mulberry32: a tiny seeded PRNG, so a failing seed can be replayed. */
function rng(seed: number) {
  let s = seed >>> 0;
  const next = (): number => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (n: number): number => Math.floor(next() * n);
  return { int, chance: (p: number): boolean => next() < p, pick: <T>(items: readonly T[]): T => items[int(items.length)]! };
}

const GRADES: Grade[] = ['again', 'hard', 'good', 'good', 'easy'];
const LESSONS = 5; // the five lessons of unit 1

describe.each(pairs)('random offline play and syncs: %s', (_name, makePair) => {
  let A: Device;
  let B: Device;
  let server: FakeServer;

  beforeEach(async () => {
    const [a, b] = await makePair();
    A = await createDevice('A', a, 1000);
    B = await createDevice('B', b, 2000);
    server = new FakeServer();
  });

  /**
   * Two devices act in a random order on one clock (each action 30 minutes to a day after the last): finish a lesson (the next
   * one or a replay), a review of cards the device has, a settings change, or a sync with random page and batch sizes
   * that sometimes fails or loses its answer. Then both devices sync until nothing is left.
   */
  it.each(Array.from({ length: 24 }, (_, i) => i + 1))('seed %i: both devices end with the derivation of the whole log', async (seed) => {
    const r = rng(seed);
    let minute = 0;
    const now = () => at(5 + Math.floor(minute / (24 * 60)), 0, 0).getTime() + (minute % (24 * 60)) * 60_000;
    const clock = () => new Date(now());
    const devices = [A, B];

    for (let step = 0; step < 16; step++) {
      minute += 30 + r.int(1500); // up to a day and a bit: the run spans a week
      const d = r.pick(devices);
      const roll = r.int(10);
      if (roll < 4) {
        const index = r.int(LESSONS);
        const grades = itemsOf(lessonTarget(index).lessonId).map((id): [string, Grade] => [id, r.pick(GRADES)]);
        await d.play(lessonTarget(index), summary(grades, { accuracy: r.pick([0.6, 0.8, 0.95, 1]) }), clock());
      } else if (roll < 6) {
        const cards = Object.keys(await d.repo.getCards());
        if (cards.length === 0) continue;
        const picked = [...new Set(Array.from({ length: 1 + r.int(3) }, () => r.pick(cards)))];
        await d.play({ kind: 'review' }, summary(picked.map((id): [string, Grade] => [id, r.pick(GRADES)]), { accuracy: 0.8 }), clock());
      } else if (roll < 7) {
        await d.setPrefs(r.pick([{ name: `n${step}` }, { dailyGoalMinutes: r.pick([5, 10, 20, 45] as const) }, { speechCheck: r.chance(0.5) }, { translit: r.pick([true, false, null]) }]), clock());
      } else {
        server.pageSize = 1 + r.int(6);
        if (r.chance(0.2)) server.failNext(new SyncTransportError('offline'));
        // eslint-disable-next-line no-dupe-else-if -- a second, independent random draw, not the same condition
        else if (r.chance(0.2)) server.loseNextAnswer();
        await d.sync(server, clock(), { maxPushPerRequest: 1 + r.int(4) });
      }
    }

    // Settle: every device pushes what it has and pulls what the other pushed, until a round changes nothing.
    server.pageSize = 500;
    for (const d of [A, B, A, B]) expect((await d.sync(server, clock())).status).toBe('ok');
    for (const d of devices) expect(await d.repo.listEvents({ unsyncedOnly: true })).toEqual([]);

    const events = await A.repo.listEvents();
    expect(events.map((e) => e.id)).toEqual((await B.repo.listEvents()).map((e) => e.id));
    expect(events).toHaveLength(server.stored.length);
    const want = derived(events);
    const [a, b] = [await snapshot(A.repo), await snapshot(B.repo)];
    expect(a).toEqual(b);
    expect(a.cards).toEqual(want.cards);
    expect(a.completedSteps).toEqual(want.completedSteps);
    expect(a.totalXp).toBe(want.totalXp);
    expect(Object.fromEntries(Object.entries(a.xpByDay).filter(([, xp]) => xp > 0))).toEqual(want.xpByDay);
    expect(a.streak).toEqual(want.streak);
    expect(a.lessons).toEqual(Object.entries(want.lessonBest).map(([lessonId, v]) => ({ lessonId, bestAccuracy: v.bestAccuracy, completedAt: v.completedAt })));

    // Nothing is left to do: another round of syncs changes nothing and sends nothing.
    for (const d of devices) {
      const before = await snapshot(d.repo);
      const report = await d.sync(server, clock());
      expect(report).toMatchObject({ status: 'ok', accepted: 0, pulled: 0, rebuilt: null, changed: false });
      expect(await snapshot(d.repo)).toEqual(before);
    }
    // The first seed also opens SQLite: past 5 s in a full parallel run on a slow machine.
  }, 30_000);
});
