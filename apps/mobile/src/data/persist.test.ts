import {
  deriveCards,
  deriveCompletedSteps,
  deriveLessonBest,
  derivePath,
  deriveSummary,
  lessonXp,
  newCard,
  recordActivity,
  review,
  reviewXp,
  toLocalDay,
  type CardJson,
  type Grade,
  type PathStep,
  type SessionSummary,
  type StreakState,
} from '@app/core';
import { SyncEvent } from '@app/sync-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-sqlite', async () => (await import('./testing/fakeExpoSqlite')).fakeExpoSqliteModule());
// `drizzle-orm/expo-sqlite` also re-exports a live-query module that imports the real expo-sqlite; the repo only needs the driver.
vi.mock('drizzle-orm/expo-sqlite', () => import('drizzle-orm/expo-sqlite/driver'));

import { idN } from './eventLogContract';
import { ensureBaseline, gradeItems, loadNextIndex, sessionXp, writeSession, type SessionTarget } from './persist';
import { createRepo as createNativeRepo } from './repo.native';
import { createRepo as createWebRepo } from './repo.web';
import type { ProgressRepo } from './types';

const steps: PathStep[] = [
  { kind: 'lesson', lessonId: 'u01.l1' },
  { kind: 'lesson', lessonId: 'u01.l2' },
  { kind: 'checkpoint', unitId: 'u01' },
  { kind: 'lesson', lessonId: 'u02.l1' },
];

let databases = 0;
afterEach(() => vi.unstubAllGlobals());

const at = (day: number, hour: number) => new Date(Date.UTC(2026, 9, day, hour));
const dayOf = (now: Date) => toLocalDay(now, 'UTC');

function summary(over: Partial<SessionSummary> & { grades?: [string, Grade][] } = {}): SessionSummary {
  const { grades = [['w.a', 'good']], ...rest } = over;
  return {
    accuracy: 1,
    xp: 15,
    newItemsLearned: [],
    itemGrades: grades.map(([itemId, grade]) => ({ itemId, grade })),
    graded: 4,
    firstTryCorrect: 4,
    ...rest,
  };
}

