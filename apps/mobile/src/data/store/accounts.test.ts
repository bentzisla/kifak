import { stepIdOf, type SessionSummary, type SyncEvent } from '@app/core';
import { SYNC_SCHEMA_VERSION, type SyncRequest } from '@app/sync-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { getAccountOwner } from '../accountOwner';
import { buildPath } from '../content';
import { idN, session } from '../testing/eventLogContract';
import { activeStoreId, configureStores, getRepo, repoOfStore, storeIdOf } from '../stores';
import { FakeServer } from '../testing/fakeServer';
import { prefsEventFor } from '../sync/prefsEvent';
import { SyncTransportError, type SyncTransport } from '../sync/transport';
import { fakeLocalStorage } from '../testing/fakeLocalStorage';
import { useAppStore } from './index';
import { FOREGROUND_MIN_GAP_MS, resetSyncRuntime, setSyncTransport, syncingAs, whenSyncIdle } from './syncRuntime';

/*
 * Accounts and sync as the store drives them, on the real web repo (a fresh fake localStorage per test) and the real
 * course path, against fake servers: one per account. Every test restarts the "device": the registry, the sync runtime
 * and the store are reset, the storage is new.
 */

const U = '0199c3a0-aaaa-7000-8000-00000000000a';
const V = '0199c3a0-bbbb-7000-8000-00000000000b';
const W = '0199c3a0-cccc-7000-8000-00000000000c';

const steps = buildPath(false);
const store = () => useAppStore.getState();
const lessonAt = (index: number): string => {
  const step = steps[index];
  if (step?.kind !== 'lesson') throw new Error(`step ${index} is not a lesson`);
  return step.lessonId;
};

const day1 = new Date('2026-10-05T08:00:00.000Z');
const day2 = new Date('2026-10-06T08:00:00.000Z');

function summary(over: Partial<SessionSummary> = {}): SessionSummary {
  return { accuracy: 1, xp: 15, newItemsLearned: ['w.new'], itemGrades: [{ itemId: 'w.new', grade: 'good' }], graded: 3, firstTryCorrect: 3, longestCorrectRun: 0, ...over };
}

/** One fake server per account, and the transport of "whoever is signed in", like the real client with its tokens. */
class Accounts {
  readonly servers = new Map<string, FakeServer>();
  signedInAs: string | null = null;
  server(user: string): FakeServer {
    let s = this.servers.get(user);
    if (!s) this.servers.set(user, (s = new FakeServer()));
    return s;
  }
  readonly transport: SyncTransport = {
    sync: async (req) => {
      if (this.signedInAs === null) throw new SyncTransportError('unauthorized');
      return this.server(this.signedInAs).sync(req);
    },
  };
}

let accounts: Accounts;
let storage: Storage;

/** Starts the app on whatever the storage holds: the registry and the runtime are new, `init()` reads the pointer. */
async function startApp(): Promise<void> {
  configureStores();
  resetSyncRuntime();
  useAppStore.setState({ ready: false, syncStatus: 'off', lastSyncAt: null, lastSyncStats: undefined, accountOwner: null, unsyncedCount: 0, rejectedCount: 0, accountMerged: false });
  setSyncTransport(accounts.transport);
  await store().init();
}

/** The learner signs in (the sign-in screen, or the web redirect): the tokens exist, then the data layer is told. */
async function signIn(user: string, newSession = true): Promise<void> {
  accounts.signedInAs = user;
  await store().attachAccount(user, { newSession });
  await settle();
}

/** Waits for the syncs that are running or queued (the sign-in sync, a debounced one) to end, without starting one. */
async function settle(): Promise<void> {
  await whenSyncIdle();
}

/** The debounce of a finished session (2 s) elapses and the sync it started ends. */
async function afterDebounce(): Promise<void> {
  await vi.advanceTimersByTimeAsync(2_000);
  await settle();
}

async function signOut(opts?: { removeLocal?: boolean }): Promise<void> {
  accounts.signedInAs = null;
  await store().detachAccount(opts);
}

async function playLesson(index: number, now: Date): Promise<void> {
  await store().recordLessonResult({ lessonId: lessonAt(index), stepIndex: index, result: summary(), now });
}

const idsOf = (events: readonly { id: string }[]) => events.map((e) => e.id);
const typesOf = (events: readonly { type: string }[]) => events.map((e) => e.type);

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  storage = fakeLocalStorage();
  vi.stubGlobal('localStorage', storage);
  accounts = new Accounts();
  await startApp();
});

