import { newCard, review, stepIdOf, unitOfStep, unitsToKeep, type SessionSummary } from '@app/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * The store's content wiring against a fake packs module: boot order, following content changes, the refresh the
 * keep-local policy asks for, the network rule, the unit status and removal. The real course, the real (in-memory) repo
 * and the real policy run; only the downloader, the disk inventory and the connection are fakes.
 */

const fake = vi.hoisted(() => {
  type Summary = { status: 'updated' | 'up-to-date' | 'skipped' | 'failed'; error?: string; message?: string; serverUnits?: string[] };
  return {
    enabled: true,
    connection: 'unmetered' as 'unmetered' | 'metered' | 'offline',
    inventory: {} as Record<string, number>,
    calls: [] as string[],
    connectionReads: 0,
    refreshCalls: [] as Array<{ unitIds?: string[] } | undefined>,
    removed: [] as string[],
    bootImpl: async (): Promise<unknown> => ({ applied: false, ignored: [], problems: [] }),
    refreshImpl: async (_opts?: { unitIds?: string[] }): Promise<Summary> => ({ status: 'up-to-date' }),
    removeImpl: async (_unitId: string): Promise<boolean> => true,
  };
});

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));
vi.mock('../packs/boot', () => ({
  bootContent: async () => {
    fake.calls.push('boot');
    return fake.bootImpl();
  },
  refreshContentInBackground: async (opts?: { unitIds?: string[] }) => {
    fake.refreshCalls.push(opts);
    return fake.refreshImpl(opts);
  },
  removeContentUnit: async (unitId: string) => {
    fake.removed.push(unitId);
    return fake.removeImpl(unitId);
  },
}));
vi.mock('../packs/store', () => ({
  contentDownloadsEnabled: () => fake.enabled,
  contentInventory: async () => ({ ...fake.inventory }),
}));
vi.mock('../packs/network', () => ({
  getConnection: async () => {
    fake.connectionReads++;
    return fake.connection;
  },
}));

import { applyPacks, buildPath, courseUnitIds, getUnit } from '../content';
import type { UnitPack } from '../packs/types';
import { AUTO_REFRESH_MIN_GAP_MS, whenContentIdle } from './contentSync';
import { getRepo } from './helpers';
import { useAppStore } from './index';

const store = () => useAppStore.getState();
const repo = () => getRepo();
const steps = buildPath(false);
const day1 = new Date('2026-10-05T08:00:00.000Z');

const summary = (over: Partial<SessionSummary> = {}): SessionSummary => ({
  accuracy: 1,
  xp: 15,
  newItemsLearned: [],
  itemGrades: [],
  graded: 3,
  firstTryCorrect: 3,
  longestCorrectRun: 0,
  ...over,
});

/** Plays steps `from` to `to - 1` of the path as passed, one minute apart from `at`. */
async function play(from: number, to: number, at: Date = day1): Promise<void> {
  for (let i = from; i < to; i++) {
    const step = steps[i]!;
    const now = new Date(at.getTime() + (i - from) * 60_000);
    if (step.kind === 'lesson') await store().recordLessonResult({ lessonId: step.lessonId, stepIndex: i, result: summary(), now });
    else await store().recordCheckpointResult({ unitId: step.unitId, stepIndex: i, result: summary(), now });
  }
}
const unitEnd = (unitId: string) => steps.findIndex((s) => s.kind === 'checkpoint' && s.unitId === unitId) + 1;

/** u01 with a new first lesson: a content update that inserts a step BEFORE where the learner is. */
function u01WithExtraFirstLesson(): UnitPack {
  const unit = getUnit('u01')!;
  return { packVersion: 1, unit: { ...unit, lessonsData: [{ ...unit.lessonsData[0]!, id: 'u01.l0' }, ...unit.lessonsData] } };
}