/** The same flows over the web repo (localStorage / memory) and the real native repo (Drizzle + migrations on node:sqlite). */
describe.each<[string, () => Promise<ProgressRepo>]>([
  [
    'web repo',
    async () => {
      vi.stubGlobal('localStorage', undefined); // the in-memory fallback
      const r = createWebRepo();
      await r.resetAll();
      return r;
    },
  ],
  ['native repo', async () => createNativeRepo(`persist-${++databases}.db`)],
])('%s', (_name, make) => {
  let repo: ProgressRepo;
  let streak: StreakState;
  let counter: number;

  beforeEach(async () => {
    repo = await make();
    streak = { current: 0, longest: 0, lastDay: null };
    counter = 0;
  });

  /** What the store does for one finished session: advance the streak, then `writeSession`. */
  async function play(target: SessionTarget, result: SessionSummary, now: Date, on: ProgressRepo = repo, path: readonly PathStep[] = steps) {
    const day = dayOf(now);
    streak = recordActivity(streak, day);
    return writeSession(on, { target, result, now, day, eventId: idN(++counter), streak, steps: path, includeSection0: true });
  }

  const lesson = (lessonId: string): SessionTarget => ({ kind: 'lesson', lessonId });

  /** A repo whose `method` throws, to see what an interrupted session leaves behind. */
  function failing(method: keyof ProgressRepo): ProgressRepo {
    return { ...repo, [method]: async () => { throw new Error(`${method} failed`); } } as ProgressRepo;
  }

  const noProgress = async () => ({
    xp: await repo.totalXp(),
    streak: await repo.getStreak(),
    lessons: await repo.getLessonProgress(),
    cards: await repo.getCards(),
    path: await repo.getPath(),
    events: await repo.listEvents(),
    steps: [...(await repo.getCompletedSteps())],
  });

  describe('writeSession: a lesson', () => {
    it('completes the next step: event, completed step, xp, streak, lesson progress, cards and the legacy path row, together', async () => {
      const now = at(5, 8);
      const result = summary({ xp: 15, newItemsLearned: ['w.a'], grades: [['w.a', 'good'], ['w.b', 'again']], accuracy: 0.75 });

      const { event, nextIndex } = await play(lesson('u01.l1'), result, now);

      expect(nextIndex).toBe(1);
      expect(event).toEqual({
        id: idN(1),
        type: 'session',
        createdAt: now.toISOString(),
        sessionKind: 'lesson',
        stepId: 'lesson:u01.l1',
        completedStep: true,
        localDay: '2026-10-05',
        xp: 15,
        accuracy: 0.75,
        reviews: [
          { itemId: 'w.a', grade: 'good', at: now.toISOString() },
          { itemId: 'w.b', grade: 'again', at: now.toISOString() },
        ],
        newItems: ['w.a'],
      });
      expect(await repo.listEvents()).toEqual([event]);
      expect([...(await repo.getCompletedSteps())]).toEqual([['lesson:u01.l1', { completedAt: now.toISOString(), bestAccuracy: 0.75 }]]);
      expect(await repo.xpOnDay('2026-10-05')).toBe(15);
      expect(await repo.getStreak()).toEqual({ current: 1, longest: 1, lastDay: '2026-10-05' });
      expect(await repo.getLessonProgress()).toEqual([{ lessonId: 'u01.l1', bestAccuracy: 0.75, completedAt: now.toISOString() }]);
      expect(Object.keys(await repo.getCards()).sort()).toEqual(['w.a', 'w.b']);
      expect(await repo.getPath()).toEqual({ nextIndex: 1, includeSection0: true });
      expect(SyncEvent.safeParse(event).success).toBe(true);
    });

    it('creates the cards exactly as replaying the event would', async () => {
      const now = at(5, 8);
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'hard']] }), now);

      expect(await repo.getCards()).toEqual({ 'w.a': review(newCard(now), 'hard', now) });
    });

    it('walks the whole path in order', async () => {
      expect((await play(lesson('u01.l1'), summary(), at(5, 8))).nextIndex).toBe(1);
      expect((await play(lesson('u01.l2'), summary(), at(5, 9))).nextIndex).toBe(2);
      expect((await play({ kind: 'checkpoint', unitId: 'u01' }, summary(), at(5, 10))).nextIndex).toBe(3);
      expect((await play(lesson('u02.l1'), summary(), at(5, 11))).nextIndex).toBe(4);
      expect(await loadNextIndex(repo, steps)).toBe(4);
    });

    it('a replay never moves the frontier, keeps the first completion time and raises the best accuracy', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 0.5 }), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));

      const { event, nextIndex } = await play(lesson('u01.l1'), summary({ accuracy: 0.9 }), at(6, 8));

      expect(nextIndex).toBe(2);
      expect(event.completedStep).toBe(true); // "is (or already was) completed"
      expect((await repo.getCompletedSteps()).get('lesson:u01.l1')).toEqual({ completedAt: at(5, 8).toISOString(), bestAccuracy: 0.9 });
      expect(await repo.getPath()).toEqual({ nextIndex: 2, includeSection0: true });
      expect((await repo.getLessonProgress()).find((p) => p.lessonId === 'u01.l1')).toMatchObject({ bestAccuracy: 0.9, completedAt: at(5, 8).toISOString() });
      expect(await repo.countEvents()).toBe(3);
    });

    it('a worse replay keeps the best accuracy', async () => {
      await play(lesson('u01.l1'), summary({ accuracy: 0.9 }), at(5, 8));
      await play(lesson('u01.l1'), summary({ accuracy: 0.4 }), at(6, 8));
      expect((await repo.getCompletedSteps()).get('lesson:u01.l1')?.bestAccuracy).toBe(0.9);
    });

    it('a lesson beyond the next step is locked: it logs the session but completes nothing and moves nothing', async () => {
      const { event, nextIndex } = await play(lesson('u02.l1'), summary(), at(5, 8));

      expect(nextIndex).toBe(0);
      expect(event.completedStep).toBe(false);
      expect(event.stepId).toBe('lesson:u02.l1');
      expect((await repo.getCompletedSteps()).size).toBe(0);
      expect(await repo.getPath()).toEqual({ nextIndex: 0, includeSection0: true });
      expect(await repo.xpOnDay('2026-10-05')).toBe(15); // the session itself still counts, as before
    });

    it('a lesson that is not on the path completes nothing', async () => {
      const { event, nextIndex } = await play(lesson('u99.l1'), summary(), at(5, 8));

      expect(nextIndex).toBe(0);
      expect(event).toMatchObject({ stepId: 'lesson:u99.l1', completedStep: false });
      expect((await repo.getCompletedSteps()).size).toBe(0);
    });

    it('a lesson inserted behind the frontier by a content update is completed when it is played, and does not move the learner', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const updated: PathStep[] = [steps[0]!, { kind: 'lesson', lessonId: 'u01.l1b' }, ...steps.slice(1)];
      expect(await loadNextIndex(repo, updated)).toBe(3); // still after u01.l2: the new lesson is behind the learner, not in front of them

      const { event, nextIndex } = await play(lesson('u01.l1b'), summary(), at(6, 8), repo, updated);

      expect(event.completedStep).toBe(true);
      expect(nextIndex).toBe(3);
      expect((await repo.getCompletedSteps()).has('lesson:u01.l1b')).toBe(true);
    });
  });

  describe('writeSession: a checkpoint', () => {
    it('logs accuracy XP without the speaking bonus, completes its step and writes no lesson progress', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const result = summary({ xp: 99, accuracy: 0.9, grades: [['w.a', 'good']] });

      const { event, nextIndex } = await play({ kind: 'checkpoint', unitId: 'u01' }, result, at(5, 10));

      expect(nextIndex).toBe(3);
      expect(event).toMatchObject({ sessionKind: 'checkpoint', stepId: 'checkpoint:u01', completedStep: true, xp: lessonXp({ accuracy: 0.9, speakCount: 0 }), accuracy: 0.9 });
      expect(await repo.xpOnDay('2026-10-05')).toBe(15 + 15 + lessonXp({ accuracy: 0.9, speakCount: 0 }));
      expect((await repo.getLessonProgress()).map((p) => p.lessonId).sort()).toEqual(['u01.l1', 'u01.l2']);
      expect(await repo.getPath()).toEqual({ nextIndex: 3, includeSection0: true });
    });
  });

  describe('writeSession: a review', () => {
    it('grades only items that already have a card, logs only those, earns the flat review XP and never touches the path', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.has_card', 'good']] }), at(5, 8));
      const pathBefore = await repo.getPath();
      const completedBefore = await repo.getCompletedSteps();

      const { event } = await play({ kind: 'review' }, summary({ xp: 99, accuracy: 0.5, grades: [['w.has_card', 'again'], ['w.never_taught', 'good']] }), at(6, 8));

      expect(event).toEqual({
        id: idN(2),
        type: 'session',
        createdAt: at(6, 8).toISOString(),
        sessionKind: 'review',
        completedStep: false,
        localDay: '2026-10-06',
        xp: reviewXp(),
        accuracy: 0.5,
        reviews: [{ itemId: 'w.has_card', grade: 'again', at: at(6, 8).toISOString() }],
      });
      expect(Object.keys(await repo.getCards())).toEqual(['w.has_card']);
      expect(await repo.xpOnDay('2026-10-06')).toBe(reviewXp());
      expect(await repo.getPath()).toEqual(pathBefore);
      expect(await repo.getCompletedSteps()).toEqual(completedBefore);
      expect(SyncEvent.safeParse(event).success).toBe(true);
    });

    it('a review with nothing to grade still logs the session and the XP', async () => {
      const { event } = await play({ kind: 'review' }, summary({ grades: [] }), at(5, 8));
      expect(event.reviews).toEqual([]);
      expect(await repo.totalXp()).toBe(reviewXp());
      expect(await repo.countEvents()).toBe(1);
    });
  });

  describe('writeSession: all or nothing', () => {
    it.each<keyof ProgressRepo>(['recordLessonCompletion', 'appendXp', 'setStreak', 'upsertCards', 'appendEvent', 'upsertCompletedStep', 'setPath'])(
      'leaves the database exactly as it was when %s fails',
      async (method) => {
        await play(lesson('u01.l1'), summary({ grades: [['w.old', 'good']] }), at(5, 8));
        const before = await noProgress();

        await expect(play(lesson('u01.l2'), summary({ grades: [['w.new', 'good']] }), at(5, 9), failing(method))).rejects.toThrow(`${method} failed`);

        expect(await noProgress()).toEqual(before);
      },
    );

    it('does the same for a checkpoint and for a review', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.old', 'good']] }), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      const before = await noProgress();

      await expect(play({ kind: 'checkpoint', unitId: 'u01' }, summary(), at(5, 10), failing('setPath'))).rejects.toThrow('setPath failed');
      await expect(play({ kind: 'review' }, summary({ grades: [['w.old', 'again']] }), at(5, 11), failing('appendEvent'))).rejects.toThrow('appendEvent failed');

      expect(await noProgress()).toEqual(before);
    });

    it('can be retried after a failure, and the retry is recorded once', async () => {
      await expect(play(lesson('u01.l1'), summary(), at(5, 8), failing('appendEvent'))).rejects.toThrow();
      streak = { current: 0, longest: 0, lastDay: null }; // the store recomputes it from its own state

      await play(lesson('u01.l1'), summary(), at(5, 8));

      expect(await repo.countEvents()).toBe(1);
      expect(await repo.totalXp()).toBe(15);
    });
  });

  describe('the caches equal what the event log derives (the sync contract)', () => {
    it('after a baseline and a mixed run of sessions, cards, XP, streak, completed steps, lesson bests and the path all agree', async () => {
      // A learner from before the event log: 1 lesson done, 2 cards, 2 days of XP, a 2-day streak.
      const d0 = new Date('2026-09-20T08:00:00.000Z');
      const d1 = new Date('2026-09-25T08:00:00.000Z');
      await repo.upsertCards([
        { itemId: 'w.a', card: review(newCard(d0), 'good', d0) },
        { itemId: 'w.b', card: review(newCard(d1), 'hard', d1) },
      ]);
      await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-03' });
      await repo.appendXp({ amount: 15, source: 'lesson', localDay: '2026-10-04' });
      await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.9, now: new Date('2026-10-03T10:00:00.000Z') });
      await repo.setStreak({ current: 2, longest: 2, lastDay: '2026-10-04' });
      streak = { current: 2, longest: 2, lastDay: '2026-10-04' };
      await repo.setPath({ nextIndex: 1, includeSection0: true });
      expect((await ensureBaseline(repo, steps, at(5, 7), () => idN(++counter))).written).toBe(true);

      await play(lesson('u01.l2'), summary({ grades: [['w.a', 'good'], ['w.c', 'good']], newItemsLearned: ['w.c'], accuracy: 0.8, xp: 12 }), at(5, 8));
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'hard']], accuracy: 1, xp: 15 }), at(5, 9)); // a replay
      await play({ kind: 'review' }, summary({ grades: [['w.a', 'again'], ['w.b', 'good'], ['w.zz', 'good']] }), at(6, 8));
      await play({ kind: 'checkpoint', unitId: 'u01' }, summary({ grades: [['w.d', 'easy']], accuracy: 0.7 }), at(6, 9));

      const events = await repo.listEvents();
      expect(events.map((e) => e.type)).toEqual(['baseline', 'session', 'session', 'session', 'session']);
      for (const e of events) expect(SyncEvent.safeParse(e).success).toBe(true);

      expect(deriveCards(events)).toEqual(await repo.getCards());
      expect([...deriveCompletedSteps(events)]).toEqual([...(await repo.getCompletedSteps())]);
      expect(derivePath(new Set((await repo.getCompletedSteps()).keys()), steps).nextIndex).toBe((await repo.getPath()).nextIndex);
      expect(derivePath(new Set(deriveCompletedSteps(events).keys()), steps).nextIndex).toBe(3);

      const summaryOfLog = deriveSummary(events, '2026-10-06');
      expect(summaryOfLog.xpByDay).toEqual(await repo.xpByDay('0000-01-01'));
      expect(summaryOfLog.totalXp).toBe(await repo.totalXp());
      expect(summaryOfLog.streak).toEqual(await repo.getStreak());

      expect(deriveLessonBest(events)).toEqual(Object.fromEntries((await repo.getLessonProgress()).map((p) => [p.lessonId, { bestAccuracy: p.bestAccuracy, completedAt: p.completedAt }])));
    });

    it('holds for a fresh install too (no baseline at all)', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good'], ['w.b', 'good']] }), at(5, 8));
      await play(lesson('u01.l2'), summary({ grades: [['w.a', 'again']] }), at(6, 8));
      await play({ kind: 'review' }, summary({ grades: [['w.b', 'hard']] }), at(7, 8));

      const events = await repo.listEvents();
      expect(events.every((e) => e.type === 'session')).toBe(true);
      expect(deriveCards(events)).toEqual(await repo.getCards());
      expect(deriveSummary(events, '2026-10-07').streak).toEqual(await repo.getStreak());
      expect(deriveSummary(events, '2026-10-07').totalXp).toBe(await repo.totalXp());
    });
  });

  describe('gradeItems', () => {
    it('returns exactly the grades it applied', async () => {
      await repo.upsertCards([{ itemId: 'w.has', card: newCard(at(1, 8)) }]);

      const created = await gradeItems(repo, summary({ grades: [['w.has', 'good'], ['w.new', 'again']] }), at(5, 8));
      expect(created).toEqual([{ itemId: 'w.has', grade: 'good' }, { itemId: 'w.new', grade: 'again' }]);

      const onlyExisting = await gradeItems(repo, summary({ grades: [['w.has', 'hard'], ['w.never', 'good']] }), at(6, 8), { existingOnly: true });
      expect(onlyExisting).toEqual([{ itemId: 'w.has', grade: 'hard' }]);
      expect(Object.keys(await repo.getCards()).sort()).toEqual(['w.has', 'w.new']);
    });

    it('does nothing without grades', async () => {
      expect(await gradeItems(repo, summary({ grades: [] }), at(5, 8))).toEqual([]);
      expect(await repo.countCards()).toBe(0);
    });

    it('applies the FSRS review to the stored card', async () => {
      const stored: CardJson = review(newCard(at(1, 8)), 'good', at(1, 8));
      await repo.upsertCards([{ itemId: 'w.has', card: stored }]);
      await gradeItems(repo, summary({ grades: [['w.has', 'again']] }), at(5, 8));
      expect((await repo.getCards(['w.has']))['w.has']).toEqual(review(stored, 'again', at(5, 8)));
    });
  });

  describe('sessionXp', () => {
    it('is the summary XP for a lesson, accuracy XP for a checkpoint and the flat XP for a review', () => {
      expect(sessionXp(lesson('u01.l1'), summary({ xp: 17, accuracy: 0.85 }))).toBe(17);
      expect(sessionXp({ kind: 'checkpoint', unitId: 'u01' }, summary({ xp: 17, accuracy: 1 }))).toBe(lessonXp({ accuracy: 1, speakCount: 0 }));
      expect(sessionXp({ kind: 'review' }, summary({ xp: 17 }))).toBe(reviewXp());
    });
  });

  describe('ensureBaseline', () => {
    const baselineIds = () => idN(100);

    async function seedLegacy(kind: 'cards' | 'xp' | 'lessons' | 'path' | 'all') {
      if (kind === 'cards' || kind === 'all') await repo.upsertCards([{ itemId: 'w.a', card: review(newCard(at(1, 8)), 'good', at(1, 8)) }]);
      if (kind === 'xp' || kind === 'all') await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-03' });
      if (kind === 'lessons' || kind === 'all') await repo.recordLessonCompletion({ lessonId: 'u01.l1', accuracy: 0.8, now: at(3, 10) });
      if (kind === 'path' || kind === 'all') await repo.setPath({ nextIndex: 2, includeSection0: true });
    }

    it('writes nothing on a fresh install', async () => {
      expect(await ensureBaseline(repo, steps, at(5, 7), baselineIds)).toEqual({ written: false, dropped: [] });
      expect(await repo.countEvents()).toBe(0);
      expect((await repo.getCompletedSteps()).size).toBe(0);
    });

    it.each(['cards', 'xp', 'lessons', 'path'] as const)('writes a baseline when %s alone exist', async (kind) => {
      await seedLegacy(kind);

      expect((await ensureBaseline(repo, steps, at(5, 7), baselineIds)).written).toBe(true);

      const events = await repo.listEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({ id: idN(100), type: 'baseline', createdAt: at(5, 7).toISOString() });
      expect(SyncEvent.safeParse(events[0]).success).toBe(true);
    });

    it('builds the baseline from every legacy table and fills completed_steps from path.nextIndex', async () => {
      await seedLegacy('all');
      await repo.setStreak({ current: 4, longest: 6, lastDay: '2026-10-04' });

      await ensureBaseline(repo, steps, at(5, 7), baselineIds);

      const [event] = await repo.listEvents();
      expect(event).toMatchObject({
        completedSteps: ['lesson:u01.l1', 'lesson:u01.l2'],
        xpByDay: { '2026-10-03': 10 },
        lessonBest: { 'u01.l1': { bestAccuracy: 0.8, completedAt: at(3, 10).toISOString() } },
        streak: { current: 4, longest: 6, lastDay: '2026-10-04' },
      });
      expect(Object.keys((event as { cards: object }).cards)).toEqual(['w.a']);
      expect([...(await repo.getCompletedSteps())]).toEqual([
        ['lesson:u01.l1', { completedAt: at(5, 7).toISOString(), bestAccuracy: 0.8 }],
        ['lesson:u01.l2', { completedAt: at(5, 7).toISOString(), bestAccuracy: 0 }],
      ]);
      expect(await loadNextIndex(repo, steps)).toBe(2);
    });

    it('is idempotent: a second start writes nothing, also after more sessions', async () => {
      await seedLegacy('all');
      await ensureBaseline(repo, steps, at(5, 7), baselineIds);
      expect((await ensureBaseline(repo, steps, at(5, 8), () => idN(101))).written).toBe(false);

      await play(lesson('u01.l1'), summary(), at(5, 9));
      expect((await ensureBaseline(repo, steps, at(5, 10), () => idN(102))).written).toBe(false);

      expect((await repo.listEvents({ types: ['baseline'] })).map((e) => e.id)).toEqual([idN(100)]);
    });

    it('never baselines a fresh install that has already played: its own events are the log', async () => {
      await play(lesson('u01.l1'), summary({ grades: [['w.a', 'good']] }), at(5, 8)); // fills the legacy tables AND the log

      expect((await ensureBaseline(repo, steps, at(6, 8), baselineIds)).written).toBe(false);
      expect(await repo.listEvents({ types: ['baseline'] })).toEqual([]);
    });

    it('does not leave a half-written baseline when it fails, and succeeds on the next start', async () => {
      await seedLegacy('all');
      const broken = failing('upsertCompletedStep');

      await expect(ensureBaseline(broken, steps, at(5, 7), baselineIds)).rejects.toThrow('upsertCompletedStep failed');
      expect(await repo.countEvents()).toBe(0);
      expect((await repo.getCompletedSteps()).size).toBe(0);

      expect((await ensureBaseline(repo, steps, at(5, 7), baselineIds)).written).toBe(true);
      expect(await repo.countEvents()).toBe(1);
    });

    it('reports what it had to leave out and still writes a valid baseline', async () => {
      await repo.upsertCards([{ itemId: 'w.broken', card: { due: 'nope' } as unknown as CardJson }]);
      await repo.appendXp({ amount: 10, source: 'lesson', localDay: '2026-10-03' });

      const out = await ensureBaseline(repo, steps, at(5, 7), baselineIds);

      expect(out).toEqual({ written: true, dropped: ['card:w.broken'] });
      expect(SyncEvent.safeParse((await repo.listEvents())[0]).success).toBe(true);
    });

    it('starts over after a reset: the next start finds no legacy data and writes no baseline', async () => {
      await seedLegacy('all');
      await ensureBaseline(repo, steps, at(5, 7), baselineIds);
      await repo.resetAll();

      expect(await repo.countEvents()).toBe(0);
      expect((await ensureBaseline(repo, steps, at(6, 7), () => idN(101))).written).toBe(false);
    });
  });

  describe('loadNextIndex (BUG-09)', () => {
    it('is 0 on a fresh install', async () => {
      expect(await loadNextIndex(repo, steps)).toBe(0);
    });

    it('does not move when a lesson is inserted before the learner, and does not read the legacy row', async () => {
      await play(lesson('u01.l1'), summary(), at(5, 8));
      await play(lesson('u01.l2'), summary(), at(5, 9));
      await repo.setPath({ nextIndex: 0, includeSection0: true }); // a stale or corrupt legacy row is ignored

      const withInsert: PathStep[] = [{ kind: 'lesson', lessonId: 'u00.l1' }, ...steps];

      expect(await loadNextIndex(repo, steps)).toBe(2);
      expect(await loadNextIndex(repo, withInsert)).toBe(3); // the same learner position (checkpoint:u01), one index later
      expect(withInsert[3]).toEqual(steps[2]);
    });

    it('is the end of the path when every step is done, and survives steps that were removed from the course', async () => {
      for (const [i, step] of steps.entries()) {
        await play(step.kind === 'lesson' ? lesson(step.lessonId) : { kind: 'checkpoint', unitId: step.unitId }, summary(), at(5, 8 + i));
      }
      expect(await loadNextIndex(repo, steps)).toBe(steps.length);
      expect(await loadNextIndex(repo, steps.slice(0, 1))).toBe(1); // the learner's furthest step no longer exists: the rest still counts
    });
  });
});
