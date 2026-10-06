/*
 * Test helper (not a test file): simulated devices for the sync tests. A device is a real `ProgressRepo` (the in-memory
 * web repo or the SQLite repo on node:sqlite) driven the way the store drives it: `writeSession` for every finished
 * session, `prefsEventFor` for settings. The real course supplies the path and the lexicon.
 */
import {
  ACCOUNT_PREF_KEYS,
  deriveCards,
  deriveCompletedSteps,
  deriveLessonBest,
  deriveSummary,
  importanceOf,
  recordActivity,
  reviewFor,
  toLocalDay,
  type CardJson,
  type Grade,
  type PathStep,
  type SessionSummary,
  type StreakState,
  type SyncEvent,
} from '@app/core';

import { buildPath, getLesson, lexicon } from '../content';
import { idN } from '../eventLogContract';
import { writeSession, type SessionTarget } from '../persist';
import { createRepo as createNativeRepo } from '../repo.native';
import { createRepo as createWebRepo } from '../repo.web';
import type { ProgressRepo, UserPrefs } from '../types';
import { vi } from 'vitest';

import { prefsEventFor } from './prefsEvent';
import { computeClientStats } from './clientStats';
import { syncNow, type SyncReport } from './engine';
import type { FakeServer } from './fakeServer';

export const steps: PathStep[] = buildPath(true);

export const lessonTarget = (index: number): Extract<PathStep, { kind: 'lesson' }> => {
  const step = steps[index];
  if (step?.kind !== 'lesson') throw new Error(`step ${index} is not a lesson`);
  return step;
};

/** The items a lesson of the real course introduces. */
export const itemsOf = (lessonId: string): string[] => [...(getLesson(lessonId)?.newItems ?? [])];

/** A finished session as `finishSession` reports it: one grade per item, everything else irrelevant to the log. */
export function summary(grades: readonly [string, Grade][], over: Partial<SessionSummary> = {}): SessionSummary {
  return {
    accuracy: 1,
    xp: 15,
    newItemsLearned: [],
    itemGrades: grades.map(([itemId, grade]) => ({ itemId, grade })),
    graded: 4,
    firstTryCorrect: 4,
    ...over,
  };
}

/** One grade per item of a lesson (as `finishSession` reports them): `grade` for all, `overrides` for some. */
export const gradesOf = (lessonId: string, grade: Grade, overrides: Record<string, Grade> = {}): [string, Grade][] =>
  itemsOf(lessonId).map((id) => [id, overrides[id] ?? grade]);

/** `hour` o'clock UTC on 2026-10-`day`. */
export const at = (day: number, hour = 8, minute = 0): Date => new Date(Date.UTC(2026, 9, day, hour, minute));

export type Device = {
  name: string;
  repo: ProgressRepo;
  /** The streak the store would hold for this device. */
  streak: StreakState;
  /** One finished session, as `recordLessonResult` / `recordReviewResult` write it. */
  play(target: SessionTarget, result: SessionSummary, now: Date): Promise<SyncEvent>;
  /** A settings change: saves the prefs and appends the prefs event, in one transaction. */
  setPrefs(partial: Partial<UserPrefs>, now: Date): Promise<void>;
  /** One `syncNow` against `server`. */
  sync(server: FakeServer, now?: Date, opts?: { maxPushPerRequest?: number; maxPushBytes?: number; maxRounds?: number }): Promise<SyncReport>;
};

/** `idBase` keeps the ids of two devices apart (event ids are 12 digits after the last dash). */
export async function createDevice(name: string, repo: ProgressRepo, idBase: number): Promise<Device> {
  let counter = 0;
  const nextId = () => idN(idBase + ++counter);
  const device: Device = {
    name,
    repo,
    streak: await repo.getStreak(),
    async play(target, result, now) {
      const day = toLocalDay(now, 'UTC');
      device.streak = recordActivity(device.streak, day);
      const { event } = await writeSession(repo, { target, result, now, day, eventId: nextId(), streak: device.streak, steps, includeSection0: true });
      return event;
    },
    async setPrefs(partial, now) {
      await repo.transaction(async () => {
        await repo.savePrefs({ ...(await repo.loadPrefs()), ...partial });
        const event = prefsEventFor(partial, now, nextId());
        if (event) await repo.appendEvent(event);
      });
    },
    async sync(server, now = at(20, 12), opts = {}) {
      const today = toLocalDay(now, 'UTC');
      const stats = computeClientStats({
        cardsCount: await repo.countCards(),
        events: await repo.listEvents({ types: ['session'] }),
        steps,
        completed: await repo.getCompletedSteps(),
        today,
      });
      return syncNow({ repo, transport: server, now, lexicon, clientStats: stats, ...opts });
    },
  };
  return device;
}

/** Everything a learner can see, in a shape that `toEqual` compares: the caches, the account prefs, the log. */
export async function snapshot(repo: ProgressRepo, { lessonCompletedAt = true } = {}) {
  const prefs = await repo.loadPrefs();
  return {
    cards: await repo.getCards(),
    completedSteps: [...(await repo.getCompletedSteps())],
    xpByDay: await repo.xpByDay('0000-01-01'),
    totalXp: await repo.totalXp(),
    streak: await repo.getStreak(),
    lessons: (await repo.getLessonProgress())
      .map((p) => (lessonCompletedAt ? p : { lessonId: p.lessonId, bestAccuracy: p.bestAccuracy }))
      .sort((a, b) => (a.lessonId < b.lessonId ? -1 : 1)),
    accountPrefs: Object.fromEntries(ACCOUNT_PREF_KEYS.map((k) => [k, prefs[k]])),
    eventIds: (await repo.listEvents()).map((e) => e.id),
  };
}

/** What the derivation of a whole log says every device must show (the oracle the devices are compared with). */
export function derived(events: readonly SyncEvent[]) {
  const summaryOf = deriveSummary(events, '0000-01-01');
  const cards = deriveCards(events, { reviewForItem: (id) => reviewFor(importanceOf(lexicon[id])) });
  return {
    cards: cards as Record<string, CardJson>,
    completedSteps: [...deriveCompletedSteps(events)],
    xpByDay: summaryOf.xpByDay,
    totalXp: summaryOf.totalXp,
    streak: summaryOf.streak,
    lessonBest: deriveLessonBest(events),
  };
}

let databases = 0;
const makeNative = (): ProgressRepo => createNativeRepo(`sync-${++databases}.db`);
/** The web repo keeps its state in module-level storage, so a test can have ONE web device. */
async function makeWeb(): Promise<ProgressRepo> {
  vi.stubGlobal('localStorage', undefined); // the in-memory fallback
  const repo = createWebRepo();
  await repo.resetAll();
  return repo;
}

/**
 * Two devices of one account, on every combination of repos that can exist in one test. The test file must mock
 * `expo-sqlite` and `drizzle-orm/expo-sqlite` (see `engine.test.ts`) and `vi.unstubAllGlobals()` after each test.
 */
export const pairs: [string, () => Promise<[ProgressRepo, ProgressRepo]>][] = [
  ['SQLite + SQLite', async () => [makeNative(), makeNative()]],
  ['web + SQLite', async () => [await makeWeb(), makeNative()]],
];