afterEach(() => {
  resetSyncRuntime();
  configureStores();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('sync after a session', () => {
  it('sends a finished lesson in the background two seconds later, and a burst of sessions is one request', async () => {
    await signIn(U);
    const server = accounts.server(U);
    const requestsAfterSignIn = server.requests.length;

    await playLesson(0, day1);
    await playLesson(1, day1);
    expect(server.requests).toHaveLength(requestsAfterSignIn); // the learner never waited for the network, nothing was sent yet

    await afterDebounce();

    expect(server.requests).toHaveLength(requestsAfterSignIn + 1);
    expect(server.requests.at(-1)!.push.map((e) => e.type)).toEqual(['session', 'session']);
    expect(server.requests.at(-1)).toMatchObject({ deviceId: (await getRepo().getSyncState()).deviceId, schemaVersion: SYNC_SCHEMA_VERSION });
    expect(server.events.map((e) => e.type)).toEqual(['session', 'session']);
    expect(store().syncStatus).toBe('idle');
    expect(store().lastSyncAt).not.toBeNull();
    expect(store().unsyncedCount).toBe(0);
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toEqual([]);
    expect(store().lastSyncStats).toBeDefined();
  });

  it('sends the stats of the friends view with the sync', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();

    expect(accounts.server(U).requests.at(-1)!.clientStats).toMatchObject({ learnedItems: 1, currentStepId: stepIdOf(steps[0]!), completedLessons: 1 });
  });

  it('does nothing without a transport, or for a guest, and learning is unaffected', async () => {
    await playLesson(0, day1);
    vi.advanceTimersByTime(10_000);
    expect(accounts.server(U).requests).toHaveLength(0);
    expect(store().syncStatus).toBe('off');

    setSyncTransport(null);
    accounts.signedInAs = U;
    await store().attachAccount(U, { newSession: true }); // signed in, but this build has no transport
    await playLesson(1, day1);
    vi.advanceTimersByTime(10_000);
    expect(await store().syncNow('manual')).toBeUndefined();
    expect(accounts.server(U).requests).toHaveLength(0);
    expect(store().totalXp).toBeGreaterThan(0);
  });

  it('a failed sync is quiet: only the status changes, the numbers stay, and the next trigger sends again', async () => {
    await signIn(U);
    const server = accounts.server(U);
    await playLesson(0, day1);
    server.failNext(new SyncTransportError('offline'));
    const xp = store().totalXp;
    const syncedAt = store().lastSyncAt;

    await afterDebounce();

    expect(store().syncStatus).toBe('offline');
    expect(store().lastSyncAt).toBe(syncedAt);
    expect(store().totalXp).toBe(xp);
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toHaveLength(1);
    expect(store().unsyncedCount).toBe(1);

    await store().syncNow('network');
    expect(store().syncStatus).toBe('idle');
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toEqual([]);

    server.failNext(new SyncTransportError('error'));
    await store().syncNow('manual');
    expect(store().syncStatus).toBe('error');
  });

  it('upgrade_required switches syncing off until the app is updated', async () => {
    await signIn(U);
    const server = accounts.server(U);
    server.failNext(new SyncTransportError('upgrade_required'));
    await store().syncNow('manual');
    expect(store().syncStatus).toBe('upgrade');

    const requests = server.requests.length;
    await playLesson(0, day1);
    await afterDebounce();
    expect(await store().syncNow('manual')).toBeUndefined();
    expect(server.requests).toHaveLength(requests);
    expect(store().totalXp).toBeGreaterThan(0); // learning goes on
  });

  it('syncs when the app becomes active at most every two minutes, and for the other triggers whenever they come', async () => {
    await signIn(U);
    const server = accounts.server(U);
    const base = server.requests.length;
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'], now: new Date('2026-10-05T12:00:00Z') });

    await store().syncNow('foreground');
    await store().syncNow('foreground');
    expect(server.requests).toHaveLength(base + 1);

    vi.setSystemTime(Date.now() + FOREGROUND_MIN_GAP_MS - 1);
    await store().syncNow('foreground');
    expect(server.requests).toHaveLength(base + 1);

    vi.setSystemTime(Date.now() + 2);
    await store().syncNow('foreground');
    expect(server.requests).toHaveLength(base + 2);

    await store().syncNow('network');
    await store().syncNow('manual');
    expect(server.requests).toHaveLength(base + 4);
  });

  it('syncs one at a time: calls made meanwhile share ONE follow-up that sees everything', async () => {
    await signIn(U);
    const server = accounts.server(U);
    const base = server.requests.length;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => (release = resolve));
    const slow: SyncTransport = { sync: async (req) => (await gate, server.sync(req)) };
    setSyncTransport(slow);

    await playLesson(0, day1);
    const first = store().syncNow('session');
    const second = store().syncNow('session');
    const third = store().syncNow('manual');
    await playLesson(1, day1);
    release();
    const [, followed, alsoFollowed] = await Promise.all([first, second, third]);

    expect(followed).toBe(alsoFollowed); // the calls that waited share ONE follow-up (one run, one report)
    expect(server.requests.length - base).toBeLessThanOrEqual(3); // the running sync (it also took the lesson played meanwhile) and the follow-up
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toEqual([]);
  });
});

