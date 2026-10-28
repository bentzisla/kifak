/*
 * The sync engine (ADR 0007 §3, plan WP A-11): flushes the local outbox of unsynced events to POST /v1/sync, applies
 * what the server sends back, and rebuilds the caches when another device's events arrived. Transport-agnostic (the
 * HTTP client with auth is injected), and platform-free: it only talks to `ProgressRepo`, so the tests run it on both
 * repos. The clock comes in as `now`; nothing here reads it.
 *
 * One `syncNow` is a loop of rounds. A round is: read the sync state and the oldest unsynced events, ONE request, then
 * ONE `repo.transaction` that applies the answer (marks events synced or rejected, appends pulled events, stores the
 * cursor). The cursor therefore never moves without the events it covers, and a failed request changes nothing. After
 * the last round the caches are rebuilt from the log if pulled events made them stale (see `STALE_KEY`).
 */
import type { SyncEvent } from '@app/core';
import {
  SYNC_SCHEMA_VERSION,
  MAX_PUSH_EVENTS,
  SyncEvent as SyncEventSchema,
  SyncResponse as SyncResponseSchema,
  UserStats as UserStatsSchema,
  type ClientStats,
  type UserStats,
} from '@app/sync-protocol';

import type { ProgressRepo } from '../types';
import { hasChanges, rebuildCaches, STALE_KEY, type CacheChanges, type ImportanceLexicon } from './rebuild';
import { recordRejectedEvents } from './rejected';
import { SyncTransportError, type SyncTransport, type TransportFailureKind } from './transport';
import { addUnparsed, loadUnparsedEvents, saveUnparsedEvents } from './unparsed';

/** Requests per `syncNow` at most: bounds the work of one call (50 events and 500 pulled events per round). */
export const DEFAULT_MAX_ROUNDS = 20;
/** Events per request. The Worker has 10 ms of CPU per request on the free tier, so a few dozen at most. */
export const DEFAULT_MAX_PUSH_PER_REQUEST = 50;
/** Serialized size of the pushed events per request; the Worker refuses bodies over 1 MB. */
export const DEFAULT_MAX_PUSH_BYTES = 600_000;

/**
 * `ok`, or why the run stopped early. `rate_limited` is not a failure: the Worker answers 429 beyond 10 syncs a minute per
 * account, so a big backlog (up to `DEFAULT_MAX_ROUNDS` requests in one call) can hit it. The run stops there, keeps what
 * its earlier rounds applied, and `retryAfterMs` says when to call again.
 */
export type SyncStatus = 'ok' | TransportFailureKind;

export type SyncInput = {
  repo: ProgressRepo;
  transport: SyncTransport;
  /** The moment of this sync: stored as `lastSyncAt`. */
  now: Date;
  /** Importance tiers of the items, for replaying cards with their own scheduler. */
  lexicon: ImportanceLexicon;
  /** Display-only numbers for the friends view, sent with every request (`computeClientStats`). */
  clientStats: ClientStats;
  /** Events per request, 1..200. Default 50. */
  maxPushPerRequest?: number;
  /** Serialized size per request. Default 600,000. A single event bigger than that is still sent alone. */
  maxPushBytes?: number;
  /** Requests per call. Default 20. */
  maxRounds?: number;
  /**
   * The app's version (`expo.version`). Pulled events this app cannot read are kept with it (`./unparsed`) and read again
   * by the first run of another version. Without it they are read again on every run.
   */
  appVersion?: string;
  /** Reads one pulled event; null when this app cannot. Default: the protocol schema. Tests pass a "newer app" here. */
  parseEvent?: (raw: unknown) => SyncEvent | null;
};

export type SyncReport = {
  /** `ok`, or why the run stopped early. Whatever earlier rounds applied stays applied. */
  status: SyncStatus;
  /** Requests made. */
  rounds: number;
  /** Pushed events the server accepted (now marked synced). */
  accepted: number;
  /** Pushed events the server rejected for good (marked synced, id and reason kept: `loadRejectedEvents`). */
  rejected: number;
  /** Events the server sent that this device did not have yet (appended to the log). */
  pulled: number;
  /**
   * Pulled events the protocol schema did not accept. The cursor still moves past them, but each one that looks like an
   * event (an object with an id) is kept raw and read again after an app update (`./unparsed`).
   */
  skipped: number;
  /** Kept events (see `skipped`) that this app could read now and appended to the log. */
  recovered: number;
  /** Nothing is left to push and the server has nothing more to send. False after an early stop or `maxRounds`. */
  complete: boolean;
  /** What the cache rebuild wrote; null when none ran. */
  rebuilt: CacheChanges | null;
  /** The store should re-read: events were pulled, or a cache changed. */
  changed: boolean;
  /** The server's numbers of the last answer (display only). */
  stats?: UserStats;
  /** Why a local failure ended the run (status `error`). Never contains event data. */
  message?: string;
  /** Status `rate_limited`: how long the server asked to wait (its `Retry-After`), or null when it did not say. */
  retryAfterMs?: number | null;
};