/** An install that finished every bundled unit: the policy then wants ABSENT1 (not on the device) and the two after it. */
async function finishedTheBundle(): Promise<void> {
  await repo().appendXp({ amount: 5, source: 'lesson', localDay: '2026-10-01' }); // legacy data: the baseline marks the path done
  await repo().setPath({ nextIndex: steps.length, includeSection0: false });
}
// Derived from the course, so adding units to the bundle does not break these tests.
const ALL_BUNDLED = [...new Set(steps.map((s) => unitOfStep(s)!))]; // every unit of the bundle, in path order
const LAST_BUNDLED = ALL_BUNDLED[ALL_BUNDLED.length - 1]!;
/** The course's units after the last bundled one, in course order (listed in course.yaml, no content on the device). */
const AFTER_BUNDLE = courseUnitIds().slice(courseUnitIds().indexOf(LAST_BUNDLED) + 1);
/** What the policy wants once the bundle is finished: the next unit after the last bundled one and the two after it. */
const NOT_ON_DEVICE = AFTER_BUNDLE.slice(0, 3);
const [ABSENT1, ABSENT2, ABSENT3] = NOT_ON_DEVICE as [string, string, string];
/** A unit the course lists that is not on the device and that the policy does not keep (three past the policy's three). */
const OUTSIDE_POLICY = AFTER_BUNDLE[5]!;

beforeEach(async () => {
  vi.stubGlobal('localStorage', undefined);
  fake.enabled = true;
  fake.connection = 'unmetered';
  fake.inventory = {};
  fake.calls = [];
  fake.connectionReads = 0;
  fake.refreshCalls = [];
  fake.removed = [];
  fake.bootImpl = async () => ({ applied: false, ignored: [], problems: [] });
  fake.refreshImpl = async () => ({ status: 'up-to-date' });
  fake.removeImpl = async () => true;
  await store().resetProgress();
  useAppStore.setState({ ready: false, initError: undefined, contentStatus: {}, contentUpdating: false });
  await whenContentIdle();
  fake.refreshCalls = [];
});

afterEach(async () => {
  vi.useRealTimers();
  useAppStore.setState({ ready: false });
  applyPacks({ units: [] }); // the bundled course again
  await whenContentIdle();
});

describe('init: boot first', () => {
  it('applies the downloaded content before it builds the path and reads the saved progress', async () => {
    const getPath = vi.spyOn(repo(), 'getPath').mockImplementation(async () => {
      fake.calls.push('getPath');
      return { nextIndex: 0, includeSection0: false };
    });
    fake.bootImpl = async () => {
      applyPacks({ units: [u01WithExtraFirstLesson()] });
      return { applied: true, ignored: [], problems: [] };
    };

    await store().init();

    expect(fake.calls.slice(0, 2)).toEqual(['boot', 'getPath']);
    expect(store().steps).toEqual(buildPath(false));
    expect(store().steps).toHaveLength(steps.length + 1);
    expect(store().steps[0]).toEqual({ kind: 'lesson', lessonId: 'u01.l0' });
    getPath.mockRestore();
  });

  it('does not stop init when nothing was downloaded', async () => {
    await store().init();
    expect(store().ready).toBe(true);
    expect(store().steps).toEqual(steps);
  });
});

