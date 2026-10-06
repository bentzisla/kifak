import { ClientErrorReport } from '@app/sync-protocol';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { readAccountConfig } from '../account/config';
import { reportEndpoint } from './endpoint';
import { createReporter, describeError, MAX_REPORTS_PER_RUN, REPORT_TIMEOUT_MS, type ReporterOptions, type ReportFetch } from './reporter';

type Call = { url: string; init: Parameters<ReportFetch>[1]; body: ClientErrorReport };

function setup(over: Partial<ReporterOptions> = {}) {
  const calls: Call[] = [];
  const logs: { message: string; report: ClientErrorReport }[] = [];
  const fetch: ReportFetch = async (url, init) => {
    calls.push({ url, init, body: JSON.parse(init.body) });
    return { status: 204 };
  };
  const reporter = createReporter({
    endpoint: 'https://arabic-api.example.workers.dev/v1/client-errors',
    appVersion: '1.2.13',
    platform: 'android',
    dev: false,
    fetch,
    now: () => new Date('2026-10-05T08:30:00.000Z'),
    log: (message, report) => logs.push({ message, report }),
    ...over,
  });
  return { ...reporter, calls, logs };
}

describe('describeError', () => {
  it('reads an Error, a string, an object with a message and anything else', () => {
    const e = new TypeError('x is undefined');
    expect(describeError(e)).toEqual({ name: 'TypeError', message: 'x is undefined', stack: e.stack });
    expect(describeError('boom')).toEqual({ name: 'Error', message: 'boom' });
    expect(describeError({ name: 'InitError', message: 'disk full' })).toEqual({ name: 'InitError', message: 'disk full' });
    expect(describeError({ message: 'm' })).toEqual({ name: 'Error', message: 'm' });
    expect(describeError(42)).toEqual({ name: 'NonError', message: '42' });
    expect(describeError(undefined)).toEqual({ name: 'NonError', message: 'undefined' });
    expect(describeError({ code: 1 })).toEqual({ name: 'NonError', message: '[object Object]' });
  });

  it('survives a value whose properties throw', () => {
    const hostile = new Proxy({}, { get: () => { throw new Error('no'); } });
    expect(describeError(hostile)).toEqual({ name: 'NonError', message: 'unreadable error value' });
    expect(describeError(Object.create(null)).name).toBe('NonError');
  });
});