describe('a sync that brings changes', () => {
  /** Another device of account U already pushed a lesson, a review and settings. */
  async function otherDevicePushed(): Promise<SyncEvent[]> {
    const lesson = session(1, '2026-10-04T08:00:00.000Z', {
      stepId: stepIdOf(steps[0]!),
      localDay: '2026-10-04',
      xp: 15,
      accuracy: 0.9,
      reviews: [{ itemId: 'w.salam', grade: 'good', at: '2026-10-04T08:00:00.000Z' }],
    });
    const prefs = prefsEventFor({ name: 'דנה', includeSection0: false, dailyGoalMinutes: 20, addressGender: 'f' }, new Date('2026-10-04T07:00:00.000Z'), idN(50))!;
    const events = [lesson, prefs];
    await accounts.server(U).sync({ deviceId: 'other-device', schemaVersion: SYNC_SCHEMA_VERSION, cursor: null, push: events });
    return events;
  }

  it('refreshes cards, due counts, lesson progress, streak, XP, prefs, steps and the path from the pulled events', async () => {
    await otherDevicePushed();
    expect(store().learnedCount).toBe(0);
    expect(store().prefs.onboarded).toBe(false);
    // This device had the reading units on the path (ADR 0025); the account says off.
    useAppStore.setState((s) => ({ prefs: { ...s.prefs, includeSection0: true }, steps: buildPath(true) }));
    const stepsBefore = store().steps;

    await signIn(U);

    expect(store().learnedCount).toBe(1);
    expect(Object.keys(store().cards)).toEqual(['w.salam']);
    expect(store().cardStability['w.salam']).toBeGreaterThan(0);
    expect(store().dueCount).toBe(await getRepo().countDue(new Date()));
    expect(store().reviewPressure).toBeGreaterThanOrEqual(0);
    expect(store().totalXp).toBe(15);
    expect(store().xpHistory).toEqual(expect.any(Object));
    expect(store().streak).toMatchObject({ current: 1, lastDay: '2026-10-04' });
    expect(Object.keys(store().lessonProgress)).toEqual([lessonAt(0)]);
    expect(store().lessonProgress[lessonAt(0)]).toMatchObject({ bestAccuracy: 0.9, completedAt: '2026-10-04T08:00:00.000Z' });
    expect(store().prefs).toMatchObject({ name: 'דנה', includeSection0: false, dailyGoalMinutes: 20, addressGender: 'f' });
    // Section 0 was switched off on the other device: the steps are the path without it, and the learner stands after lesson 1.
    expect(store().steps).toEqual(buildPath(false));
    expect(store().steps).not.toEqual(stepsBefore); // rebuilt for the new choice: the reading units are gone
    expect(store().path.nextIndex).toBe(buildPath(false).findIndex((s) => stepIdOf(s) === stepIdOf(steps[0]!)) + 1);
    expect(store().goalXp).toBeGreaterThan(0);
    // The account has been through onboarding, so this device is too; device prefs are the device's own.
    expect(store().prefs.onboarded).toBe(true);
    expect((await getRepo().loadPrefs()).onboarded).toBe(true);
    expect(store().prefs.theme).toBe('system');
  });

  it('leaves the store alone when the sync brought nothing', async () => {
    await signIn(U);
    const before = store();
    await store().syncNow('manual');
    expect(store().steps).toBe(before.steps);
    expect(store().cards).toBe(before.cards);
    expect(store().prefs).toBe(before.prefs);
  });

  it('keeps the device prefs the learner changed meanwhile, and takes only the account ones from the sync', async () => {
    await otherDevicePushed();
    await store().updatePrefs({ theme: 'dark', audioOn: false });

    await signIn(U);

    expect(store().prefs).toMatchObject({ theme: 'dark', audioOn: false, name: 'דנה' });
  });
});

describe('settings are events', () => {
  it('updatePrefs saves the prefs and appends ONE prefs event with the account fields that changed, in one transaction', async () => {
    const repo = getRepo();
    await store().updatePrefs({ dailyGoalMinutes: 20, audioOn: false, theme: 'dark' });

    const events = await repo.listEvents();
    expect(typesOf(events)).toEqual(['prefs']);
    expect(events[0]).toMatchObject({ type: 'prefs', values: { dailyGoalMinutes: 20 } });
    expect((events[0] as { values: object }).values).toEqual({ dailyGoalMinutes: 20 }); // audio and theme never leave the device
    expect(await repo.loadPrefs()).toMatchObject({ dailyGoalMinutes: 20, audioOn: false, theme: 'dark' });

    await store().updatePrefs({ audioOn: true }); // a device pref only: no event
    await store().updatePrefs({ dailyGoalMinutes: 20 }); // the same value again: no event
    expect(await repo.countEvents()).toBe(1);

    await store().updatePrefs({ name: 'Dana', speechCheck: false, translit: true });
    const second = (await repo.listEvents()).at(-1)!;
    expect((second as { values: object }).values).toEqual({ name: 'Dana', speechCheck: false, translit: true });
  });

  it('a failed event write undoes the save of the prefs (one transaction)', async () => {
    const repo = getRepo();
    const original = repo.appendEvent;
    repo.appendEvent = async () => {
      throw new Error('disk full');
    };

    await expect(store().updatePrefs({ dailyGoalMinutes: 20 })).rejects.toThrow('disk full');
    repo.appendEvent = original;

    expect((await repo.loadPrefs()).dailyGoalMinutes).toBe(10);
    expect(store().prefs.dailyGoalMinutes).toBe(10);
    expect(await repo.countEvents()).toBe(0);
  });

  it('completeOnboarding saves the choices, the path and a prefs event together, and a failure leaves the device not onboarded', async () => {
    const repo = getRepo();
    const original = repo.appendEvent;
    repo.appendEvent = async () => {
      throw new Error('disk full');
    };
    await expect(store().completeOnboarding({ name: 'דנה', addressGender: 'f', includeSection0: false, dailyGoalMinutes: 15, lastSeenVersion: '1.0.0' })).rejects.toThrow('disk full');
    repo.appendEvent = original;
    expect((await repo.loadPrefs()).onboarded).toBe(false);
    expect(await repo.getPath()).toEqual({ nextIndex: 0, includeSection0: false });
    expect(store().prefs.onboarded).toBe(false);

    await store().completeOnboarding({ name: 'דנה', addressGender: 'f', includeSection0: false, dailyGoalMinutes: 15, lastSeenVersion: '1.0.0' });

    expect(await repo.loadPrefs()).toMatchObject({ onboarded: true, name: 'דנה', includeSection0: false, lastSeenVersion: '1.0.0' });
    expect(await repo.getPath()).toEqual({ nextIndex: 0, includeSection0: false });
    const events = await repo.listEvents();
    expect(typesOf(events)).toEqual(['prefs']);
    expect((events[0] as { values: object }).values).toEqual({ name: 'דנה', addressGender: 'f', includeSection0: false, dailyGoalMinutes: 15 });
    expect(store().steps).toEqual(buildPath(false));
  });

  it('a settings change reaches the server, and the next start reads Section 0 from the prefs, not from the legacy path row', async () => {
    await signIn(U);
    await store().updatePrefs({ includeSection0: false, name: 'Dana' });
    await afterDebounce();
    expect(accounts.server(U).events.filter((e) => e.type === 'prefs')).toHaveLength(1);

    await getRepo().setPath({ nextIndex: 0, includeSection0: false }); // a stale legacy row
    await startApp();

    expect(store().steps).toEqual(buildPath(false));
    expect(store().prefs.includeSection0).toBe(false);
  });
});