describe('a content change while the app runs', () => {
  it('rebuilds the steps and keeps the learner at the same step, found by id', async () => {
    await store().init();
    await play(0, 2);
    const before = store().steps[store().path.nextIndex]!;
    expect(before).toEqual(steps[2]);

    applyPacks({ units: [u01WithExtraFirstLesson()] });

    await vi.waitFor(() => expect(store().steps).toHaveLength(steps.length + 1));
    await vi.waitFor(() => expect(store().path.nextIndex).toBe(3)); // one more step in front of the same lesson
    expect(store().steps[store().path.nextIndex]).toEqual(before);
    expect(stepIdOf(store().steps[0]!)).toBe('lesson:u01.l0');

    // and the same when the update goes away again
    applyPacks({ units: [] });
    await vi.waitFor(() => expect(store().steps).toHaveLength(steps.length));
    await vi.waitFor(() => expect(store().path.nextIndex).toBe(2));
    expect(store().steps[store().path.nextIndex]).toEqual(before);
  });

  it('refreshes the due counts, which depend on the lexicon', async () => {
    await store().init();
    expect(store().dueCount).toBe(0);
    await repo().upsertCards([{ itemId: 'w.long_ago', card: review(newCard(new Date('2000-01-01T00:00:00Z')), 'good', new Date('2000-01-01T00:00:00Z')) }]);

    applyPacks({ units: [u01WithExtraFirstLesson()] });

    await vi.waitFor(() => expect(store().dueCount).toBe(1));
    expect(store().learnedCount).toBe(1);
  });

  it('is ignored before init has finished', async () => {
    applyPacks({ units: [u01WithExtraFirstLesson()] });
    await Promise.resolve();
    expect(store().steps).toEqual(steps);
  });

  it('a lesson finished while the steps are replaced does not leave the index of the old list in the store', async () => {
    await store().init();
    await play(0, 1);
    const original = repo().appendEvent;
    // Hold the write open, replace the steps in the middle of it, then let it commit.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    repo().appendEvent = async (e) => {
      await held;
      return original.call(repo(), e);
    };
    const finishing = store().recordLessonResult({ lessonId: 'u01.l2', stepIndex: 1, result: summary(), now: day1 });
    await Promise.resolve();
    applyPacks({ units: [u01WithExtraFirstLesson()] });
    await vi.waitFor(() => expect(store().steps).toHaveLength(steps.length + 1));
    release();
    await finishing;
    repo().appendEvent = original;

    await vi.waitFor(() => expect(store().steps[store().path.nextIndex]).toEqual(steps[2]));
  });
});

describe('the automatic refresh asks for the units the policy keeps', () => {
  it('after init: the first unit and the next two on a fresh install', async () => {
    await store().init();
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([{ unitIds: ['u01', 'u02', 'u03'] }]);
    expect(store().contentKeep).toEqual({ u01: 'current', u02: 'next', u03: 'next' });
  });

  it('with progress: the current unit, the next two, then the units with a completed step', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(day1);
    await store().init();
    await whenContentIdle();
    await play(0, unitEnd('u01') + 1, day1); // all of u01 and the first lesson of u02
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_MIN_GAP_MS);
    await whenContentIdle();

    expect(fake.refreshCalls.at(-1)).toEqual({ unitIds: ['u02', 'u03', 'u04', 'u01'] });
    expect(store().contentKeep).toEqual({ u02: 'current', u03: 'next', u04: 'next', u01: 'completed' });
  });

  it('wants the units past the end of what is on the device: the next unit after the last bundled one', async () => {
    // The course lists units past the bundle (titles only), enough for the policy's three and one outside it.
    expect(AFTER_BUNDLE.length).toBeGreaterThanOrEqual(6);
    for (const u of AFTER_BUNDLE) expect(ALL_BUNDLED).not.toContain(u);
    await finishedTheBundle();
    await store().init();
    await whenContentIdle();
    expect(store().path.nextIndex).toBe(steps.length);
    expect(fake.refreshCalls).toEqual([{ unitIds: [...NOT_ON_DEVICE, ...ALL_BUNDLED] }]);
    expect(store().contentKeep[ABSENT1]).toBe('current');
  });

  it('is not started again while the units it would ask for are the same', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(day1);
    await store().init();
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);

    await play(0, 1, new Date(day1.getTime() + 11 * 60_000)); // the first lesson: still the same three units
    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_MIN_GAP_MS);
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);
  });

  it('after a lesson: at most once per 10 minutes, and a request inside the window runs when it ends', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(day1);
    await store().init();
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);

    // finishing unit 1 moves the frontier to unit 2: another list of units, but 3 minutes after the last refresh
    vi.setSystemTime(new Date(day1.getTime() + 60_000));
    await play(0, unitEnd('u01'), new Date(day1.getTime() + 60_000));
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);

    await vi.advanceTimersByTimeAsync(AUTO_REFRESH_MIN_GAP_MS - 60_000 - 1);
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(2);
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(2);
    expect(fake.refreshCalls[1]).toEqual({ unitIds: ['u02', 'u03', 'u04', 'u01'] });
  });

  it('after a lesson more than 10 minutes after the last refresh: at once', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
    vi.setSystemTime(day1);
    await store().init();
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);

    const later = new Date(day1.getTime() + 11 * 60_000);
    vi.setSystemTime(later);
    await play(0, unitEnd('u01'), later);
    await whenContentIdle();

    expect(fake.refreshCalls).toHaveLength(2); // no timer needed: the window had passed
    expect(fake.refreshCalls[1]).toEqual({ unitIds: ['u02', 'u03', 'u04', 'u01'] });
  });

  it('is swallowed and logged once when the downloader fails', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fake.refreshImpl = async () => {
      throw new Error('boom');
    };
    await store().init();
    await whenContentIdle();
    await store().refreshContent({ unitIds: ['u02'] });
    await store().refreshContent({ unitIds: ['u03'] });

    expect(store().ready).toBe(true);
    expect(store().contentUpdating).toBe(false);
    expect(warn.mock.calls.filter(([m]) => String(m).includes('refresh failed'))).toHaveLength(1);
    warn.mockRestore();
  });

  it('an explicit refresh asks for exactly those units', async () => {
    await store().init();
    await whenContentIdle();
    await store().refreshContent({ unitIds: ['u05', 'u05', 'u06'] });
    expect(fake.refreshCalls.at(-1)).toEqual({ unitIds: ['u05', 'u06'] });
  });
});