/** The unsynced events of the next request: oldest first, at most `maxEvents`, and about `maxBytes` (never none). */
async function nextBatch(repo: ProgressRepo, maxEvents: number, maxBytes: number): Promise<SyncEvent[]> {
  const batch: SyncEvent[] = [];
  let bytes = 0;
  for (const event of await repo.listEvents({ unsyncedOnly: true, limit: maxEvents })) {
    const size = JSON.stringify(event).length;
    if (batch.length > 0 && bytes + size > maxBytes) break;
    batch.push(event);
    bytes += size;
  }
  return batch;
}

/** The part of the response the engine relies on, checked at runtime: the transport is not trusted to have validated it. */
const ResponseCore = SyncResponseSchema.omit({ pull: true, stats: true });

function parseResponse(raw: unknown):
  | { ok: true; accepted: Set<string>; rejected: { id: string; reason: string }[]; pull: unknown[]; cursor: string; hasMore: boolean; stats?: UserStats }
  | { ok: false } {
  const core = ResponseCore.safeParse(raw);
  const pull = (raw as { pull?: unknown } | null)?.pull;
  if (!core.success || !Array.isArray(pull)) return { ok: false };
  const stats = UserStatsSchema.safeParse((raw as { stats?: unknown }).stats);
  return {
    ok: true,
    accepted: new Set(core.data.accepted),
    rejected: core.data.rejected,
    pull,
    cursor: core.data.cursor,
    hasMore: core.data.hasMore,
    ...(stats.success ? { stats: stats.data } : {}),
  };
}

const failureKind = (e: unknown): TransportFailureKind => (e instanceof SyncTransportError ? e.kind : 'error');

