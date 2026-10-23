import { MAX_PULL_EVENTS, SYNC_SCHEMA_VERSION, SyncRequestEnvelope } from "@app/sync-protocol";
import { and, asc, eq, gt, isNull, ne, or, sql, type AnyColumn, type SQL } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { db, lastSeenDbSize, type Db } from "../db/client";
import { events, userStats } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { overBudget } from "../friends/http";
import { apiError } from "../http";
import { readJson } from "../lib/body";
import type { RateLimiter } from "../lib/rateLimit";
import {
  MAX_DB_BYTES_FOR_EVENTS,
  MAX_SYNC_BODY_BYTES,
  PULL_PAGE_BYTE_BUDGET,
  STREAK_LOOKBACK_DAYS,
  SYNC_REQUESTS_PER_MINUTE,
} from "../sync/limits";
import { readActivity } from "../sync/activity";
import { countsForFriends } from "../sync/counting";
import { planInserts } from "../sync/plan";
import { screenPush } from "../sync/screen";
import { currentWeekStart, deriveStats, toUserStats, type DerivedStats } from "../sync/stats";

/** The decimal string of a seq (what the response's `cursor` carries); null is 0, anything else is a 400. */
function parseCursor(cursor: string | null): number {
  if (cursor === null) return 0;
  if (!/^\d{1,15}$/.test(cursor)) throw new HTTPException(400, { message: "Malformed request." });
  return Number(cursor);
}

/** `value [NOT] IN (SELECT value FROM json_each(?))`: one bound parameter however many values (D1 allows 100 per query). */
const inJson = (column: AnyColumn, values: readonly string[]) =>
  sql`${column} IN (SELECT value FROM json_each(${JSON.stringify(values)}))`;
const notInJson = (column: AnyColumn, values: readonly string[]) =>
  sql`${column} NOT IN (SELECT value FROM json_each(${JSON.stringify(values)}))`;

/**
 * The pull page, with the byte budget applied in SQL. The innermost query is the page of up to MAX_PULL_EVENTS + 1
 * events (the extra one tells `hasMore`) with each payload's size in BYTES (UTF-8, not UTF-16 length); the middle one adds the
 * running total; the outer one keeps the events that START inside the budget (the first always does), so at most the budget plus
 * one event is ever read out of D1 and sent to the Worker, instead of 501 payloads of up to 512 KB each. The loop in the
 * handler then cuts at the exact budget with the same byte counts.
 */
function pullPage(d: Db, userId: string, cursor: number, ownEventsOut: SQL | undefined, pushedIds: readonly string[]) {
  const bytes = sql<number>`length(CAST(${events.payload} AS BLOB))`;
  // The window is computed over the rows in index order as they stream, so the LIMIT of this level stops the scan early.
  const page = d
    .select({
      seq: events.seq,
      payload: events.payload,
      bytes: bytes.as("bytes"),
      total: sql<number>`sum(${bytes}) OVER (ORDER BY ${events.seq})`.as("total"),
    })
    .from(events)
    .where(and(eq(events.userId, userId), gt(events.seq, cursor), ownEventsOut, notInJson(events.id, pushedIds)))
    .orderBy(asc(events.seq))
    .limit(MAX_PULL_EVENTS + 1)
    .as("page");
  return d
    .select({ seq: page.seq, payload: page.payload, bytes: page.bytes })
    .from(page)
    .where(sql`${page.total} - ${page.bytes} < ${PULL_PAGE_BYTE_BUDGET}`)
    .orderBy(asc(page.seq));
}

/** Rows per INSERT statement: 9 bound columns each (`counted` is an SQL literal), so 99 of D1's 100 bound parameters per query. */
const INSERT_ROWS_PER_STATEMENT = 11;