describe('reporter: what is sent', () => {
  it('POSTs one scrubbed JSON report with no credentials, and it is a valid ClientErrorReport', async () => {
    const r = setup();
    const error = new TypeError('Cannot read properties of undefined');
    error.stack = 'TypeError: Cannot read properties of undefined\n    at Lesson (address at index.android.bundle:1:1583029)';
    await r.report('render', error, { route: '/lesson/u01.l1' });

    expect(r.calls).toHaveLength(1);
    const { url, init, body } = r.calls[0]!;
    expect(url).toBe('https://arabic-api.example.workers.dev/v1/client-errors');
    expect(init.method).toBe('POST');
    expect(init.headers).toEqual({ 'content-type': 'application/json' });
    expect(init.credentials).toBe('omit');
    expect(body).toEqual({
      appVersion: '1.2.13',
      platform: 'android',
      kind: 'render',
      name: 'TypeError',
      message: 'Cannot read properties of undefined',
      stack: error.stack,
      route: '/lesson/u01.l1',
      at: '2026-10-05T08:30:00.000Z',
    });
    expect(ClientErrorReport.safeParse(body).success).toBe(true);
    // No header carries anything but the content type: no Authorization, no device or user header.
    expect(Object.keys(init.headers)).toEqual(['content-type']);
  });

  it('carries only the schema fields, whatever the thrown object has', async () => {
    const r = setup();
    const error = Object.assign(new Error('failed'), { userId: 'user-9f2', email: 'dana@example.com', token: 'tok-secret', deviceId: 'dev-77' });
    await r.report('unhandled', error);
    expect(Object.keys(r.calls[0]!.body).sort()).toEqual(['appVersion', 'at', 'kind', 'message', 'name', 'platform', 'stack']);
    expect(r.calls[0]!.init.body).not.toMatch(/user-9f2|dana|tok-secret|dev-77/);
  });

  it('scrubs the message, the stack and the route before sending', async () => {
    const r = setup();
    const jwt = 'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ1In0.c2lnbmF0dXJl';
    const error = new Error(`sync failed for dana@example.com ${jwt} Bearer abc.def 0501234567 0198f0a2-1b3c-7def-8123-456789abcdef https://x.dev/v1/me?token=zzz`);
    error.stack = `Error: dana@example.com\n    at f (https://x.dev/i/ABCDEFGHJK?code=zzz:1:23456789)`;
    await r.report('promise', error, { route: 'arabicduolingo://add/ABCDEFGHJK?from=sms' });
    const sent = JSON.stringify(r.calls[0]!.body);
    for (const leak of ['dana', 'eyJ', 'abc.def', '0501234567', '0198f0a2', 'zzz', 'ABCDEFGHJK', 'sms']) expect(sent, leak).not.toContain(leak);
    expect(r.calls[0]!.body.route).toBe('/add/:param');
    expect(r.calls[0]!.body.message).toContain('[email]');
    expect(r.calls[0]!.body.stack).toContain(':1:23456789)');
  });

  it('truncates to the schema limits and still sends a valid report', async () => {
    const r = setup({ appVersion: 'v'.repeat(100) });
    const error = new Error('m '.repeat(1000));
    error.name = 'N'.repeat(500);
    error.stack = Array.from({ length: 100 }, (_, i) => `    at fn${i} (file.js:${i}:${i})`).join('\n');
    await r.report('init', error, { route: `/${'a/'.repeat(300)}` });
    const body = r.calls[0]!.body;
    expect(ClientErrorReport.safeParse(body).success).toBe(true);
    expect(body.message.length).toBeLessThanOrEqual(300);
    expect(body.name.length).toBeLessThanOrEqual(80);
    expect(body.appVersion.length).toBeLessThanOrEqual(32);
    expect(body.stack!.split('\n').length).toBeLessThanOrEqual(12);
  });

  it('uses the default route when the caller gives none, and the caller\'s when it does', async () => {
    const r = setup({ defaultRoute: () => '/learn' });
    await r.report('render', new Error('a'));
    await r.report('render', new Error('b'), { route: '/words' });
    expect(r.calls.map((c) => c.body.route)).toEqual(['/learn', '/words']);
    const none = setup();
    await none.report('render', new Error('c'));
    expect('route' in none.calls[0]!.body).toBe(false);
  });
});

describe('reporter: how often', () => {
  it('sends each distinct name + message once', async () => {
    const r = setup();
    for (let i = 0; i < 4; i++) await r.report('render', new Error('same'));
    await r.report('render', new TypeError('same')); // another name
    await r.report('render', new Error('other'));
    expect(r.calls.map((c) => `${c.body.name}:${c.body.message}`)).toEqual(['Error:same', 'TypeError:same', 'Error:other']);
  });

  it('counts messages that differ only in what is scrubbed as the same', async () => {
    const r = setup();
    await r.report('init', new Error('row 0198f0a2-1b3c-7def-8123-456789abcdef failed'));
    await r.report('init', new Error('row 0198f0a2-1b3c-7def-8123-aaaaaaaaaaaa failed'));
    expect(r.calls).toHaveLength(1);
  });

  it('sends at most 5 per app run, even when started together', async () => {
    const r = setup();
    await Promise.all(Array.from({ length: 12 }, (_, i) => r.report('unhandled', new Error(`failure ${i}`))));
    expect(r.calls).toHaveLength(MAX_REPORTS_PER_RUN);
    expect(MAX_REPORTS_PER_RUN).toBe(5);
    await r.report('unhandled', new Error('one more'));
    expect(r.calls).toHaveLength(5);
  });

  it('does not spend the budget on duplicates', async () => {
    const r = setup();
    for (let i = 0; i < 20; i++) await r.report('render', new Error('same'));
    for (let i = 0; i < 4; i++) await r.report('render', new Error(`new ${i}`));
    expect(r.calls).toHaveLength(5);
  });
});

