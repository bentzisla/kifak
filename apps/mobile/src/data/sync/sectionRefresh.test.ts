import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite', async () => (await import('../testing/fakeExpoSqlite')).fakeExpoSqliteModule());
// `drizzle-orm/expo-sqlite` also re-exports a live-query module that imports the real expo-sqlite; the repo only needs the driver.
vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));

import { loadNextIndex, loadSectionRefreshes } from '../persist';
import { FakeServer } from '../testing/fakeServer';
import { at, createDevice, gradesOf, itemsOf, lessonTarget, pairs, snapshot, steps, summary, type Device } from '../testing/testKit';

afterEach(() => vi.unstubAllGlobals());

/*
 * The section refresh across devices (ADR 0009 §3, amended 2026-10-10): a finished refresh is a plain `review` session
 * event that carries the step id ending its section, so a second device that only pulls knows the section was
 * refreshed, with no protocol change. The server as deployed accepts the event: `FakeServer` validates with the shared
 * schema like the Worker does.
 */

describe.each(pairs)('section refresh and sync: %s', (_name, makePair) => {
  let A: Device;
  let B: Device;
  let server: FakeServer;

  beforeEach(async () => {
    const [a, b] = await makePair();
    A = await createDevice('A', a, 1000);
    B = await createDevice('B', b, 2000);
    server = new FakeServer();
  });

  const lessonId = (index: number) => lessonTarget(index).lessonId;
  const played = (index: number) => summary(gradesOf(lessonId(index), 'good'), { newItemsLearned: itemsOf(lessonId(index)) });

  it('a refresh finished on one device is a finished refresh on the other, and completes no step anywhere', async () => {
    await A.play(lessonTarget(0), played(0), at(5, 8));
    await A.play(lessonTarget(1), played(1), at(5, 9));
    const refreshStep = `lesson:${lessonId(1)}`;
    const event = await A.play({ kind: 'review', sectionRefreshOf: refreshStep }, summary([[itemsOf(lessonId(0))[0]!, 'good']]), at(6, 8));
    expect(event).toMatchObject({ sessionKind: 'review', stepId: refreshStep, completedStep: false });
    expect(await loadSectionRefreshes(A.repo)).toEqual({ [refreshStep]: at(6, 8).toISOString() });

    const push = await A.sync(server);
    expect(push.rejected).toBe(0);
    await B.sync(server);

    expect(await loadSectionRefreshes(B.repo)).toEqual({ [refreshStep]: at(6, 8).toISOString() });
    expect(await loadNextIndex(B.repo, steps)).toBe(2);
    expect(await snapshot(B.repo)).toEqual(await snapshot(A.repo));
  });

  it('the earliest finish wins when both devices refreshed the same section offline', async () => {
    await A.play(lessonTarget(0), played(0), at(5, 8));
    await A.sync(server);
    await B.sync(server);
    await A.play({ kind: 'review', sectionRefreshOf: 'lesson:u01.l1' }, summary([[itemsOf(lessonId(0))[0]!, 'good']]), at(7, 8));
    await B.play({ kind: 'review', sectionRefreshOf: 'lesson:u01.l1' }, summary([[itemsOf(lessonId(0))[0]!, 'good']]), at(6, 8));

    await A.sync(server);
    await B.sync(server);
    await A.sync(server);

    expect(await loadSectionRefreshes(A.repo)).toEqual({ 'lesson:u01.l1': at(6, 8).toISOString() });
    expect(await loadSectionRefreshes(B.repo)).toEqual(await loadSectionRefreshes(A.repo));
  });
});
