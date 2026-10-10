import type { ProblemReport } from '@app/sync-protocol';
import { beforeEach, describe, expect, it } from 'vitest';

import { newId } from '../ids';
import { configureStores } from '../stores';
import type { ProgressRepo } from '../types';
import { ReportTransportError, type ReportTransport } from './queue';
import { clearReports, enqueueReport, flushReports, resetReportRuntime, setReportTransport, setReportUser } from './runtime';

const report = (): ProblemReport => ({
  id: newId(),
  source: 'screen',
  reason: 'stuck',
  at: '2026-10-10T10:00:00.000Z',
  appVersion: '1.5.2',
  platform: 'ios',
});

let rows: Map<string, string>;
beforeEach(() => {
  rows = new Map();
  configureStores({
    createPrimary: () =>
      ({
        getKv: async (k: string) => rows.get(k) ?? null,
        setKv: async (k: string, v: string) => void rows.set(k, v),
      }) as unknown as ProgressRepo,
  });
  resetReportRuntime();
});

const accepting = () => {
  const sent: string[] = [];
  const transport: ReportTransport = { send: async (r) => void sent.push(r.id) };
  return { sent, transport };
};

describe('problem report runtime', () => {
  it('sends a report right after it is made, once signed in and with a transport', async () => {
    const { sent, transport } = accepting();
    setReportTransport(transport);
    setReportUser('u1');
    const r = report();

    expect(await enqueueReport('u1', r)).toEqual({ delivered: true });
    expect(sent).toEqual([r.id]);
  });

  it('keeps the report when the network is down, and sends it with the next flush', async () => {
    let up = false;
    const sent: string[] = [];
    setReportTransport({
      send: async (r) => {
        if (!up) throw new ReportTransportError('offline');
        sent.push(r.id);
      },
    });
    setReportUser('u1');
    const r = report();

    expect(await enqueueReport('u1', r)).toEqual({ delivered: false });
    up = true;
    expect((await flushReports()).sent).toEqual([r.id]);
    expect(sent).toEqual([r.id]);
  });

  it('only queues while the device syncs as nobody, and sends once it does', async () => {
    const { sent, transport } = accepting();
    setReportTransport(transport);
    const r = report();

    expect(await enqueueReport('u1', r)).toEqual({ delivered: false });
    expect(sent).toEqual([]);

    setReportUser('u1');
    await flushReports();
    expect(sent).toEqual([r.id]);
  });

  it('sends nothing without a transport', async () => {
    setReportUser('u1');
    expect(await enqueueReport('u1', report())).toEqual({ delivered: false });
  });

  it('clearReports drops what is queued', async () => {
    const { sent, transport } = accepting();
    setReportTransport(transport);
    await enqueueReport('u1', report());
    await clearReports();
    setReportUser('u1');
    await flushReports();
    expect(sent).toEqual([]);
  });
});
