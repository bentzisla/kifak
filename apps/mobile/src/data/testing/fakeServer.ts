/*
 * Test helper (not a test file): an in-memory stand-in for the Worker's POST /v1/sync, with the semantics of
 * backend/api/README.md "Sync semantics" for ONE account:
 *  - an event is stored once per id, in arrival order with a growing `seq`; a re-push is accepted again and changes nothing;
 *  - each pushed event is checked with the shared schema (`SyncEvent`): xp over 50, a bad day, ... is rejected as
 *    `invalid_event: <field>` and the rest of the batch still goes through;
 *  - the pull is the events with `seq` after the cursor, never the ids pushed in the same request, one page at a time;
 *    `cursor` is the last returned seq (the input cursor when nothing is returned), `hasMore` says there are more pages.
 * Plus switches to make a request fail, to lose an answer after the server applied it, to inject odd events, and to
 * answer 429 beyond N requests a "minute" (`rateLimit`, `newWindow`: the test says when the minute is over).
 */
import { SyncEvent as SyncEventSchema, type SyncRequest, type SyncResponse } from '@app/sync-protocol';

import { SyncTransportError, type SyncContext, type SyncTransport } from '../sync/transport';

export class FakeServer implements SyncTransport {
  /** Stored events in seq order (seq = index + 1). */
  readonly stored: { seq: number; id: string; event: unknown }[] = [];
  /** Every request, as it arrived (deep copies). */
  readonly requests: SyncRequest[] = [];
  /** The context of every request (who it said it was for), in the same order as `requests`. */
  readonly contexts: (SyncContext | undefined)[] = [];
  /** Events per pull page (the real Worker: 500). */
  pageSize = 500;

  private readonly failures: Error[] = [];
  private loseAnswers = 0;
  private extraPull: unknown[] = [];
  private rawAnswer: unknown;
  private limit: { max: number; left: number; retryAfterMs: number | null } | null = null;

  /** The next request fails with `error` instead of being handled. */
  failNext(error: Error = new SyncTransportError('offline')): void {
    this.failures.push(error);
  }

  /** The next request is handled (the server stores the events) but its answer never arrives. */
  loseNextAnswer(): void {
    this.loseAnswers += 1;
  }

  /** The next answer also carries these items in `pull`, whatever they are. */
  injectIntoNextPull(...items: unknown[]): void {
    this.extraPull.push(...items);
  }

  /** The next request is answered with exactly this body. */
  answerNextWith(body: unknown): void {
    this.rawAnswer = body;
  }

  /**
   * At most `max` requests are handled per window; the next ones are refused with a 429 (kind `rate_limited`, carrying
   * `retryAfterMs`) and store nothing, like the Worker beyond 10 syncs a minute. A request that is refused still counts in
   * `requests`. `newWindow()` is "a minute has passed".
   */
  rateLimit(max: number, retryAfterMs: number | null = 60_000): void {
    this.limit = { max, left: max, retryAfterMs };
  }

  /** The rate limit's window is over: `max` requests are allowed again. */
  newWindow(): void {
    if (this.limit) this.limit.left = this.limit.max;
  }

  /** The events the server holds, in seq order. */
  get events(): { id: string; type: string }[] {
    return this.stored.map((s) => s.event as { id: string; type: string });
  }

  async sync(req: SyncRequest, ctx?: SyncContext): Promise<SyncResponse> {
    // What crosses the wire is JSON: neither side can mutate the other's objects.
    this.requests.push(JSON.parse(JSON.stringify(req)) as SyncRequest);
    this.contexts.push(ctx);
    if (this.limit) {
      if (this.limit.left === 0) throw new SyncTransportError('rate_limited', 'rate_limited', this.limit.retryAfterMs);
      this.limit.left -= 1;
    }
    const failure = this.failures.shift();
    if (failure) throw failure;
    if (this.rawAnswer !== undefined) {
      const body = this.rawAnswer;
      this.rawAnswer = undefined;
      return body as SyncResponse;
    }

    const accepted: string[] = [];
    const rejected: { id: string; reason: string }[] = [];
    const pushedIds = new Set<string>();
    for (const raw of JSON.parse(JSON.stringify(req.push)) as unknown[]) {
      const parsed = SyncEventSchema.safeParse(raw);
      if (!parsed.success) {
        const id = (raw as { id?: unknown } | null)?.id;
        rejected.push({ id: typeof id === 'string' ? id : '?', reason: `invalid_event: ${parsed.error.issues[0]?.path.join('.') ?? ''}` });
        continue;
      }
      const event = parsed.data;
      pushedIds.add(event.id);
      if (!this.stored.some((s) => s.id === event.id)) this.stored.push({ seq: this.stored.length + 1, id: event.id, event });
      accepted.push(event.id);
    }

    const after = req.cursor === null ? 0 : Number(req.cursor);
    const fresh = this.stored.filter((s) => s.seq > after && !pushedIds.has(s.id));
    const page = fresh.slice(0, this.pageSize);
    const pull = [...page.map((s) => JSON.parse(JSON.stringify(s.event)) as unknown), ...this.extraPull.splice(0)];
    const last = page[page.length - 1];

    if (this.loseAnswers > 0) {
      this.loseAnswers -= 1;
      throw new SyncTransportError('offline', 'the answer was lost');
    }
    return {
      accepted,
      rejected,
      pull,
      cursor: last ? String(last.seq) : (req.cursor ?? '0'),
      hasMore: fresh.length > page.length,
      stats: {
        totalXp: 0,
        weekXp: 0,
        weekStart: '2026-10-04',
        streakCurrent: 0,
        streakLongest: 0,
        lastActiveDay: null,
        currentStepId: req.clientStats?.currentStepId ?? null,
        learnedItems: req.clientStats?.learnedItems ?? 0,
        strengthenedWeek: req.clientStats?.strengthenedWeek ?? 0,
        updatedAt: '2026-10-05T00:00:00.000Z',
      },
    } as SyncResponse;
  }
}