describe('without an apiBaseUrl (downloading disabled) and on web', () => {
  it('nothing is requested, no connection is read, and every unit of the bundle is bundled', async () => {
    fake.enabled = false;
    await store().init();
    await play(0, 3);
    await store().refreshContent({ force: true, unitIds: [ABSENT1] });
    await store().removeDownloadedUnit(ABSENT1);
    await whenContentIdle();

    expect(fake.refreshCalls).toEqual([]);
    expect(fake.connectionReads).toBe(0);
    expect(fake.removed).toEqual([]);
    expect(store().contentUpdating).toBe(false);
    expect(store().contentKeep).toEqual({});
    expect(store().contentStatus.u01).toEqual({ state: 'bundled' });
    expect(store().contentStatus[LAST_BUNDLED]).toEqual({ state: 'bundled' });
    expect(store().contentStatus[ABSENT1]).toEqual({ state: 'missing' });
  });
});

describe('on mobile data, units the learner already played still download (Ben, 2026-11-04)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  it('a unit with a completed step that is not on the device is fetched, and nothing else that is missing', async () => {
    fake.connection = 'metered';
    const real = repo().getCompletedSteps.bind(repo());
    vi.spyOn(repo(), 'getCompletedSteps').mockImplementation(async () => {
      const out = new Map(await real());
      out.set(`checkpoint:${OUTSIDE_POLICY}` as never, '2026-10-01T00:00:00.000Z' as never);
      return out as Awaited<ReturnType<typeof real>>;
    });
    await finishedTheBundle();
    await store().init();
    await whenContentIdle();

    expect(store().contentKeep[OUTSIDE_POLICY]).toBe('completed');
    expect(fake.refreshCalls).toHaveLength(1);
    const asked = fake.refreshCalls[0]!.unitIds!;
    expect(asked).toContain(OUTSIDE_POLICY);
    // only what is already on the device besides it: the current and look-ahead units still wait for Wi-Fi
    // (the network-rule tests below: on mobile data a learner with no played unit off the device downloads nothing)
    for (const u of asked) expect(u === OUTSIDE_POLICY || ALL_BUNDLED.includes(u), u).toBe(true);
  });
});