/** POST /v1/sync (ADR 0007 §3): push events, pull what this device has not seen, and get the learner's stats. */
export function syncRoutes(deps: AppDeps, limiter: RateLimiter) {
  const r = new Hono<AppEnv>();

  r.post("/", async (c) => {
    const now = deps.now();
    const nowIso = now.toISOString();
    // The one source of the account: the verified access token. Nothing below reads a user id from the request.
    const userId = c.get("userId");
    // On top of the gate's per-minute budget, and before the body is read: a sync is the one request that can write
    // many rows. The app syncs on app open, after a session and when the network returns, so it retries on its own.
    const limited = overBudget(c, limiter, `sync:${userId}`, SYNC_REQUESTS_PER_MINUTE, 60_000, now.getTime());
    if (limited) return limited;

    const json = await readJson(c, MAX_SYNC_BODY_BYTES);
    // Checked before the rest of the shape so that a newer client, whose body may no longer parse, still gets "upgrade".
    const claimed = typeof json === "object" && json !== null && "schemaVersion" in json ? json.schemaVersion : undefined;
    if (typeof claimed === "number" && Number.isInteger(claimed) && claimed > SYNC_SCHEMA_VERSION) {
      return apiError(c, 409, "upgrade_required", "Update the app to keep syncing.");
    }
    const parsed = SyncRequestEnvelope.safeParse(json);
    if (!parsed.success) return apiError(c, 400, "bad_request", "Malformed request.");
    const req = parsed.data;
    const cursor = parseCursor(req.cursor);

    const { candidates, rejected } = screenPush(req.push, now.getTime());
    const pushedIds = candidates.map((e) => e.id);
    const days = [...new Set(candidates.flatMap((e) => (e.localDay === null ? [] : [e.localDay])))];

    const d = db(c.env);

    // D1 call 1 (one round trip): the stats row, which pushed ids already exist (and whose they are), the stored
    // session count of each pushed day, the pull page and the newest seq of the log. The page is read before the
    // inserts and leaves out the pushed ids, so it never contains this request's own events, and (once the device
    // has a cursor) it leaves out every event this device pushed in an earlier request: the device has them. The
    // filter is in SQL, so the page limit counts only events that are really sent and a long run of the device's own
    // events can never fill a page and stall the cursor. A null cursor (a fresh install, or a reset that kept the
    // device id) means the device holds nothing, so it gets everything, its own earlier events included.
    const ownEventsOut = req.cursor === null ? undefined : or(isNull(events.deviceId), ne(events.deviceId, req.deviceId));
    const [statsRows, existing, dayCounts, pullRows, headRows] = await d.batch([
      d.select().from(userStats).where(eq(userStats.userId, userId)).limit(1),
      d.select({ id: events.id, userId: events.userId }).from(events).where(inJson(events.id, pushedIds)),
      d
        .select({ day: events.localDay, n: sql<number>`count(*)` })
        .from(events)
        // `counted IN (0, 1)`: the per-day cap counts every session, and this lets the index (user_id, counted, local_day, xp) serve it.
        // With no session in the push the constant 0 ends the query before it reads anything (an empty IN list still costs D1 a few reads).
        .where(and(eq(events.userId, userId), days.length > 0 ? sql`${events.counted} IN (0, 1)` : sql`0`, inJson(events.localDay, days)))
        .groupBy(events.localDay),
      pullPage(d, userId, cursor, ownEventsOut, pushedIds),
      // The newest seq of this user's log, read in the same transaction as the page: when the page reaches the end
      // of the log, the cursor jumps to it (one index row), so the events skipped at the tail are not scanned again.
      d.select({ head: sql<number | null>`max(${events.seq})` }).from(events).where(eq(events.userId, userId)),
    ]);
    const stored = statsRows[0];

    // The batch above told D1's size (see db/client.ts); no extra query. Over the guard nothing new is stored.
    const dbSize = lastSeenDbSize();
    const today = nowIso.slice(0, 10);

    const plan = planInserts({
      candidates,
      ownIds: new Set(existing.filter((e) => e.userId === userId).map((e) => e.id)),
      foreignIds: new Set(existing.filter((e) => e.userId !== userId).map((e) => e.id)),
      sessionsPerDay: new Map(dayCounts.flatMap((row) => (row.day === null ? [] : [[row.day, Number(row.n)] as const]))),
      stored: {
        eventCount: stored?.eventCount ?? 0,
        eventBytes: stored?.eventBytes ?? 0,
        baselineCount: stored?.baselineCount ?? 0,
        insDay: stored?.insDay ?? null,
        insCount: stored?.insCount ?? 0,
        insPrefs: stored?.insPrefs ?? 0,
        insBytes: stored?.insBytes ?? 0,
      },
      today,
      databaseFull: dbSize !== undefined && dbSize > MAX_DB_BYTES_FOR_EVENTS,
    });
    const acceptedIds = new Set(plan.duplicates);
    const allRejected = [...rejected, ...plan.rejected];

    // D1 call 2: insert the new events, 11 rows per statement, all statements in one batch (one transaction, so a
    // failure writes nothing). `ON CONFLICT DO NOTHING ... RETURNING id` returns a row only for an event really
    // inserted, so a lost race on the unique id is seen.
    let insertedIds = new Set<string>();
    const statements = [];
    for (let i = 0; i < plan.toInsert.length; i += INSERT_ROWS_PER_STATEMENT) {
      statements.push(
        d
          .insert(events)
          .values(
            plan.toInsert.slice(i, i + INSERT_ROWS_PER_STATEMENT).map((e) => ({
              id: e.id,
              userId,
              deviceId: req.deviceId,
              receivedAt: nowIso,
              counted: countsForFriends(e.localDay, today) ? sql`1` : sql`0`, // a literal: one bound parameter less per row
              type: e.type,
              createdAt: e.createdAt,
              localDay: e.localDay,
              xp: e.xp,
              payload: e.payload,
            })),
          )
          .onConflictDoNothing()
          .returning({ id: events.id }),
      );
    }
    const [firstInsert, ...moreInserts] = statements;
    if (firstInsert) {
      const results = await d.batch([firstInsert, ...moreInserts]);
      insertedIds = new Set(results.flat().map((row) => row.id));
      for (const id of insertedIds) acceptedIds.add(id);

      // An id that was free when we looked but taken by the time we wrote (a concurrent push): ours or someone else's?
      const lost = plan.toInsert.filter((e) => !insertedIds.has(e.id)).map((e) => e.id);
      if (lost.length > 0) {
        const owners = await d.select({ id: events.id, userId: events.userId }).from(events).where(inJson(events.id, lost));
        for (const o of owners) {
          if (o.userId === userId) acceptedIds.add(o.id);
          else allRejected.push({ id: o.id, reason: "id_conflict" });
        }
      }
    }

    const inserted = plan.toInsert.filter((e) => insertedIds.has(e.id));
    // The XP total friends see counts only sessions that count (audit B7); the lifetime counters below count every event.
    const newXp = inserted.reduce((sum, e) => sum + (countsForFriends(e.localDay, today) ? (e.xp ?? 0) : 0), 0);
    const newBytes = inserted.reduce((sum, e) => sum + e.bytes, 0);
    const newPrefs = inserted.filter((e) => e.type === "prefs").length;
    const newBaselines = inserted.filter((e) => e.type === "baseline").length;

    // A re-push of events the server already holds is what a retry looks like after a request that stored the events but
    // failed before (or while) writing the stats row: the retry sees only duplicates, so nothing would ever be added
    // to the counters. The counters (XP, stored events and bytes, baselines) and the streak are therefore recomputed
    // from the log whenever a push contains an event we already had. Exact, idempotent, and only on this rare path.
    const reconcile = plan.duplicates.length > 0;
    const duplicateIds = new Set(plan.duplicates);
    const sessionStored = inserted.some((e) => e.type === "session") || (reconcile && candidates.some((e) => e.type === "session" && duplicateIds.has(e.id)));

    // D1 call 3 (only when a session was inserted or re-pushed): the learner's active days and this week's XP, from the log.
    let derived: DerivedStats | undefined;
    if (sessionStored) {
      const activity = await readActivity(d, userId, STREAK_LOOKBACK_DAYS);
      derived = deriveStats(activity.activeDays, activity.recentDays, stored?.streakLongest ?? 0, now);
    }

    // D1 call 4 (only when something changed): the stats upsert. Counters are incremented IN SQL (`x = x + ?`) so
    // two devices syncing at once cannot overwrite each other's increments; streak and week are recomputed from
    // the event log (a stale write by a racing request is corrected by the next push). The quota counters (stored
    // events and bytes, today's new events and bytes, baselines) ride on this one write, so a push still writes one
    // stats row, and so do the week's and the 30 days' activity masks and the 7 days' sessions and XP (`recent_days`).
    // The daily ones restart in SQL when `ins_day` is not today: SET expressions see the old row, whatever the order.
    const client = req.clientStats;
    const clientChanged =
      client !== undefined &&
      (stored === undefined ||
        stored.learnedItems !== client.learnedItems ||
        stored.strengthenedWeek !== client.strengthenedWeek ||
        stored.currentStepId !== client.currentStepId ||
        (client.completedLessons !== undefined && stored.completedLessons !== client.completedLessons));

    // The counters as the log has them (used instead of the increments on a reconcile). `payload` bytes are UTF-8 bytes.
    const logXp = sql`(SELECT coalesce(sum(xp), 0) FROM events WHERE user_id = ${userId} AND counted = 1)`;
    const logCount = sql`(SELECT count(*) FROM events WHERE user_id = ${userId})`;
    const logBytes = sql`(SELECT coalesce(sum(length(CAST(payload AS BLOB))), 0) FROM events WHERE user_id = ${userId})`;
    const logBaselines = sql`(SELECT count(*) FROM events WHERE user_id = ${userId} AND type = 'baseline')`;

    let statsRow = stored;
    if (inserted.length > 0 || clientChanged || reconcile) {
      const [row] = await d
        .insert(userStats)
        .values({
          userId,
          totalXp: reconcile ? logXp : newXp,
          weekXp: derived?.weekXp ?? 0,
          weekStart: derived?.weekStart ?? currentWeekStart(now),
          streakCurrent: derived?.streakCurrent ?? 0,
          streakLongest: derived?.streakLongest ?? 0,
          lastActiveDay: derived?.lastActiveDay ?? null,
          currentStepId: client?.currentStepId ?? null,
          learnedItems: client?.learnedItems ?? 0,
          strengthenedWeek: client?.strengthenedWeek ?? 0,
          completedLessons: client?.completedLessons ?? 0,
          weekDaysMask: derived?.weekDaysMask ?? 0,
          activityMask: derived?.activityMask ?? 0,
          recentDays: derived ? JSON.stringify(derived.recentDays) : null,
          eventCount: reconcile ? logCount : inserted.length,
          eventBytes: reconcile ? logBytes : newBytes,
          insDay: inserted.length > 0 ? today : null,
          insCount: inserted.length,
          insPrefs: newPrefs,
          insBytes: newBytes,
          baselineCount: reconcile ? logBaselines : newBaselines,
          updatedAt: nowIso,
        })
        .onConflictDoUpdate({
          target: userStats.userId,
          set: {
            updatedAt: nowIso,
            ...(reconcile && { totalXp: logXp, eventCount: logCount, eventBytes: logBytes, baselineCount: logBaselines }),
            ...(inserted.length > 0 && {
              ...(!reconcile && {
                totalXp: sql`${userStats.totalXp} + ${newXp}`,
                eventCount: sql`${userStats.eventCount} + ${inserted.length}`,
                eventBytes: sql`${userStats.eventBytes} + ${newBytes}`,
                baselineCount: sql`${userStats.baselineCount} + ${newBaselines}`,
              }),
              insDay: today,
              insCount: sql`CASE WHEN ${userStats.insDay} = ${today} THEN ${userStats.insCount} + ${inserted.length} ELSE ${inserted.length} END`,
              insPrefs: sql`CASE WHEN ${userStats.insDay} = ${today} THEN ${userStats.insPrefs} + ${newPrefs} ELSE ${newPrefs} END`,
              insBytes: sql`CASE WHEN ${userStats.insDay} = ${today} THEN ${userStats.insBytes} + ${newBytes} ELSE ${newBytes} END`,
            }),
            ...(derived && {
              weekXp: derived.weekXp,
              weekStart: derived.weekStart,
              streakCurrent: derived.streakCurrent,
              streakLongest: sql`MAX(${userStats.streakLongest}, ${derived.streakLongest})`,
              lastActiveDay: derived.lastActiveDay,
              weekDaysMask: derived.weekDaysMask,
              activityMask: derived.activityMask,
              recentDays: JSON.stringify(derived.recentDays),
            }),
            ...(client && {
              currentStepId: client.currentStepId,
              learnedItems: client.learnedItems,
              strengthenedWeek: client.strengthenedWeek,
              // An older client leaves it out: keep the stored value.
              ...(client.completedLessons !== undefined && { completedLessons: client.completedLessons }),
            }),
          },
        })
        .returning();
      statsRow = row;
    }

    // The page: at most MAX_PULL_EVENTS events and PULL_PAGE_BYTE_BUDGET bytes (always at least one event).
    const page: { seq: number; payload: string }[] = [];
    let pageBytes = 0;
    for (const row of pullRows.slice(0, MAX_PULL_EVENTS)) {
      pageBytes += Number(row.bytes);
      if (page.length > 0 && pageBytes > PULL_PAGE_BYTE_BUDGET) break;
      page.push(row);
    }
    const hasMore = pullRows.length > page.length;
    // More to come: continue after the last event sent. The end of the log: everything up to the newest seq seen by the
    // read was either sent or left out on purpose (this device's own events), so the cursor goes there, never back.
    const lastSent = page.length > 0 ? page[page.length - 1]!.seq : cursor;
    const head = Number(headRows[0]?.head ?? 0);
    // A cursor ahead of the newest seq is not one this log ever issued (a restored backup, a lost row): the device would
    // wait for events that never come. Send it back to 0 and say there is more, so its next request pulls the whole log
    // again (its own events are left out of that pull by the device filter, and what it already holds merges as a set).
    const cursorAhead = cursor > head;
    const nextCursor = cursorAhead ? "0" : String(hasMore ? lastSent : Math.max(lastSent, head));

    // Stored payloads are our own validated JSON, so they are spliced into the response as they are: no JSON.parse
    // and re-stringify of up to 500 events on a free-tier Worker with a 10 ms CPU budget.
    const acceptedInOrder = candidates.map((e) => e.id).filter((id) => acceptedIds.has(id));
    const body =
      `{"accepted":${JSON.stringify(acceptedInOrder)},"rejected":${JSON.stringify(allRejected)},` +
      `"pull":[${page.map((p) => p.payload).join(",")}],"cursor":${JSON.stringify(nextCursor)},"hasMore":${hasMore || cursorAhead},` +
      `"stats":${JSON.stringify(toUserStats(statsRow, now))}}`;
    return c.body(body, 200, { "Content-Type": "application/json; charset=UTF-8" });
  });

  return r;
}
