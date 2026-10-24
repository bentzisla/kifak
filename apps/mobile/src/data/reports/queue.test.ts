import type { ProblemReport } from '@app/sync-protocol';
import { describe, expect, it, vi } from 'vitest';

import { createIdGenerator } from '../ids';
import { createReportQueue, MAX_QUEUED_REPORTS, REPORT_QUEUE_KEY, ReportTransportError, type ReportTransport } from './queue';
import { createMemoryReportShots } from './shots';

const nextId = createIdGenerator((n) => new Uint8Array(n).fill(7));
const report = (over: Partial<ProblemReport> = {}): ProblemReport => ({
  id: nextId(),
  source: 'screen',
  reason: 'display',
  at: '2026-10-10T10:00:00.000Z',
  appVersion: '1.5.2',
  platform: 'android',
  ...over,
});

function memoryKv() {
  const rows = new Map<string, string>();
  return {
    rows,
    getKv: async (k: string) => rows.get(k) ?? null,
    setKv: async (k: string, v: string) => void rows.set(k, v),
  };
}

const newQueue = () => {
  const kv = memoryKv();
  return createReportQueue(() => kv);
};

const failWith = (kind: ReportTransportError['kind'], retryAfterMs?: number): ReportTransport => ({
  send: async () => {
    throw new ReportTransportError(kind, retryAfterMs);
  },
});
const recording = () => {
  const sent: string[] = [];
  const transport: ReportTransport = { send: async (r) => void sent.push(r.id) };
  return { sent, transport };
};

describe('the problem report queue', () => {
  it('keeps what is enqueued, oldest first, in the store kv', async () => {
    const kv = memoryKv();
    const q = createReportQueue(() => kv);
    const a = report();
    const b = report();
    await q.enqueue('u1', a);
    await q.enqueue('u1', b);

    expect((await q.list('u1')).map((r) => r.id)).toEqual([a.id, b.id]);
    expect(kv.rows.has(REPORT_QUEUE_KEY)).toBe(true);
  });

  it('enqueues the same id once', async () => {
    const q = newQueue();
    const a = report();
    await q.enqueue('u1', a);
    await q.enqueue('u1', a);
    expect(await q.list('u1')).toHaveLength(1);
  });

  it('keeps at most 20: the oldest is dropped', async () => {
    const q = newQueue();
    const all = Array.from({ length: MAX_QUEUED_REPORTS + 3 }, () => report());
    for (const r of all) await q.enqueue('u1', r);

    const kept = (await q.list('u1')).map((r) => r.id);
    expect(kept).toHaveLength(MAX_QUEUED_REPORTS);
    expect(kept[0]).toBe(all[3]!.id);
    expect(kept.at(-1)).toBe(all.at(-1)!.id);
  });

  it('belongs to one account: another account sees nothing and starts over', async () => {
    const q = newQueue();
    await q.enqueue('u1', report());
    expect(await q.list('u2')).toEqual([]);

    const mine = report();
    await q.enqueue('u2', mine);
    expect((await q.list('u2')).map((r) => r.id)).toEqual([mine.id]);
    expect(await q.list('u1')).toEqual([]);
  });

  it('ignores a damaged value in the kv', async () => {
    const kv = memoryKv();
    kv.rows.set(REPORT_QUEUE_KEY, '{not json');
    const q = createReportQueue(() => kv);
    expect(await q.list('u1')).toEqual([]);
    const a = report();
    await q.enqueue('u1', a);
    expect((await q.list('u1')).map((r) => r.id)).toEqual([a.id]);
  });

  it('drops stored entries that are not valid reports', async () => {
    const kv = memoryKv();
    kv.rows.set(REPORT_QUEUE_KEY, JSON.stringify({ userId: 'u1', reports: [{ id: 'nope' }, report()] }));
    const q = createReportQueue(() => kv);
    expect(await q.list('u1')).toHaveLength(1);
  });

  it('follows the active store: each call asks for the kv again', async () => {
    const first = memoryKv();
    const second = memoryKv();
    let active = first;
    const q = createReportQueue(() => active);
    await q.enqueue('u1', report());
    active = second;
    expect(await q.list('u1')).toEqual([]);
  });

  it('clear forgets everything', async () => {
    const q = newQueue();
    await q.enqueue('u1', report());
    await q.clear();
    expect(await q.list('u1')).toEqual([]);
  });

  it('does not lose a report enqueued while another is being enqueued', async () => {
    const q = newQueue();
    const rs = Array.from({ length: 5 }, () => report());
    await Promise.all(rs.map((r) => q.enqueue('u1', r)));
    expect((await q.list('u1')).map((r) => r.id).sort()).toEqual(rs.map((r) => r.id).sort());
  });
});

