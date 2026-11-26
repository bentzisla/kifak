import { afterEach, describe, expect, it } from 'vitest';

import type { ProgressRepo } from './types';
import {
  ANALYTICS_ID_KEY,
  USAGE_CONSENT_KEY,
  USAGE_LOG_KEY,
  configureUsage,
  forgetUsageDays,
  loadUsageConsent,
  loadUsageLog,
  newAnalyticsId,
  noteUsage,
  parseUsageConsent,
  pendingUsage,
  resetKeepingUsageConsent,
  saveUsageConsent,
} from './usage';

/** The four repo methods the usage data uses, over a Map. */
function fakeRepo() {
  const kv = new Map<string, string>();
  const repo = {
    kv,
    getKv: async (key: string) => kv.get(key) ?? null,
    setKv: async (key: string, value: string) => void kv.set(key, value),
    transaction: async <T>(fn: () => Promise<T> | T) => fn(),
    resetAll: async () => kv.clear(),
  };
  return repo as typeof repo & ProgressRepo;
}

const lesson = { type: 'lesson' as const, lessonId: 'u03.l2', firstTryShare: 0.8, activeSeconds: 300 };
const bytes = (n: number) => Uint8Array.from({ length: n }, (_, i) => i * 17);

afterEach(() => configureUsage({ available: false }));

describe('the usage switch', () => {
  it('is on unless the learner turned it off', async () => {
    expect(parseUsageConsent(null)).toBe(true);
    expect(parseUsageConsent('1')).toBe(true);
    expect(parseUsageConsent('0')).toBe(false);
    const r = fakeRepo();
    expect(await loadUsageConsent(r)).toBe(true);
    await saveUsageConsent(r, false);
    expect(await loadUsageConsent(r)).toBe(false);
  });

  it('off deletes what was noted and the analytics id; on again starts with a new id', async () => {
    configureUsage({ available: true });
    const r = fakeRepo();
    await noteUsage(r, '2026-11-21', lesson, false);
    const first = await pendingUsage(r, '2026-11-22', bytes);
    expect(first?.analyticsId).toMatch(/^[0-9a-f]{32}$/);
    await saveUsageConsent(r, false);
    expect(await loadUsageLog(r)).toEqual({});
    expect(r.kv.get(ANALYTICS_ID_KEY)).toBe('');
    expect(await pendingUsage(r, '2026-11-22')).toBeNull();

    await saveUsageConsent(r, true);
    await noteUsage(r, '2026-11-21', lesson, false);
    const second = await pendingUsage(r, '2026-11-22', (n) => Uint8Array.from({ length: n }, () => 0xab));
    expect(second?.analyticsId).toBe('ab'.repeat(16));
    expect(second?.analyticsId).not.toBe(first?.analyticsId);
  });

  it('survives a reset when it was off, and the log and the id never do', async () => {
    configureUsage({ available: true });
    const off = fakeRepo();
    await saveUsageConsent(off, false);
    off.kv.set('something', 'else');
    await resetKeepingUsageConsent(off);
    expect([...off.kv.entries()]).toEqual([[USAGE_CONSENT_KEY, '0']]);

    const on = fakeRepo();
    await noteUsage(on, '2026-11-21', lesson, false);
    await pendingUsage(on, '2026-11-22');
    await resetKeepingUsageConsent(on);
    expect(on.kv.size).toBe(0);
    expect(await loadUsageConsent(on)).toBe(true);
  });
});

describe('noteUsage', () => {
  it('notes nothing in a build that does not send', async () => {
    const r = fakeRepo();
    await noteUsage(r, '2026-11-21', lesson, false);
    expect(r.kv.size).toBe(0);
  });

  it('notes nothing while the switch is off', async () => {
    configureUsage({ available: true });
    const r = fakeRepo();
    await saveUsageConsent(r, false);
    await noteUsage(r, '2026-11-21', lesson, true);
    await noteUsage(r, '2026-11-21', { type: 'review' }, true);
    expect(await loadUsageLog(r)).toEqual({});
  });

  it('adds to the day, and never rejects when the store fails', async () => {
    configureUsage({ available: true });
    const r = fakeRepo();
    await noteUsage(r, '2026-11-21', lesson, false);
    await noteUsage(r, '2026-11-21', { type: 'left', lessonId: 'u03.l3', leftAt: 4 }, false);
    await noteUsage(r, '2026-11-21', { type: 'review' }, true);
    expect((await loadUsageLog(r))['2026-11-21']).toMatchObject({ lessonsDone: 1, reviews: 1, goalMet: true, lessons: [{ lessonId: 'u03.l2', completed: true }, { lessonId: 'u03.l3', completed: false, leftAt: 4 }] });

    const broken = fakeRepo();
    broken.setKv = async () => {
      throw new Error('disk full');
    };
    await expect(noteUsage(broken, '2026-11-21', lesson, false)).resolves.toBeUndefined();
  });

  it('reads a corrupt log as empty', async () => {
    const r = fakeRepo();
    r.kv.set(USAGE_LOG_KEY, '{not json');
    expect(await loadUsageLog(r)).toEqual({});
  });
});

describe('pendingUsage', () => {
  it('offers only finished days, keeps one id per store, and forgets the days that were delivered', async () => {
    configureUsage({ available: true });
    const r = fakeRepo();
    await noteUsage(r, '2026-11-20', lesson, false);
    await noteUsage(r, '2026-11-21', { type: 'review' }, false);
    await noteUsage(r, '2026-11-22', lesson, false);
    expect(await pendingUsage(r, '2026-11-20')).toBeNull();
    expect(r.kv.has(ANALYTICS_ID_KEY)).toBe(false); // no id is made before there is something to send

    const pending = await pendingUsage(r, '2026-11-22', bytes);
    expect(pending?.days.map((d) => d.day)).toEqual(['2026-11-20', '2026-11-21']);
    expect((await pendingUsage(r, '2026-11-22', () => new Uint8Array(16)))?.analyticsId).toBe(pending?.analyticsId);

    await forgetUsageDays(r, ['2026-11-20', '2026-11-21']);
    expect(await pendingUsage(r, '2026-11-22')).toBeNull();
    expect(Object.keys(await loadUsageLog(r))).toEqual(['2026-11-22']);
  });

  it('the id is 128 random bits as hex, with no time in it', () => {
    expect(newAnalyticsId((n) => new Uint8Array(n))).toBe('0'.repeat(32));
    expect(newAnalyticsId(bytes)).toBe('00112233445566778899aabbccddeeff');
    expect(newAnalyticsId()).toMatch(/^[0-9a-f]{32}$/);
  });
});