function schemaParse(raw: unknown): SyncEvent | null {
  const parsed = SyncEventSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

/** The store was reset or renewed while a request was on the wire: its answer belongs to the log that is gone. */
class SyncStateChanged extends Error {
  constructor() {
    super('the sync state changed while the request was on the wire');
  }
}

/**
 * Reads the kept unreadable events again (`./unparsed`) when this is another app version than the one that kept them:
 * the readable ones join the log (synced: they came from the server). A list that overflowed instead forgets the
 * cursor, so the next request pulls the whole history again. Returns how many events were new.
 */
async function rereadUnparsed(repo: ProgressRepo, parse: (raw: unknown) => SyncEvent | null, appVersion: string | null): Promise<number> {
  const kept = await loadUnparsedEvents(repo);
  if (kept.events.length === 0 && !kept.overflow) return 0;
  if (appVersion !== null && kept.appVersion === appVersion) return 0; // the same app that could not read them
  return repo.transaction(async () => {
    if (kept.overflow && appVersion !== null) {
      await repo.setSyncState({ cursor: null });
      await saveUnparsedEvents(repo, { appVersion, overflow: false, events: [] });
      return 0;
    }
    const readable: SyncEvent[] = [];
    const still: typeof kept.events = [];
    for (const e of kept.events) {
      const event = parse(e.raw);
      if (event) readable.push(event);
      else still.push(e);
    }
    const added = await repo.appendEvents(readable);
    await repo.markSynced(readable.map((e) => e.id));
    if (added > 0) await repo.setKv(STALE_KEY, '1');
    await saveUnparsedEvents(repo, { appVersion, overflow: kept.overflow, events: still });
    return added;
  });
}

async function run(input: SyncInput): Promise<SyncReport> {
  const { repo, transport, now } = input;
  const maxEvents = Math.min(MAX_PUSH_EVENTS, Math.max(1, Math.trunc(input.maxPushPerRequest ?? DEFAULT_MAX_PUSH_PER_REQUEST)));
  const maxBytes = input.maxPushBytes ?? DEFAULT_MAX_PUSH_BYTES;
  const maxRounds = Math.max(1, Math.trunc(input.maxRounds ?? DEFAULT_MAX_ROUNDS));
  const parse = input.parseEvent ?? schemaParse;
  const appVersion = input.appVersion ?? null;
  const report: SyncReport = { status: 'ok', rounds: 0, accepted: 0, rejected: 0, pulled: 0, skipped: 0, recovered: 0, complete: false, rebuilt: null, changed: false };

  try {
    report.recovered = await rereadUnparsed(repo, parse, appVersion);
    for (let round = 0; round < maxRounds; round++) {
      const { deviceId, cursor } = await repo.getSyncState();
      const push = await nextBatch(repo, maxEvents, maxBytes);

      let raw: unknown;
      report.rounds += 1;
      try {
        raw = await transport.sync({ deviceId, schemaVersion: SYNC_SCHEMA_VERSION, cursor, push, clientStats: input.clientStats });
      } catch (e) {
        report.status = failureKind(e);
        // Stop at the first 429, whatever rounds are left: more requests would only be refused again (and count against the minute).
        if (report.status === 'rate_limited') report.retryAfterMs = e instanceof SyncTransportError ? e.retryAfterMs : null;
        return await finish(input, report);
      }
      const answer = parseResponse(raw);
      if (!answer.ok) {
        report.status = 'error';
        return await finish(input, report);
      }

      // Only what this request carried can be settled by its answer.
      const pushed = new Set(push.map((e) => e.id));
      const accepted = push.filter((e) => answer.accepted.has(e.id)).map((e) => e.id);
      const rejected = answer.rejected.filter((r) => pushed.has(r.id));
      // Pulled events are untrusted: keep the valid ones (as the schema returns them, unknown keys dropped). The others
      // are kept raw for a newer app (`./unparsed`).
      const pulled: SyncEvent[] = [];
      const unreadable: unknown[] = [];
      for (const item of answer.pull) {
        const event = parse(item);
        if (event) pulled.push(event);
        else unreadable.push(item);
      }
      report.skipped += unreadable.length;

      const appended = await repo.transaction(async () => {
        // The answer is for the log the request was built from. A reset or a new device id meanwhile (another
        // caller, while the request was on the wire) makes it someone else's: storing its cursor would skip, for
        // good, everything the server holds before it (audit DATA-01).
        const live = await repo.getSyncState();
        if (live.deviceId !== deviceId || live.cursor !== cursor) throw new SyncStateChanged();
        const added = await repo.appendEvents(pulled);
        // Everything the server holds is synced: what it accepted or rejected, and what it sent (this includes our own
        // events from an earlier request whose answer got lost, which are still unsynced here).
        await repo.markSynced([...accepted, ...rejected.map((r) => r.id), ...pulled.map((e) => e.id)]);
        await recordRejectedEvents(repo, rejected, now);
        if (unreadable.length > 0) {
          const kept = await loadUnparsedEvents(repo);
          addUnparsed(kept, unreadable, appVersion);
          await saveUnparsedEvents(repo, kept);
        }
        // Events this device did not have: the caches no longer match the log (set here, so a crash cannot lose it).
        if (added > 0) await repo.setKv(STALE_KEY, '1');
        await repo.setSyncState({ cursor: answer.cursor, lastSyncAt: now.toISOString() });
        return added;
      });

      report.accepted += accepted.length;
      report.rejected += rejected.length;
      report.pulled += appended;
      if (answer.stats) report.stats = answer.stats;

      const unsyncedLeft = (await repo.listEvents({ unsyncedOnly: true, limit: 1 })).length > 0;
      report.complete = !answer.hasMore && !unsyncedLeft;
      // Keep going while there is more to do AND this round got somewhere (a server that settles nothing would loop).
      const progressed = accepted.length + rejected.length + pulled.length > 0 || answer.cursor !== cursor;
      if (report.complete || !progressed) break;
    }
  } catch (e) {
    // A local failure (the transaction rolled back): nothing of this round changed.
    report.status = 'error';
    report.complete = false;
    report.message = e instanceof Error ? e.message : String(e);
  }
  return await finish(input, report);
}

/** The end of every run, however it ended: rebuild the caches if pulled events (now or in an earlier run) made them stale. */
async function finish(input: SyncInput, report: SyncReport): Promise<SyncReport> {
  try {
    if ((await input.repo.getKv(STALE_KEY)) === '1') report.rebuilt = await rebuildCaches(input.repo, { lexicon: input.lexicon });
  } catch (e) {
    // The flag stays set (the transaction rolled back), so the next sync tries again.
    if (report.status === 'ok') report.status = 'error';
    report.complete = false;
    report.message ??= e instanceof Error ? e.message : String(e);
  }
  report.changed = report.pulled + report.recovered > 0 || (report.rebuilt !== null && hasChanges(report.rebuilt));
  return report;
}

/** One sync at a time per repo: a call made while another runs waits for it, then runs (it sees what the first left). */
const queues = new WeakMap<ProgressRepo, Promise<unknown>>();

/**
 * Pushes the unsynced events and pulls what other devices wrote, until both are done (or a failure, or `maxRounds`).
 * Never rejects: every failure is a `status` of the report. Safe to call from every trigger (app open, after a
 * finished session, network back, pull-to-refresh); calls on the same repo are queued, never overlapped.
 *
 *  - `offline` / `error`: the request failed or the answer was unusable. Nothing of that round changed; events stay
 *    unsynced and are sent again (the server takes an id it already has again and changes nothing).
 *  - `unauthorized`: the caller refreshes the tokens and calls again.
 *  - `upgrade_required`: this app is too old for the server; the caller stops syncing until it is updated.
 *  - `rate_limited`: the server answered 429. The run ends there (no more requests this call) and `retryAfterMs` says how
 *    long to wait; the caller calls again then and the sync continues from the first unsynced event.
 */
export function syncNow(input: SyncInput): Promise<SyncReport> {
  const result = (queues.get(input.repo) ?? Promise.resolve()).then(() => run(input));
  queues.set(input.repo, result.catch(() => undefined));
  return result;
}