describe('flush', () => {
  const NOW = 1_000_000;

  it('sends oldest first and removes what the server accepted (200)', async () => {
    const q = newQueue();
    const a = report();
    const b = report();
    await q.enqueue('u1', a);
    await q.enqueue('u1', b);
    const { sent, transport } = recording();

    const result = await q.flush('u1', transport, NOW);

    expect(sent).toEqual([a.id, b.id]);
    expect(result.sent).toEqual([a.id, b.id]);
    expect(await q.list('u1')).toEqual([]);
  });

  it('removes a report the server will never accept (400 / 413) and goes on with the next', async () => {
    const q = newQueue();
    const bad = report();
    const good = report();
    await q.enqueue('u1', bad);
    await q.enqueue('u1', good);
    const log = vi.fn();
    const sent: string[] = [];
    const transport: ReportTransport = {
      send: async (r) => {
        if (r.id === bad.id) throw new ReportTransportError('rejected');
        sent.push(r.id);
      },
    };

    const result = await q.flush('u1', transport, NOW, log);

    expect(result.dropped).toEqual([bad.id]);
    expect(sent).toEqual([good.id]);
    expect(await q.list('u1')).toEqual([]);
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(log.mock.calls)).not.toContain('note');
  });

  it.each(['offline', 'unauthorized', 'not_found', 'error'] as const)('keeps everything on %s and stops at the first failure', async (kind) => {
    const q = newQueue();
    await q.enqueue('u1', report());
    await q.enqueue('u1', report());
    const send = vi.fn(async () => {
      throw new ReportTransportError(kind);
    });

    const result = await q.flush('u1', { send }, NOW);

    expect(send).toHaveBeenCalledTimes(1);
    expect(result.sent).toEqual([]);
    expect(result.kept).toBe(2);
    expect(await q.list('u1')).toHaveLength(2);
  });

  it('keeps everything on 429 and sends nothing more until Retry-After has passed', async () => {
    const q = newQueue();
    await q.enqueue('u1', report());
    const send = vi.fn(async () => {
      throw new ReportTransportError('rate_limited', 30_000);
    });
    await q.flush('u1', { send }, NOW);
    expect(await q.list('u1')).toHaveLength(1);

    await q.flush('u1', { send }, NOW + 10_000);
    expect(send).toHaveBeenCalledTimes(1); // still waiting

    const { sent, transport } = recording();
    await q.flush('u1', transport, NOW + 30_000);
    expect(sent).toHaveLength(1);
    expect(await q.list('u1')).toEqual([]);
  });

  it('waits one minute after a 429 without a usable Retry-After', async () => {
    const q = newQueue();
    await q.enqueue('u1', report());
    await q.flush('u1', failWith('rate_limited'), NOW);
    const { sent, transport } = recording();
    await q.flush('u1', transport, NOW + 59_000);
    expect(sent).toEqual([]);
    await q.flush('u1', transport, NOW + 60_000);
    expect(sent).toHaveLength(1);
  });

  it('never sends the reports of another account', async () => {
    const q = newQueue();
    await q.enqueue('u1', report());
    const { sent, transport } = recording();
    await q.flush('u2', transport, NOW);
    expect(sent).toEqual([]);
  });

  it('keeps a report that arrives while a flush runs, and sends it with the next flush', async () => {
    const q = newQueue();
    const a = report();
    await q.enqueue('u1', a);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    let entered!: () => void;
    const inside = new Promise<void>((r) => (entered = r));
    const sent: string[] = [];
    const transport: ReportTransport = {
      send: async (r) => {
        entered();
        await gate;
        sent.push(r.id);
      },
    };
    const running = q.flush('u1', transport, NOW);
    await inside;
    const b = report();
    await q.enqueue('u1', b);
    release();
    await running;
    expect(sent).toEqual([a.id]);
    expect((await q.list('u1')).map((r) => r.id)).toEqual([b.id]);
    await q.flush('u1', transport, NOW);
    expect(sent).toEqual([a.id, b.id]);
  });

  it('two flushes at once send each report once', async () => {
    const q = newQueue();
    await q.enqueue('u1', report());
    const { sent, transport } = recording();
    await Promise.all([q.flush('u1', transport, NOW), q.flush('u1', transport, NOW)]);
    expect(sent).toHaveLength(1);
  });
});

