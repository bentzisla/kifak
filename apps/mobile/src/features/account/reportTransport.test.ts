import type { ProblemReport } from '@app/sync-protocol';
import { describe, expect, it } from 'vitest';

import { ReportTransportError } from '@/data/reports/queue';

import { createApiClient } from './api';
import { KEYS } from './authStorage';
import { createReportTransport, PROBLEM_REPORTS_PATH } from './reportTransport';
import { apiError, authResponse, fakeFetch, memoryStorage, NOW, type FakeReply, type FakeRequest } from './testing/fakes';

const TOKENS = { accessToken: 'access-1', accessTokenExpiresAt: new Date(NOW + 3600_000).toISOString(), refreshToken: 'refresh-1', userId: 'user-1' };
const REPORT: ProblemReport = {
  id: '01a1255e-da55-7707-8707-070707070707',
  source: 'screen',
  reason: 'stuck',
  at: '2026-10-10T10:00:00.000Z',
  appVersion: '1.5.2',
  platform: 'android',
};

async function transportFor(handler: (req: FakeRequest) => FakeReply | Promise<FakeReply>, signedIn = true) {
  const { kv, storage } = memoryStorage(signedIn ? { [KEYS.tokens]: JSON.stringify(TOKENS) } : {});
  const server = fakeFetch(handler);
  const api = createApiClient({ baseUrl: 'https://api.example.com', fetch: server.fetch, storage, now: () => NOW });
  await api.init();
  return { transport: createReportTransport(api), server, kv };
}

const send = async (t: { transport: ReturnType<typeof createReportTransport> }, userId = 'user-1') => {
  try {
    await t.transport.send(REPORT, { userId });
    return 'ok' as const;
  } catch (e) {
    expect(e).toBeInstanceOf(ReportTransportError);
    return e as ReportTransportError;
  }
};

describe('the problem report transport', () => {
  it('POSTs the report to /v1/problem-reports with the access token', async () => {
    const t = await transportFor(() => ({ status: 200, json: { ok: true } }));

    expect(await send(t)).toBe('ok');

    expect(t.server.calls).toEqual([{ method: 'POST', path: PROBLEM_REPORTS_PATH, authorization: 'Bearer access-1', body: REPORT }]);
  });

  it('a duplicate answer is a success', async () => {
    const t = await transportFor(() => ({ status: 200, json: { ok: true, duplicate: true } }));
    expect(await send(t)).toBe('ok');
  });

  it.each<[string, FakeReply, string]>([
    ['400', { status: 400, json: apiError('bad_request') }, 'rejected'],
    ['413', { status: 413, json: apiError('too_large') }, 'rejected'],
    ['404 (a Worker without the route)', { status: 404, json: apiError('not_found') }, 'not_found'],
    ['500', { status: 500, json: apiError('internal_error') }, 'error'],
    ['a 200 that is not the documented body (the web app\'s own page)', { status: 200 }, 'error'],
    ['no network', 'network-error', 'offline'],
  ])('%s is told as %s', async (_name, reply, kind) => {
    const t = await transportFor(() => reply);
    expect(await send(t)).toMatchObject({ kind });
  });

  it('429 is rate_limited and carries the Retry-After; the daily limit is told the same way', async () => {
    const t = await transportFor(() => ({ status: 429, json: apiError('rate_limited'), headers: { 'Retry-After': '12' } }));
    expect(await send(t)).toMatchObject({ kind: 'rate_limited', retryAfterMs: 12_000 });
    expect(t.server.calls).toHaveLength(1);

    const daily = await transportFor(() => ({ status: 429, json: apiError('report_limit') }));
    expect(await send(daily)).toMatchObject({ kind: 'rate_limited', retryAfterMs: null });
  });

  it('a 401 is refreshed once and sent again; one that stays is unauthorized', async () => {
    let posts = 0;
    const refreshed = await transportFor((req) => {
      if (req.path === '/v1/auth/refresh') return { status: 200, json: authResponse(2) };
      return ++posts === 1 ? { status: 401, json: apiError('unauthorized') } : { status: 200, json: { ok: true } };
    });
    expect(await send(refreshed)).toBe('ok');

    const stuck = await transportFor((req) => (req.path === '/v1/auth/refresh' ? { status: 200, json: authResponse(2) } : { status: 401, json: apiError('unauthorized') }));
    expect(await send(stuck)).toMatchObject({ kind: 'unauthorized' });
  });

  it('no session, or another account\'s session, is unauthorized and nothing is sent', async () => {
    const none = await transportFor(() => ({ status: 200, json: { ok: true } }), false);
    expect(await send(none)).toMatchObject({ kind: 'unauthorized' });
    expect(none.server.calls).toHaveLength(0);

    const other = await transportFor(() => ({ status: 200, json: { ok: true } }));
    expect(await send(other, 'user-2')).toMatchObject({ kind: 'unauthorized' });
    expect(other.server.calls).toHaveLength(0);
  });
});