describe('signing in', () => {
  it('claims the guest store and pushes everything the guest did (the guest-to-account merge), without moving to another store', async () => {
    await playLesson(0, day1);
    await playLesson(1, day2);
    await store().updatePrefs({ name: 'Dana' });
    const guestEvents = idsOf(await getRepo().listEvents());
    expect(guestEvents).toHaveLength(3);
    expect(await getAccountOwner(getRepo())).toBeNull();

    await signIn(U);

    expect(activeStoreId()).toBe('primary');
    expect(storage.getItem('device.active_store')).toBeNull(); // nothing to point to: the primary store stays the active one
    expect(await getAccountOwner(getRepo())).toBe(U);
    expect(store().accountOwner).toBe(U);
    expect(syncingAs()).toBe(U);
    expect(idsOf(accounts.server(U).events)).toEqual(expect.arrayContaining(guestEvents));
    expect(accounts.server(U).events).toHaveLength(3);
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toEqual([]);
    expect(store().totalXp).toBe(30); // what the guest earned is still on screen
  });

  it('merges the guest with an account that already has progress: both histories end up on both sides', async () => {
    const other = session(1, '2026-10-04T08:00:00.000Z', { stepId: stepIdOf(steps[0]!), localDay: '2026-10-04', xp: 15, reviews: [{ itemId: 'w.salam', grade: 'good', at: '2026-10-04T08:00:00.000Z' }] });
    await accounts.server(U).sync({ deviceId: 'other-device', schemaVersion: SYNC_SCHEMA_VERSION, cursor: null, push: [other] });
    await playLesson(0, day1);
    const guestEvents = idsOf(await getRepo().listEvents());

    await signIn(U);

    expect(new Set(idsOf(await getRepo().listEvents()))).toEqual(new Set([...guestEvents, other.id]));
    expect(new Set(idsOf(accounts.server(U).events))).toEqual(new Set([...guestEvents, other.id]));
    expect(store().learnedCount).toBe(2); // w.new from the guest, w.salam from the account
    expect(store().totalXp).toBe(30);
  });

  it('says once that the account had progress the device did not: only after a sign-in whose first sync pulled some', async () => {
    await playLesson(0, day1);
    await signIn(U); // a new account: nothing to pull
    expect(store().accountMerged).toBe(false);

    await signOut();
    await signIn(U); // the same account again: its log is already here (new device id, full pull, nothing new)
    expect(store().accountMerged).toBe(false);

    const other = session(1, '2026-10-04T08:00:00.000Z', { stepId: stepIdOf(steps[0]!), localDay: '2026-10-04', xp: 15 });
    await accounts.server(U).sync({ deviceId: 'other-device', schemaVersion: SYNC_SCHEMA_VERSION, cursor: null, push: [other] });
    await startApp(); // an app start with the saved session pulls it, but that is not a sign-in
    await store().attachAccount(U, { newSession: false });
    await settle();
    expect(store().accountMerged).toBe(false);

    const more = session(2, '2026-10-04T09:00:00.000Z', { stepId: stepIdOf(steps[1]!), localDay: '2026-10-04', xp: 15 });
    await accounts.server(U).sync({ deviceId: 'other-device', schemaVersion: SYNC_SCHEMA_VERSION, cursor: null, push: [more] });
    await signOut();
    await signIn(U);
    await vi.waitFor(() => expect(store().accountMerged).toBe(true));
    store().clearAccountMerged();
    expect(store().accountMerged).toBe(false);
  });

  it('gives the claimed store a new device id when the learner has just signed in, and keeps it when the app starts with the saved session', async () => {
    await playLesson(0, day1);
    const guestDevice = (await getRepo().getSyncState()).deviceId;

    await signIn(U);
    const signedInDevice = (await getRepo().getSyncState()).deviceId;
    expect(signedInDevice).not.toBe(guestDevice);
    expect(accounts.server(U).requests.every((r) => r.deviceId === signedInDevice)).toBe(true);

    await startApp(); // a restart with the saved session
    await store().attachAccount(U, { newSession: false });
    await settle();
    expect((await getRepo().getSyncState()).deviceId).toBe(signedInDevice);
    expect((await getRepo().getSyncState()).cursor).not.toBeNull(); // no full pull on every start

    await signOut();
    await signIn(U); // signing in again is a new session
    expect((await getRepo().getSyncState()).deviceId).not.toBe(signedInDevice);
    expect(store().totalXp).toBe(15);
  });

  it('links the store again at an app start with the saved session, and a start where it already is linked syncs without touching it', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();

    await startApp();
    expect(store().syncStatus).toBe('off'); // nobody has told the data layer who is signed in yet
    await store().attachAccount(U, { newSession: false });
    await settle();

    expect(syncingAs()).toBe(U);
    expect(store().accountOwner).toBe(U);
    expect(store().syncStatus).toBe('idle');
    expect(store().lastSyncAt).not.toBeNull();
    expect(store().totalXp).toBe(15);
  });

  it('does not link a store it could not claim: nothing is synced, the learner keeps playing, and the next start links it', async () => {
    await signIn(U);
    await signOut();
    // V signs in on a device whose store is U's: V gets a store of its own, and claiming that one fails halfway.
    const vStore = repoOfStore(storeIdOf(V));
    const renew = vStore.renewDeviceId;
    vStore.renewDeviceId = async () => {
      throw new Error('disk full');
    };

    accounts.signedInAs = V;
    await expect(store().attachAccount(V, { newSession: true })).rejects.toThrow('disk full');

    expect(syncingAs()).toBeNull();
    expect(await getAccountOwner(vStore)).toBeNull(); // the claim was undone entirely
    await playLesson(0, day1); // played as a guest in the new store: nothing of U's is in it, nothing of this goes to V's account
    vi.advanceTimersByTime(10_000);
    expect(accounts.server(V).requests).toHaveLength(0);
    expect(store().totalXp).toBe(15);

    vStore.renewDeviceId = renew; // the next app start: the account store retries with the saved session
    await store().attachAccount(V, { newSession: false });
    await settle();
    expect(syncingAs()).toBe(V);
    expect(accounts.server(V).stored).toHaveLength(1); // what was played meanwhile reaches the account
  });
});

