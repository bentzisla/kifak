import { recordActivity, toLocalDay, type SessionSummary } from '@app/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite', async () => (await import('../testing/fakeExpoSqlite')).fakeExpoSqliteModule());
// `drizzle-orm/expo-sqlite` also re-exports a live-query module that imports the real expo-sqlite; the repo only needs the driver.
vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));

import { course } from '../content';

/** Unit 1's lessons in path order (its catch-up lesson included, ADR 0023). */
const U1 = course.units.find((u) => u.id === 'u01')!.lessonsData.map((l) => l.id);
import { idN } from '../testing/eventLogContract';
import { loadNextIndex, writeTestOut } from '../persist';
import { FakeServer } from '../testing/fakeServer';
import { at, createDevice, derived, gradesOf, itemsOf, lessonTarget, pairs, snapshot, steps, summary, type Device } from '../testing/testKit';

afterEach(() => vi.unstubAllGlobals());

/*
 * Test-out across devices (ADR 0008 §6): the zero-XP lesson events and the test event are ordinary session events, so a
 * second device that only pulls them ends with the same completed steps and cards as the one that played the test, with no
 * protocol change. Lessons 0..4 of the path are unit 1's five lessons; its checkpoint is step 5.
 */

describe.each(pairs)('test-out and sync: %s', (_name, makePair) => {
  let A: Device;
  let B: Device;
  let server: FakeServer;
  let counter: number;

  beforeEach(async () => {
    const [a, b] = await makePair();
    A = await createDevice('A', a, 1000);
    B = await createDevice('B', b, 2000);
    server = new FakeServer();
    counter = 0;
  });

  const lessonId = (index: number) => lessonTarget(index).lessonId;
  const played = (index: number): SessionSummary => summary(gradesOf(lessonId(index), 'good'), { newItemsLearned: itemsOf(lessonId(index)) });

  /** What the store does for a finished test-out on device `d`. */
  async function testOut(d: Device, kind: 'unittest' | 'checkpoint', result: SessionSummary, now: Date) {
    const day = toLocalDay(now, 'UTC');
    d.streak = recordActivity(d.streak, day);
    return writeTestOut(d.repo, { kind, unitId: 'u01', result, now, day, newEventId: () => idN(1500 + ++counter), streak: d.streak, bundle: course, steps, includeSection0: true });
  }

  const testResult = (accuracy: number, extra: Partial<SessionSummary> = {}): SessionSummary =>
    summary([[itemsOf(lessonId(0))[0]!, 'good']], { accuracy, newItemsLearned: [], ...extra });

  it('a second device that only pulls ends with the same completed steps, cards, XP and path as the one that passed the unit test', async () => {
    await A.play(lessonTarget(0), played(0), at(5, 8));
    await A.play(lessonTarget(1), played(1), at(5, 9));
    const written = await testOut(A, 'unittest', testResult(0.9), at(6, 9));
    expect(written.completedLessons).toBe(U1.length - 2);

    expect((await A.sync(server, at(6, 10))).status).toBe('ok');
    expect((await B.sync(server, at(6, 11))).status).toBe('ok');

    const a = await snapshot(A.repo);
    const b = await snapshot(B.repo);
    expect(b.completedSteps.map(([id]) => id)).toEqual(U1.map((id) => `lesson:${id}`));
    expect(b.completedSteps).toEqual(a.completedSteps);
    expect(b.cards).toEqual(a.cards);
    expect(b.totalXp).toBe(a.totalXp);
    expect(b.xpByDay).toEqual(a.xpByDay);
    expect(b.streak).toEqual(a.streak);
    expect(b.lessons).toEqual(a.lessons);
    expect(b.eventIds).toEqual(a.eventIds);
    // The log says what the learner sees, on both.
    const log = derived(await B.repo.listEvents());
    expect(b.cards).toEqual(log.cards);
    expect(b.completedSteps).toEqual(log.completedSteps);
    expect(await loadNextIndex(B.repo, steps)).toBe(await loadNextIndex(A.repo, steps));
    expect(await loadNextIndex(B.repo, steps)).toBe(steps.findIndex((s) => s.kind === 'checkpoint' && s.unitId === 'u01')); // the checkpoint of unit 1
    for (const id of itemsOf(lessonId(4))) expect(b.cards[id]).toBeDefined(); // a lesson nobody played has its cards
  });

  it('a checkpoint test-out converges the same way, the checkpoint included', async () => {
    await A.play(lessonTarget(0), played(0), at(5, 8));
    await A.play(lessonTarget(1), played(1), at(5, 9));
    await testOut(A, 'checkpoint', testResult(1, { checkpoint: { score: 1, passed: true, assessed: true, missedItems: [] } }), at(6, 9));

    await A.sync(server, at(6, 10));
    await B.sync(server, at(6, 11));

    const b = await snapshot(B.repo);
    expect(b.completedSteps.map(([id]) => id)).toContain('checkpoint:u01');
    expect(b).toEqual(await snapshot(A.repo));
    expect(await loadNextIndex(B.repo, steps)).toBe(steps.findIndex((s) => s.kind === 'checkpoint' && s.unitId === 'u01') + 1);
  });

  it('a failed try travels too, and changes no step on the other device', async () => {
    await A.play(lessonTarget(0), played(0), at(5, 8));
    await A.play(lessonTarget(1), played(1), at(5, 9));
    await testOut(A, 'unittest', testResult(0.5), at(6, 9));

    await A.sync(server, at(6, 10));
    await B.sync(server, at(6, 11));

    const b = await snapshot(B.repo);
    expect(b.completedSteps.map(([id]) => id)).toEqual(['lesson:u01.l1', 'lesson:u01.l2']);
    expect(b).toEqual(await snapshot(A.repo));
    expect(b.totalXp).toBe(15 + 15 + 5);
  });

  it('two devices that both played lessons of the unit offline still converge once the test-out arrives', async () => {
    // A plays two lessons and passes the unit test; B, offline meanwhile, played the first three lessons itself, later.
    await A.play(lessonTarget(0), played(0), at(5, 8));
    await A.play(lessonTarget(1), played(1), at(5, 9));
    await testOut(A, 'unittest', testResult(0.9), at(6, 9));
    await B.play(lessonTarget(0), played(0), at(6, 10));
    await B.play(lessonTarget(1), played(1), at(6, 11));
    await B.play(lessonTarget(2), played(2), at(6, 12));

    for (const d of [A, B, A, B]) expect((await d.sync(server, at(7, 12))).status).toBe('ok');

    const a = await snapshot(A.repo);
    const b = await snapshot(B.repo);
    expect(b).toEqual(a);
    const log = derived(await A.repo.listEvents());
    expect(a.cards).toEqual(log.cards);
    expect(a.completedSteps).toEqual(log.completedSteps);
    expect(a.completedSteps.map(([id]) => id)).toEqual(U1.map((id) => `lesson:${id}`));
    expect(a.totalXp).toBe(log.totalXp);
    expect(a.streak).toEqual(log.streak);
  });
});