describe('the network rule', () => {
  beforeEach(async () => {
    await finishedTheBundle();
  });
  const queuedFor = (reason: string) => Object.fromEntries(NOT_ON_DEVICE.map((u) => [u, { state: 'queued', reason }]));
  const statusOf = (...ids: string[]) => Object.fromEntries(ids.map((u) => [u, store().contentStatus[u]]));

  it('Wi-Fi or ethernet: downloads (the units that are not on the device are downloading meanwhile)', async () => {
    let during: unknown;
    fake.refreshImpl = async () => {
      during = { updating: store().contentUpdating, status: statusOf(ABSENT1, ABSENT2, ABSENT3, 'u01') };
      return { status: 'up-to-date', serverUnits: [ABSENT1, ABSENT2] };
    };
    await store().init();
    await whenContentIdle();

    expect(fake.refreshCalls).toHaveLength(1);
    expect(during).toEqual({
      updating: true,
      status: { [ABSENT1]: { state: 'downloading' }, [ABSENT2]: { state: 'downloading' }, [ABSENT3]: { state: 'downloading' }, u01: { state: 'bundled' } },
    });
    expect(store().contentUpdating).toBe(false);
    // the server has ABSENT1 and ABSENT2 but they did not arrive; ABSENT3 does not exist there
    expect(statusOf(ABSENT1, ABSENT2, ABSENT3)).toEqual({ [ABSENT1]: { state: 'missing' }, [ABSENT2]: { state: 'missing' }, [ABSENT3]: { state: 'missing', reason: 'unpublished' } });
  });

  it('mobile data with the preference off: nothing is downloaded, the units wait for Wi-Fi', async () => {
    fake.connection = 'metered';
    await store().init();
    await whenContentIdle();
    expect(store().downloadOnCellular).toBe(false);
    expect(fake.refreshCalls).toEqual([]);
    expect(statusOf(...NOT_ON_DEVICE)).toEqual(queuedFor('wifi'));
    expect(store().contentUpdating).toBe(false);
  });

  it('offline: nothing is downloaded, the units wait for a connection (also for a manual or forced request)', async () => {
    fake.connection = 'offline';
    await store().init();
    await store().refreshContent({ force: true });
    await store().refreshContent({ unitIds: [ABSENT1], force: true });
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([]);
    expect(statusOf(...NOT_ON_DEVICE)).toEqual(queuedFor('network'));
  });

  it('turning the preference on saves it and starts what waited for Wi-Fi; turning it off does not stop a download', async () => {
    fake.connection = 'metered';
    await store().init();
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([]);

    await store().setDownloadOnCellular(true);
    await whenContentIdle();

    expect(await repo().getKv('download_on_cellular')).toBe('true');
    expect(store().downloadOnCellular).toBe(true);
    expect(fake.refreshCalls).toEqual([{ unitIds: [...NOT_ON_DEVICE, ...ALL_BUNDLED] }]);

    await store().setDownloadOnCellular(false);
    expect(await repo().getKv('download_on_cellular')).toBe('false');
    expect(store().downloadOnCellular).toBe(false);
    expect(fake.refreshCalls).toHaveLength(1);
  });

  it('the preference survives a restart', async () => {
    fake.connection = 'metered';
    await repo().setKv('download_on_cellular', 'true');
    await store().init();
    await whenContentIdle();
    expect(store().downloadOnCellular).toBe(true);
    expect(fake.refreshCalls).toHaveLength(1);
  });

  it('a forced refresh (the learner confirmed "download now") goes through on mobile data once', async () => {
    fake.connection = 'metered';
    await store().init();
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([]);

    await store().refreshContent({ unitIds: [ABSENT1], force: true });
    expect(fake.refreshCalls).toEqual([{ unitIds: [ABSENT1] }]);
    expect(store().downloadOnCellular).toBe(false);

    await store().refreshContent({ unitIds: [ABSENT2] }); // not forced: still waits
    expect(fake.refreshCalls).toHaveLength(1);
    expect(statusOf(ABSENT2)).toEqual({ [ABSENT2]: { state: 'queued', reason: 'wifi' } });
  });

  it('an unreadable connection counts as mobile data, so it never spends the learner\'s data', async () => {
    fake.connection = 'metered';
    await store().init();
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([]);
  });

  it('back on Wi-Fi the waiting units are fetched by the next refresh and the queue clears', async () => {
    fake.connection = 'offline';
    await store().init();
    await whenContentIdle();
    expect(statusOf(ABSENT1)).toEqual({ [ABSENT1]: { state: 'queued', reason: 'network' } });

    fake.connection = 'unmetered';
    fake.refreshImpl = async () => {
      fake.inventory = { [ABSENT1]: 2_000_000, [ABSENT2]: 1_500_000 };
      return { status: 'updated', serverUnits: [ABSENT1, ABSENT2] };
    };
    await store().refreshContent();

    expect(fake.refreshCalls).toHaveLength(1);
    expect(statusOf(ABSENT1, ABSENT2, ABSENT3)).toEqual({
      [ABSENT1]: { state: 'downloaded', bytes: 2_000_000 },
      [ABSENT2]: { state: 'downloaded', bytes: 1_500_000 },
      [ABSENT3]: { state: 'missing', reason: 'unpublished' },
    });
  });

  it('when the network comes back, what waited for it is downloaded at once, without waiting for the next lesson', async () => {
    fake.connection = 'offline';
    await store().init();
    await whenContentIdle();
    expect(statusOf(...NOT_ON_DEVICE)).toEqual(queuedFor('network'));

    store().retryWaitingDownloads('offline'); // still offline: nothing to try
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([]);

    fake.connection = 'unmetered';
    fake.refreshImpl = async () => {
      fake.inventory = { [ABSENT1]: 2_000_000 };
      return { status: 'updated', serverUnits: [ABSENT1] };
    };
    store().retryWaitingDownloads('unmetered');
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([{ unitIds: [...NOT_ON_DEVICE, ...ALL_BUNDLED] }]);
    expect(statusOf(ABSENT1)).toEqual({ [ABSENT1]: { state: 'downloaded', bytes: 2_000_000 } });

    store().retryWaitingDownloads('unmetered'); // nothing waits any more
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);
  });

  it('what waits for Wi-Fi starts on Wi-Fi, not on mobile data (unless the learner allowed mobile data)', async () => {
    fake.connection = 'metered';
    await store().init();
    await whenContentIdle();
    expect(statusOf(...NOT_ON_DEVICE)).toEqual(queuedFor('wifi'));

    store().retryWaitingDownloads('metered');
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([]);

    fake.connection = 'unmetered';
    store().retryWaitingDownloads('unmetered');
    await whenContentIdle();
    expect(fake.refreshCalls).toHaveLength(1);
  });

  it('a unit the learner asked for that waited for Wi-Fi is fetched by the next refresh, even outside the policy', async () => {
    fake.connection = 'metered';
    await store().init();
    await whenContentIdle();
    await store().refreshContent({ unitIds: [OUTSIDE_POLICY] });
    expect(statusOf(OUTSIDE_POLICY)).toEqual({ [OUTSIDE_POLICY]: { state: 'queued', reason: 'wifi' } });

    fake.connection = 'unmetered';
    store().retryWaitingDownloads('unmetered');
    await whenContentIdle();
    expect(fake.refreshCalls).toEqual([{ unitIds: [...NOT_ON_DEVICE, ...ALL_BUNDLED, OUTSIDE_POLICY] }]);
  });

  it('a failed download is reported per unit with its reason, and cleared by the next success', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    fake.refreshImpl = async () => ({ status: 'failed', error: 'verify', message: 'bad hash' });
    await store().init();
    await whenContentIdle();
    expect(statusOf(...NOT_ON_DEVICE)).toEqual(Object.fromEntries(NOT_ON_DEVICE.map((u) => [u, { state: 'failed', reason: 'verify' }])));
    expect(statusOf('u01')).toEqual({ u01: { state: 'bundled' } });

    fake.refreshImpl = async () => ({ status: 'up-to-date', serverUnits: [ABSENT1, ABSENT2, ABSENT3] });
    await store().refreshContent();
    expect(statusOf(...NOT_ON_DEVICE)).toEqual(Object.fromEntries(NOT_ON_DEVICE.map((u) => [u, { state: 'missing' }])));
    warn.mockRestore();
  });

  it('a second request while one runs waits its turn and says so', async () => {
    let finish!: () => void;
    fake.refreshImpl = () => new Promise((resolve) => (finish = () => resolve({ status: 'up-to-date' })));
    await store().init();
    await vi.waitFor(() => expect(store().contentUpdating).toBe(true));

    // A unit the policy does not keep, so the running refresh is not already fetching it (a fixed u40 broke once the bundle reached it).
    const second = store().refreshContent({ unitIds: [OUTSIDE_POLICY] });
    expect(statusOf(OUTSIDE_POLICY)).toEqual({ [OUTSIDE_POLICY]: { state: 'queued', reason: 'turn' } });
    expect(fake.refreshCalls).toHaveLength(1);

    fake.refreshImpl = async () => ({ status: 'up-to-date' });
    finish();
    await second;
    expect(fake.refreshCalls).toHaveLength(2);
    expect(statusOf(OUTSIDE_POLICY)).toEqual({ [OUTSIDE_POLICY]: { state: 'missing' } });
  });
});