describe('a second account on the same device', () => {
  it('gets a store of its own, does not see the first account progress, and the first is untouched', async () => {
    await playLesson(0, day1);
    await signIn(U);
    const uEvents = idsOf(await getRepo().listEvents());
    const uPrimary = repoOfStore('primary');
    expect(store().totalXp).toBe(15);

    await signOut(); // keep
    await signIn(V);

    expect(activeStoreId()).toBe(storeIdOf(V));
    expect(storage.getItem('device.active_store')).toBe(`user:${V}`);
    expect(getRepo()).not.toBe(uPrimary);
    expect(await getAccountOwner(getRepo())).toBe(V);
    expect(await getAccountOwner(uPrimary)).toBe(U);
    // V sees none of U's progress: not in the numbers, the store, nor on V's server.
    expect(store().totalXp).toBe(0);
    expect(store().learnedCount).toBe(0);
    expect(store().path).toEqual({ nextIndex: 0, newBefore: [] });
    expect(store().lessonProgress).toEqual({});
    expect(store().prefs.onboarded).toBe(false);
    expect(await getRepo().countEvents()).toBe(0);
    expect(accounts.server(V).stored).toHaveLength(0);
    expect(accounts.server(V).requests.every((r) => r.push.length === 0)).toBe(true);
    // And U's store still has everything, still owned by U.
    expect(idsOf(await uPrimary.listEvents())).toEqual(uEvents);
    expect(accounts.server(U).stored).toHaveLength(1);

    // V plays: only V's server receives it.
    await playLesson(0, day2);
    await afterDebounce();
    expect(accounts.server(V).stored).toHaveLength(1);
    expect(accounts.server(U).stored).toHaveLength(1);
    expect(store().totalXp).toBe(15);
  });

  it('shares no device id with the other store, and U comes back to the primary store (it is U\'s), not to a third one', async () => {
    await signIn(U);
    const primaryDevice = (await getRepo().getSyncState()).deviceId;
    await signOut();
    await signIn(V);
    const vDevice = (await getRepo().getSyncState()).deviceId;
    expect(vDevice).not.toBe(primaryDevice);
    await playLesson(0, day2);
    await afterDebounce();
    await signOut();

    await signIn(U);

    expect(activeStoreId()).toBe('primary');
    expect(storage.getItem('device.active_store')).toBe('primary');
    expect(store().accountOwner).toBe(U);
    expect(store().totalXp).toBe(0); // V's lesson is V's
    const uDevice = (await getRepo().getSyncState()).deviceId;
    expect(new Set([primaryDevice, vDevice, uDevice]).size).toBe(3); // a sign-in renews it: never one that another log has
    expect(storage.getItem(`arabic.${U}.events`)).toBeNull(); // no store `user:U` was ever made
  });

  it('survives a restart: the app opens on the store it was using, with the signed-in account\'s numbers', async () => {
    await signIn(U);
    await signOut();
    await signIn(V);
    await playLesson(0, day2);
    await afterDebounce();

    await startApp();

    expect(activeStoreId()).toBe(storeIdOf(V));
    expect(store().accountOwner).toBe(V);
    expect(store().totalXp).toBe(15);
    expect(Object.keys(store().lessonProgress)).toEqual([lessonAt(0)]);
    await store().attachAccount(V, { newSession: false }); // account init at the start: the store is V's already
    await settle();
    expect(activeStoreId()).toBe(storeIdOf(V));
    expect(store().syncStatus).toBe('idle');
  });

  it('a pointer that cannot be written leaves the learner on the store they had, signed in or not', async () => {
    await signIn(U);
    await signOut();
    const pointer = { read: async () => null, write: async () => Promise.reject(new Error('disk full')) };
    configureStores({ pointer });
    const before = getRepo();

    accounts.signedInAs = V;
    await expect(store().attachAccount(V, { newSession: true })).rejects.toThrow('disk full');

    expect(getRepo()).toBe(before);
    expect(activeStoreId()).toBe('primary');
    expect(syncingAs()).toBeNull();
    expect(await getAccountOwner(before)).toBe(U); // not claimed by V
  });
});