describe('screenshots in the queue (ADR 0011 §4a)', () => {
  const NOW = 1_000_000;
  const SHOT = '/9j/4AAQSkZJRgABAQ==';
  const setup = () => {
    const kv = memoryKv();
    const shots = createMemoryReportShots();
    return { kv, shots, q: createReportQueue(() => kv, shots) };
  };
  const capturing = () => {
    const bodies: ProblemReport[] = [];
    const transport: ReportTransport = { send: async (r) => void bodies.push(r) };
    return { bodies, transport };
  };

  it('keeps the screenshot beside the queue, never in the kv value, and sends it with the report', async () => {
    const { kv, shots, q } = setup();
    const a = report();
    await q.enqueue('u1', a, SHOT);
    expect(kv.rows.get(REPORT_QUEUE_KEY)).not.toContain(SHOT);
    expect(await shots.load('u1', a.id)).toBe(SHOT);

    const { bodies, transport } = capturing();
    await q.flush('u1', transport, NOW);
    expect(bodies).toEqual([{ ...a, screenshot: SHOT }]);
    expect(await shots.load('u1', a.id)).toBeNull(); // deleted after a successful send
    expect(shots.size()).toBe(0);
  });

  it('never stores a screenshot that came inside the report object', async () => {
    const { kv, q } = setup();
    await q.enqueue('u1', report({ screenshot: SHOT }));
    expect(kv.rows.get(REPORT_QUEUE_KEY)).not.toContain(SHOT);
  });

  it('sends a report without a screenshot as before', async () => {
    const { q } = setup();
    const a = report();
    await q.enqueue('u1', a);
    const { bodies, transport } = capturing();
    await q.flush('u1', transport, NOW);
    expect(bodies).toEqual([a]);
  });

  it('keeps the screenshot while the report waits (offline), and sends both later', async () => {
    const { shots, q } = setup();
    const a = report();
    await q.enqueue('u1', a, SHOT);
    await q.flush('u1', failWith('offline'), NOW);
    expect(await shots.load('u1', a.id)).toBe(SHOT);
    const { bodies, transport } = capturing();
    await q.flush('u1', transport, NOW);
    expect(bodies[0]?.screenshot).toBe(SHOT);
  });

  it('a refused screenshot (400 / 413, e.g. a Worker from before screenshots) is dropped and the report sent at once without it', async () => {
    const { shots, q } = setup();
    const a = report();
    await q.enqueue('u1', a, SHOT);
    const bodies: ProblemReport[] = [];
    const log = vi.fn();
    const transport: ReportTransport = {
      send: async (r) => {
        bodies.push(r);
        if (r.screenshot !== undefined) throw new ReportTransportError('rejected');
      },
    };
    const result = await q.flush('u1', transport, NOW, log);
    expect(bodies).toEqual([{ ...a, screenshot: SHOT }, a]);
    expect(result.sent).toEqual([a.id]);
    expect(result.dropped).toEqual([]);
    expect(shots.size()).toBe(0);
    expect(JSON.stringify(log.mock.calls)).not.toContain(SHOT);
  });

  it('drops a report the server refuses even without its screenshot, and its screenshot with it', async () => {
    const { shots, q } = setup();
    const a = report();
    await q.enqueue('u1', a, SHOT);
    const result = await q.flush('u1', failWith('rejected'), NOW, vi.fn());
    expect(result.dropped).toEqual([a.id]);
    expect(shots.size()).toBe(0);
  });

  it('deletes the screenshot of the oldest report when the queue overflows', async () => {
    const { shots, q } = setup();
    const first = report();
    await q.enqueue('u1', first, SHOT);
    for (let i = 0; i < MAX_QUEUED_REPORTS; i++) await q.enqueue('u1', report());
    expect((await q.list('u1')).map((r) => r.id)).not.toContain(first.id);
    expect(await shots.load('u1', first.id)).toBeNull();
  });

  it('clear (sign-out) deletes every screenshot of that account, and only that account', async () => {
    const { shots, q } = setup();
    await shots.save('u2', 'other-report', SHOT);
    await q.enqueue('u1', report(), SHOT);
    await q.enqueue('u1', report(), SHOT);
    await q.clear();
    expect(shots.size()).toBe(1);
    expect(await shots.load('u2', 'other-report')).toBe(SHOT);
  });

  it('prunes screenshots no queued report names (left by a crash) at every flush', async () => {
    const { shots, q } = setup();
    const a = report();
    await q.enqueue('u1', a, SHOT);
    await shots.save('u1', 'orphan', SHOT);
    await q.flush('u1', failWith('offline'), NOW);
    expect(await shots.load('u1', 'orphan')).toBeNull();
    expect(await shots.load('u1', a.id)).toBe(SHOT);
  });

  it('a storage that fails only costs the screenshot: the report is queued and sent without it', async () => {
    const kv = memoryKv();
    const broken = { ...createMemoryReportShots(), save: async () => false, load: async () => null };
    const q = createReportQueue(() => kv, broken);
    const a = report();
    await q.enqueue('u1', a, SHOT);
    const { bodies, transport } = capturing();
    await q.flush('u1', transport, NOW);
    expect(bodies).toEqual([a]);
  });
});