describe('contentStatus', () => {
  it('lists every unit of the course: the bundled ones as bundled, the rest as missing', async () => {
    await store().init();
    const status = store().contentStatus;
    expect(Object.keys(status)).toHaveLength(86); // u00, r01-r06, u01..u79
    expect(status.u00).toEqual({ state: 'bundled' }); // Section 0 (צלילים), off the path
    expect(status.u01).toEqual({ state: 'bundled' });
    expect(Object.values(status).filter((s) => s.state === 'bundled')).toHaveLength(ALL_BUNDLED.length + 7); // + u00 and r01-r06, off the default path
  });

  it('reports the size of a downloaded unit, and of a newer download of a bundled one', async () => {
    fake.inventory = { [ABSENT1]: 3_200_000, u02: 700_000 };
    await store().init();
    expect(store().contentStatus[ABSENT1]).toEqual({ state: 'downloaded', bytes: 3_200_000 });
    expect(store().contentStatus.u02).toEqual({ state: 'bundled', bytes: 700_000 });
    expect(store().contentStatus.u03).toEqual({ state: 'bundled' });
  });
});

describe('removeDownloadedUnit', () => {
  it('deletes a downloaded unit, saves the mark, and the refresh no longer asks for it', async () => {
    await finishedTheBundle();
    fake.inventory = { [ABSENT1]: 3_200_000, u03: 700_000 };
    fake.removeImpl = async (unitId) => {
      delete fake.inventory[unitId];
      return true;
    };
    await store().init();
    await whenContentIdle();

    await store().removeDownloadedUnit('u03'); // a completed unit with a newer download

    expect(fake.removed).toEqual(['u03']);
    expect(store().removedUnits).toEqual(['u03']);
    expect(JSON.parse((await repo().getKv('removed_units'))!)).toEqual(['u03']);
    expect(store().contentStatus.u03).toEqual({ state: 'bundled' }); // back to the bundled copy

    await store().refreshContent();
    expect(fake.refreshCalls.at(-1)!.unitIds).not.toContain('u03');
    expect(fake.refreshCalls.at(-1)!.unitIds).toContain('u02');
  });

  it('cannot remove a bundled unit that has nothing downloaded', async () => {
    await store().init();
    await store().removeDownloadedUnit('u02');
    expect(fake.removed).toEqual([]);
    expect(store().removedUnits).toEqual([]);
    expect(await repo().getKv('removed_units')).toBeNull();
  });

  it('ignores a unit that is not in the course', async () => {
    await store().init();
    await store().removeDownloadedUnit('u999');
    expect(store().removedUnits).toEqual([]);
  });

  it('marks a unit that is not downloaded yet, which is how a waiting one is cancelled', async () => {
    await finishedTheBundle();
    fake.connection = 'metered';
    await store().init();
    await whenContentIdle();
    expect(store().contentStatus[ABSENT2]).toEqual({ state: 'queued', reason: 'wifi' });

    await store().removeDownloadedUnit(ABSENT2);

    expect(fake.removed).toEqual([]); // there were no files
    expect(store().removedUnits).toEqual([ABSENT2]);
    expect(store().contentStatus[ABSENT2]).toEqual({ state: 'missing', reason: 'removed' });
    await store().refreshContent();
    expect(store().contentStatus[ABSENT2]).toEqual({ state: 'missing', reason: 'removed' }); // not queued again
    expect(store().contentStatus[ABSENT1]).toEqual({ state: 'queued', reason: 'wifi' });
  });

  it('a manual download of the unit clears the mark', async () => {
    await finishedTheBundle();
    await store().init();
    await store().removeDownloadedUnit(ABSENT2);
    expect(store().removedUnits).toEqual([ABSENT2]);

    await store().refreshContent({ unitIds: [ABSENT2] });

    expect(store().removedUnits).toEqual([]);
    expect(await repo().getKv('removed_units')).toBe('[]');
    expect(fake.refreshCalls.at(-1)).toEqual({ unitIds: [ABSENT2] });
  });

  it('the current unit is deleted when asked, comes back with the next refresh, and reaching it cleared the mark', async () => {
    await finishedTheBundle();
    await store().init();
    await whenContentIdle();
    expect(store().contentKeep[ABSENT1]).toBe('current');

    await store().removeDownloadedUnit(ABSENT1);
    expect(store().removedUnits).toEqual([ABSENT1]);

    await store().refreshContent();
    expect(fake.refreshCalls.at(-1)!.unitIds).toContain(ABSENT1); // never removable from the set
    expect(store().removedUnits).toEqual([]);
  });

  it('the marks survive a restart', async () => {
    await finishedTheBundle();
    await store().init();
    await store().removeDownloadedUnit(ABSENT2);
    useAppStore.setState({ ready: false, removedUnits: [] });
    await store().init();
    expect(store().removedUnits).toEqual([ABSENT2]);
    await store().refreshContent();
    expect(fake.refreshCalls.at(-1)!.unitIds).not.toContain(ABSENT2);
  });

  it('a damaged saved value reads as nothing removed', async () => {
    await repo().setKv('removed_units', '{nope');
    await store().init();
    expect(store().removedUnits).toEqual([]);
  });

  it('resetting the progress forgets the marks and the cellular choice', async () => {
    await repo().setKv('download_on_cellular', 'true');
    await store().init();
    await store().removeDownloadedUnit(ABSENT2);
    expect(store().downloadOnCellular).toBe(true);

    await store().resetProgress();

    expect(store().removedUnits).toEqual([]);
    expect(store().downloadOnCellular).toBe(false);
    expect(await repo().getKv('removed_units')).toBeNull();
  });
});

describe('after removing a downloaded unit the content is reloaded', () => {
  it('follows the course change the loader reports', async () => {
    await store().init();
    await play(0, 2);
    fake.inventory = { u02: 500 };
    fake.removeImpl = async () => {
      applyPacks({ units: [u01WithExtraFirstLesson()] }); // what boot.ts removeContentUnit does after deleting files
      return true;
    };
    await store().removeDownloadedUnit('u02');
    await vi.waitFor(() => expect(store().steps).toHaveLength(steps.length + 1));
    await vi.waitFor(() => expect(store().path.nextIndex).toBe(3));
  });
});

describe('unit keep list sanity (policy on the real course path)', () => {
  it('matches the pure policy', () => {
    expect(unitsToKeep({ steps, completed: new Set(), nextIndex: 0 })).toEqual(['u01', 'u02', 'u03']);
  });
});