describe('signing out', () => {
  it('keep: syncing stops, the progress and the owner stay, and the learner keeps playing offline', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();
    const server = accounts.server(U);
    const requests = server.requests.length;

    await signOut();

    expect(syncingAs()).toBeNull();
    expect(store().syncStatus).toBe('off');
    expect(store().accountOwner).toBe(U);
    expect(store().totalXp).toBe(15);
    expect(await getAccountOwner(getRepo())).toBe(U);
    await playLesson(1, day2);
    await afterDebounce();
    expect(await store().syncNow('manual')).toBeUndefined();
    expect(server.requests).toHaveLength(requests); // nothing more is sent
    expect(store().totalXp).toBe(30);
    expect(store().unsyncedCount).toBe(0); // refreshed at sign-out, before the new lesson
    await store().refreshUnsynced();
    expect(store().unsyncedCount).toBe(1);
  });

  it('keep, then signing in again as the same account sends what was played meanwhile and nothing is lost', async () => {
    await signIn(U);
    await signOut();
    await playLesson(0, day1);

    await signIn(U);

    expect(accounts.server(U).stored).toHaveLength(1);
    expect(store().totalXp).toBe(15);
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toEqual([]);
  });

  it('remove: the store is reset with a new device id and no owner, the account keeps everything, and signing in brings it back', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await store().updatePrefs({ name: 'Dana' });
    await afterDebounce();
    const server = accounts.server(U);
    const stored = server.stored.length;
    const deviceBefore = (await getRepo().getSyncState()).deviceId;

    await signOut({ removeLocal: true });

    expect(syncingAs()).toBeNull();
    expect(store().syncStatus).toBe('off');
    expect(store().accountOwner).toBeNull();
    expect(await getAccountOwner(getRepo())).toBeNull();
    expect(await getRepo().countEvents()).toBe(0);
    expect(store().totalXp).toBe(0);
    expect(store().path).toEqual({ nextIndex: 0, newBefore: [] });
    expect(store().prefs.onboarded).toBe(false);
    expect(store().prefs.name).toBeUndefined();
    expect(store().lastSyncAt).toBeNull();
    expect(server.stored).toHaveLength(stored); // the account is as it was
    const deviceAfter = (await getRepo().getSyncState()).deviceId;
    expect(deviceAfter).not.toBe(deviceBefore);
    expect(await getRepo().getSyncState()).toMatchObject({ cursor: null, lastSyncAt: null });

    await signIn(U); // the same account, the emptied primary store: everything comes back
    expect(store().totalXp).toBe(15);
    expect(store().prefs).toMatchObject({ name: 'Dana', onboarded: true });
    expect(Object.keys(store().lessonProgress)).toEqual([lessonAt(0)]);
    expect(store().path.nextIndex).toBe(1);
  });

  it('remove from a second account store resets it and goes back to the primary store', async () => {
    await playLesson(0, day1);
    await signIn(U);
    await signOut();
    await signIn(V);
    await playLesson(0, day2);
    await afterDebounce();
    const vStore = repoOfStore(storeIdOf(V));
    const vDevice = (await vStore.getSyncState()).deviceId;
    expect(store().totalXp).toBe(15);

    await signOut({ removeLocal: true });

    expect(activeStoreId()).toBe('primary');
    expect(storage.getItem('device.active_store')).toBe('primary');
    expect(await vStore.countEvents()).toBe(0);
    expect(await getAccountOwner(vStore)).toBeNull();
    expect((await vStore.getSyncState()).deviceId).not.toBe(vDevice);
    // The primary store is U's, untouched, and is what the learner sees now as a guest.
    expect(store().accountOwner).toBe(U);
    expect(store().totalXp).toBe(15);
    expect(accounts.server(V).stored).toHaveLength(1);
    expect(syncingAs()).toBeNull();
  });

  it('an answer that arrives after sign-out is dropped, and sign-out does not wait for the network', async () => {
    await signIn(U);
    const server = accounts.server(U);
    await server.sync({
      deviceId: 'other-device',
      schemaVersion: SYNC_SCHEMA_VERSION,
      cursor: null,
      push: [session(1, '2026-10-04T08:00:00.000Z', { stepId: stepIdOf(steps[0]!), reviews: [{ itemId: 'w.salam', grade: 'good', at: '2026-10-04T08:00:00.000Z' }] })],
    });
    let answer!: () => void;
    const hung: SyncTransport = { sync: (req) => new Promise((resolve) => (answer = () => resolve(server.sync(req)))) };
    setSyncTransport(hung);

    const syncing = store().syncNow('manual');
    await vi.advanceTimersByTimeAsync(0);
    expect(store().syncStatus).toBe('syncing');

    accounts.signedInAs = null;
    await store().detachAccount({ removeLocal: true }); // resolves although the request has not been answered
    answer(); // the server's answer arrives now, for an account that is signed out
    await syncing;
    await vi.advanceTimersByTimeAsync(0);

    expect(await getRepo().countEvents()).toBe(0); // not applied to the emptied store
    expect(store().learnedCount).toBe(0);
    expect(store().syncStatus).toBe('off');
    expect(store().accountOwner).toBeNull();
  });
});