describe('reporter: when nothing is sent', () => {
  it('does nothing without an endpoint (a build with no backend)', async () => {
    const r = setup({ endpoint: null });
    await r.report('render', new Error('x'));
    expect(r.calls).toEqual([]);
    expect(r.logs).toEqual([]);
  });

  it('logs the scrubbed report instead of sending it in a dev build or test, with or without an endpoint', async () => {
    for (const endpoint of ['https://a.example/v1/client-errors', null]) {
      const r = setup({ dev: true, endpoint });
      await r.report('render', new Error('failed for dana@example.com'));
      expect(r.calls, String(endpoint)).toEqual([]);
      expect(r.logs).toHaveLength(1);
      expect(r.logs[0]!.report.message).toBe('failed for [email]');
      expect(r.logs[0]!.message).toContain('not sent');
    }
  });

  it('drops a report the schema would refuse instead of sending it', async () => {
    const r = setup({ now: () => new Date(Number.NaN) });
    await r.report('render', new Error('x'));
    expect(r.calls).toEqual([]);
  });
});

describe('reporter: failures are swallowed', () => {
  it('does not throw or retry when fetch rejects, throws, or the answer is an error', async () => {
    let attempts = 0;
    for (const fetch of [
      async () => { attempts++; throw new Error('offline'); },
      () => { attempts++; throw new Error('sync throw'); },
      async () => { attempts++; return { status: 500 }; },
    ] as ReportFetch[]) {
      const r = setup({ fetch });
      await expect(r.report('render', new Error('x'))).resolves.toBeUndefined();
    }
    expect(attempts).toBe(3);
  });

  it('never throws on a hostile error value', async () => {
    const r = setup();
    const hostile = new Proxy({}, { get: () => { throw new Error('no'); } });
    await expect(r.report('unhandled', hostile)).resolves.toBeUndefined();
  });

  describe('timeout', () => {
    beforeEach(() => vi.useFakeTimers());
    afterEach(() => vi.useRealTimers());

    it('gives up after 5 seconds and aborts the request, even if fetch ignores the signal', async () => {
      let signal: AbortSignal | undefined;
      const r = setup({ fetch: (_url, init) => { signal = init.signal; return new Promise(() => undefined); } });
      let done = false;
      const pending = r.report('render', new Error('slow')).then(() => { done = true; });
      await vi.advanceTimersByTimeAsync(REPORT_TIMEOUT_MS - 1);
      expect(done).toBe(false);
      expect(signal?.aborted).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(done).toBe(true);
      expect(signal?.aborted).toBe(true);
      expect(REPORT_TIMEOUT_MS).toBe(5000);
    });

    it('clears its timer when the answer comes in time', async () => {
      const r = setup();
      await r.report('render', new Error('quick'));
      expect(vi.getTimerCount()).toBe(0);
    });
  });
});

describe('reportEndpoint', () => {
  const extra = { apiBaseUrl: 'https://arabic-api.example.workers.dev/', googleWebClientId: 'web.apps.googleusercontent.com', googleIosClientId: '' };

  it('native: the API origin, nothing else needed', () => {
    for (const os of ['android', 'ios']) {
      expect(reportEndpoint(readAccountConfig(extra, os)), os).toBe('https://arabic-api.example.workers.dev/v1/client-errors');
      expect(reportEndpoint(readAccountConfig({ apiBaseUrl: extra.apiBaseUrl }, os)), os).toBe('https://arabic-api.example.workers.dev/v1/client-errors');
      expect(reportEndpoint(readAccountConfig({ ...extra, apiBaseUrl: '' }, os)), os).toBeNull();
      expect(reportEndpoint(readAccountConfig({ apiBaseUrl: 'not a url' }, os)), os).toBeNull();
    }
    expect(reportEndpoint(readAccountConfig(undefined, 'android'))).toBeNull();
  });

  it('web: the page\'s own origin, only when the account code says the API is there', () => {
    expect(reportEndpoint(readAccountConfig(extra, 'web'))).toBe('/v1/client-errors');
    expect(reportEndpoint(readAccountConfig({ ...extra, googleWebClientId: '' }, 'web'))).toBeNull();
    expect(reportEndpoint(readAccountConfig(undefined, 'web'))).toBeNull();
    // The shipped app.json (no backend): nothing anywhere.
    for (const os of ['android', 'ios', 'web']) {
      expect(reportEndpoint(readAccountConfig({ apiBaseUrl: '', googleWebClientId: '', googleIosClientId: '' }, os)), os).toBeNull();
    }
  });
});
