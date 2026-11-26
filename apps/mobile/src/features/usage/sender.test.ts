import { UsageBatch } from '@app/sync-protocol';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { ProgressRepo } from '@/data/types';
import { configureUsage, loadUsageLog, noteUsage, saveUsageConsent } from '@/data/usage';

import { accountConfigured, readAccountConfig } from '../account/config';
import { usageEndpoint } from './endpoint';
import { createUsageSender, USAGE_TIMEOUT_MS, type UsageFetch, type UsageSenderOptions } from './sender';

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

const lesson = { type: 'lesson' as const, lessonId: 'u03.l2', firstTryShare: 0.8, activeSeconds: 300, latencies: [{ kind: 'tile_build' as const, ms: 8000, firstTryCorrect: true }], skipped: { speak: 1 } };

async function setup(over: Partial<UsageSenderOptions> = {}, status = 204) {
  configureUsage({ available: true });
  const repo = fakeRepo();
  await noteUsage(repo, '2026-11-21', lesson, true);
  await noteUsage(repo, '2026-11-22', { type: 'review' }, false);
  const calls: { url: string; init: Parameters<UsageFetch>[1] }[] = [];
  let today = '2026-11-22';
  const sender = createUsageSender({
    endpoint: 'https://api.test/v1/usage',
    appVersion: '1.10.65',
    platform: 'android',
    contentSchemaVersion: 8,
    dev: false,
    fetch: async (url, init) => {
      calls.push({ url, init });
      return { status };
    },
    today: () => today,
    repo: () => repo,
    ...over,
  });
  return { repo, calls, sender, setToday: (d: string) => (today = d) };
}

afterEach(() => {
  configureUsage({ available: false });
  vi.useRealTimers();
});

describe('usage sender', () => {
  it('sends the finished days once, as a valid batch with no token and no cookies, and forgets them', async () => {
    const { repo, calls, sender } = await setup();
    expect(await sender.sendDue()).toBe('sent');
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe('https://api.test/v1/usage');
    expect(calls[0]!.init.method).toBe('POST');
    expect(calls[0]!.init.headers).toEqual({ 'content-type': 'application/json' });
    expect(calls[0]!.init.credentials).toBe('omit');
    const body = UsageBatch.parse(JSON.parse(calls[0]!.init.body));
    expect(body).toMatchObject({ appVersion: '1.10.65', platform: 'android', contentSchemaVersion: 8 });
    expect(body.analyticsId).toMatch(/^[0-9a-f]{32}$/);
    // Today (the 22nd) is not over, so it stays on the device.
    expect(body.days).toEqual([
      {
        day: '2026-11-21',
        lessons: [{ lessonId: 'u03.l2', completed: true, firstTryShare: 0.8, activeSeconds: 300 }],
        kinds: [{ kind: 'speak', count: 0, skipped: 1 }, { kind: 'tile_build', count: 1, medianSeconds: 8, skipped: 0 }],
        lessonsDone: 1,
        reviews: 0,
        goalMet: true,
      },
    ]);
    expect(Object.keys(await loadUsageLog(repo))).toEqual(['2026-11-22']);
  });

  it('tries at most once per local day in one run, and again the next day', async () => {
    const { calls, sender, setToday } = await setup();
    expect(await sender.sendDue()).toBe('sent');
    expect(await sender.sendDue()).toBe('skipped');
    setToday('2026-11-23');
    expect(await sender.sendDue()).toBe('sent');
    expect(calls).toHaveLength(2);
    expect(UsageBatch.parse(JSON.parse(calls[1]!.init.body)).days.map((d) => d.day)).toEqual(['2026-11-22']);
    setToday('2026-11-24');
    expect(await sender.sendDue()).toBe('nothing');
    expect(calls).toHaveLength(2);
  });

  it('keeps the days when the request fails, and drops a batch the server calls malformed', async () => {
    const failing = await setup({}, 503);
    expect(await failing.sender.sendDue()).toBe('failed');
    expect(Object.keys(await loadUsageLog(failing.repo))).toEqual(['2026-11-21', '2026-11-22']);

    const offline = await setup({ fetch: async () => Promise.reject(new Error('offline')) });
    expect(await offline.sender.sendDue()).toBe('failed');
    expect(Object.keys(await loadUsageLog(offline.repo))).toEqual(['2026-11-21', '2026-11-22']);

    const refused = await setup({}, 400);
    expect(await refused.sender.sendDue()).toBe('dropped');
    expect(Object.keys(await loadUsageLog(refused.repo))).toEqual(['2026-11-22']);
  });

  it('gives up after the timeout and keeps the days', async () => {
    vi.useFakeTimers();
    const { repo, sender } = await setup({ fetch: () => new Promise(() => undefined) });
    const done = sender.sendDue();
    await vi.advanceTimersByTimeAsync(USAGE_TIMEOUT_MS + 1);
    expect(await done).toBe('failed');
    expect(Object.keys(await loadUsageLog(repo))).toContain('2026-11-21');
  });

  it('sends nothing with the switch off, in a dev build, or without a backend', async () => {
    const off = await setup();
    await saveUsageConsent(off.repo, false);
    expect(await off.sender.sendDue()).toBe('nothing');
    expect(off.calls).toHaveLength(0);

    const dev = await setup({ dev: true });
    expect(dev.sender.available()).toBe(false);
    expect(await dev.sender.sendDue()).toBe('off');
    expect(dev.calls).toHaveLength(0);

    const noBackend = await setup({ endpoint: null });
    expect(noBackend.sender.available()).toBe(false);
    expect(await noBackend.sender.sendDue()).toBe('off');
    expect(noBackend.calls).toHaveLength(0);
  });

  it('drops a batch that would not pass the wire schema instead of sending it', async () => {
    const { repo, calls, sender } = await setup({ appVersion: 'dev build' });
    expect(await sender.sendDue()).toBe('dropped');
    expect(calls).toHaveLength(0);
    expect(Object.keys(await loadUsageLog(repo))).toEqual(['2026-11-22']);
  });
});

describe('usageEndpoint', () => {
  it('native: the API origin; web: the same origin, only when the app is served by the Worker', () => {
    expect(usageEndpoint(readAccountConfig({ apiBaseUrl: 'https://api.example.com/' }, 'android'))).toBe('https://api.example.com/v1/usage');
    expect(usageEndpoint(readAccountConfig({}, 'android'))).toBeNull();
    const web = readAccountConfig({ googleWebClientId: 'x.apps.googleusercontent.com' }, 'web');
    expect(accountConfigured(web)).toBe(true);
    expect(usageEndpoint(web)).toBe('/v1/usage');
    expect(usageEndpoint(readAccountConfig({}, 'web'))).toBeNull();
  });
});