describe('an expired session', () => {
  it('stops syncing like a sign-out that keeps everything, and signing in again resumes and sends what is pending', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();
    const server = accounts.server(U);

    accounts.signedInAs = null;
    store().suspendSync(); // the account store calls this when the refresh was refused
    await vi.advanceTimersByTimeAsync(0);
    expect(syncingAs()).toBeNull();
    expect(store().syncStatus).toBe('off');
    expect(store().accountOwner).toBe(U);

    const requests = server.requests.length;
    await playLesson(1, day2);
    await afterDebounce();
    expect(server.requests).toHaveLength(requests);
    expect(store().totalXp).toBe(30);

    await signIn(U);
    expect(server.stored).toHaveLength(2);
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toEqual([]);
  });
});

describe('a deleted account', () => {
  it('keep: the progress stays as guest progress, every event is unsynced again, and the next account receives it', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await store().updatePrefs({ name: 'Dana' });
    await afterDebounce();
    expect(await getRepo().listEvents({ unsyncedOnly: true })).toEqual([]);
    const events = idsOf(await getRepo().listEvents());

    accounts.signedInAs = null;
    await store().accountDeleted();

    expect(syncingAs()).toBeNull();
    expect(store().accountOwner).toBeNull();
    expect(store().lastSyncAt).toBeNull();
    expect(store().totalXp).toBe(15);
    expect(await getAccountOwner(getRepo())).toBeNull();
    expect(idsOf(await getRepo().listEvents({ unsyncedOnly: true }))).toEqual(events);
    expect(await getRepo().getSyncState()).toMatchObject({ cursor: null, lastSyncAt: null });
    expect(store().unsyncedCount).toBe(2);

    await signIn(W); // a new account (a Google sign-in after the deletion makes a new user)
    expect(new Set(idsOf(accounts.server(W).events))).toEqual(new Set(events));
    expect(store().totalXp).toBe(15);
    expect(activeStoreId()).toBe('primary'); // a guest store is claimed in place
  });

  it('remove: the store is reset', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();
    const device = (await getRepo().getSyncState()).deviceId;

    accounts.signedInAs = null;
    await store().accountDeleted({ removeLocal: true });

    expect(store().totalXp).toBe(0);
    expect(await getRepo().countEvents()).toBe(0);
    expect(store().accountOwner).toBeNull();
    expect((await getRepo().getSyncState()).deviceId).not.toBe(device);
  });
});

describe('device ids', () => {
  it('belong to one local log: every way of clearing the log renews the id and the cursor, and no two stores ever share one', async () => {
    const seen = new Set<string>();
    const note = async (): Promise<string> => {
      const id = (await getRepo().getSyncState()).deviceId;
      expect(seen.has(id)).toBe(false);
      seen.add(id);
      return id;
    };
    await note(); // the guest store

    await signIn(U); // a new session: the claimed store gets a new id
    const signedIn = await note();
    await playLesson(0, day1);
    await afterDebounce();
    expect(accounts.server(U).requests.at(-1)!.deviceId).toBe(signedIn);

    await signOut({ removeLocal: true }); // "sign out and remove from this device"
    await note();
    expect(await getRepo().getSyncState()).toMatchObject({ cursor: null });

    await playLesson(0, day1);
    await store().resetProgress(); // the plain reset of a guest
    await note();

    await signIn(V, true); // the primary store was reset (a guest store): V claims it, with yet another id
    await note();
    await signOut();
    await signIn(W); // owned by V: W gets a store of its own, a fresh database with its own id
    const wDevice = await note();
    expect(activeStoreId()).toBe(storeIdOf(W));
    await playLesson(0, day1);
    await afterDebounce();
    expect(accounts.server(W).requests.at(-1)!.deviceId).toBe(wDevice);

    await signOut({ removeLocal: true }); // an account store emptied: it starts over under a new id as well
    expect(seen.has((await repoOfStore(storeIdOf(W)).getSyncState()).deviceId)).toBe(false);
    expect(activeStoreId()).toBe('primary');
  });

  it('the first sync after a reset carries the new id and no cursor', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();
    const server = accounts.server(U);
    const lastBefore = server.requests.at(-1)!;

    await signOut({ removeLocal: true });
    await signIn(U);

    const first: SyncRequest = server.requests.find((r, i) => i > server.requests.indexOf(lastBefore))!;
    expect(first.deviceId).not.toBe(lastBefore.deviceId);
    expect(first.cursor).toBeNull();
    expect(store().totalXp).toBe(15); // pulled back, although the server had stored the events from the old id
  });
});

describe('reset progress', () => {
  it('while signed in keeps the learner the owner of the store (the account has the progress and brings it back)', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();

    await store().resetProgress();

    expect(store().totalXp).toBe(0);
    expect(await getRepo().countEvents()).toBe(0);
    expect(store().accountOwner).toBe(U);
    expect(await getAccountOwner(getRepo())).toBe(U);
    expect(syncingAs()).toBe(U);

    await store().syncNow('manual');
    expect(store().totalXp).toBe(15); // "it comes back with the next sync"
  });

  it('while a sync is on the wire: its late answer is dropped, and the account history comes back (DATA-01)', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await afterDebounce();
    const server = accounts.server(U);
    let answer!: () => void;
    const hung: SyncTransport = { sync: (req) => new Promise((resolve) => (answer = () => resolve(server.sync(req)))) };
    setSyncTransport(hung);
    const syncing = store().syncNow('manual');
    await vi.advanceTimersByTimeAsync(0);
    expect(store().syncStatus).toBe('syncing');
    setSyncTransport(accounts.transport); // the next requests go through normally

    await store().resetProgress();
    answer(); // the old request's answer arrives now, for a log that is gone
    await syncing;
    await settle();

    expect((await getRepo().getSyncState()).cursor).not.toBeNull();
    expect(store().totalXp).toBe(15); // pulled back from the account: the reset store did not inherit the old cursor
    expect(syncingAs()).toBe(U);
  });

  it('as a guest leaves a guest store', async () => {
    await playLesson(0, day1);
    await store().resetProgress();
    expect(store().accountOwner).toBeNull();
    expect(await getAccountOwner(getRepo())).toBeNull();
  });
});

describe('before "sign out and remove" (DATA-02)', () => {
  /** A transport that answers 429 (with `retryAfterMs`) to its first `n` requests, then works. */
  const pacedFor = (n: number, retryAfterMs: number): SyncTransport => ({
    sync: async (req, ctx) => {
      if (n-- > 0) throw new SyncTransportError('rate_limited', 'rate_limited', retryAfterMs);
      return accounts.transport.sync(req, ctx);
    },
  });

  it('sends everything, waiting out a 429 that ends before the deadline', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await playLesson(1, day1);
    setSyncTransport(pacedFor(1, 1_000));

    const flushing = store().flushUnsynced(6_000);
    await vi.advanceTimersByTimeAsync(1_500);

    expect(await flushing).toBe(0);
    expect(accounts.server(U).stored).toHaveLength(2);
    expect(store().unsyncedCount).toBe(0);
  });

  it('is not stopped by the pause of an earlier 429 (the learner is waiting)', async () => {
    await signIn(U);
    await playLesson(0, day1);
    setSyncTransport(pacedFor(1, 60_000));
    await store().syncNow('session'); // 429: the runtime pauses for a minute
    expect(await store().syncNow('session')).toBeUndefined(); // ordinary triggers wait

    expect(await store().flushUnsynced(6_000)).toBe(0);
    expect(accounts.server(U).stored).toHaveLength(1);
  });

  it('says how much is left when it cannot send: offline, or a 429 longer than the deadline', async () => {
    await signIn(U);
    await playLesson(0, day1);
    await playLesson(1, day1);
    setSyncTransport({ sync: async () => Promise.reject(new SyncTransportError('offline')) });
    expect(await store().flushUnsynced(6_000)).toBe(2);
    expect(store().unsyncedCount).toBe(2);

    setSyncTransport(pacedFor(5, 30_000));
    expect(await store().flushUnsynced(6_000)).toBe(2);
    expect(accounts.server(U).stored).toHaveLength(0);
  });
});

describe('events the server refused (DATA-04)', () => {
  it('are counted for the account screen until the learner has seen the note, and a new refusal shows again', async () => {
    await signIn(U);
    await getRepo().appendEvent(session(9001, '2026-10-05T09:00:00.000Z', { xp: 60, stepId: undefined, completedStep: false })); // over the server's cap
    await store().syncNow('manual');
    expect(store().rejectedCount).toBe(1);
    expect(store().unsyncedCount).toBe(0); // never sent again: the server would refuse it again

    await store().acknowledgeRejected();
    expect(store().rejectedCount).toBe(0);
    await store().refreshUnsynced();
    expect(store().rejectedCount).toBe(0);

    await getRepo().appendEvent(session(9002, '2026-10-05T09:05:00.000Z', { xp: 60, stepId: undefined, completedStep: false }));
    await store().syncNow('manual');
    expect(store().rejectedCount).toBe(1);
  });
});

describe('the unsynced count', () => {
  it('counts what the server has not acknowledged yet', async () => {
    await playLesson(0, day1);
    await store().refreshUnsynced();
    expect(store().unsyncedCount).toBe(1);

    await signIn(U);
    expect(store().unsyncedCount).toBe(0);
  });
});
