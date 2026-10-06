import { MAX_SESSIONS_PER_DAY } from "@app/sync-protocol";
import {
  MAX_BASELINES_PER_USER,
  MAX_EVENT_BYTES_PER_USER,
  MAX_EVENTS_PER_USER,
  MAX_NEW_BYTES_PER_USER_PER_DAY,
  MAX_NEW_EVENTS_PER_USER_PER_DAY,
  MAX_PREFS_PER_USER_PER_DAY,
} from "./limits";
import type { Candidate, Rejection } from "./screen";

export type PlanInput = {
  candidates: readonly Candidate[];
  /** Candidate ids that already exist and belong to THIS user (a re-push: counts as accepted, nothing to write). */
  ownIds: ReadonlySet<string>;
  /** Candidate ids that exist under ANOTHER user. Never accepted: the event is not this user's to claim. */
  foreignIds: ReadonlySet<string>;
  /** Stored sessions per local day for this user, for the days in the push. */
  sessionsPerDay: ReadonlyMap<string, number>;
  /** What the user already stores and has added today (the user_stats counters). */
  stored: {
    eventCount: number;
    eventBytes: number;
    baselineCount: number;
    /** The UTC day `insCount`, `insPrefs` and `insBytes` were counted on (null: never). They are zero on any other day. */
    insDay: string | null;
    insCount: number;
    insPrefs: number;
    /** Payload bytes stored on `insDay`. */
    insBytes: number;
  };
  /** The UTC day of this request, YYYY-MM-DD. */
  today: string;
  /** The database is over its size guard: nothing new is stored for anyone until it shrinks. */
  databaseFull: boolean;
};

export type Plan = {
  toInsert: Candidate[];
  /** Re-pushed events the server already holds. */
  duplicates: string[];
  /** Events refused for good. The device marks these done and never sends them again. */
  rejected: Rejection[];
  /**
   * Events that would be stored but for a limit that passes (today's event or byte budget is used up, or the database is
   * over its size guard). They are in neither `accepted` nor `rejected`, so the device keeps them unsynced and sends them again later.
   */
  deferred: string[];
};

/**
 * Decides, for every screened candidate, whether it is a duplicate, a conflict, over a limit, or new.
 * Pure: the database reads happen before and the writes after. Candidates are handled in push order, and a
 * duplicate never counts against a limit (re-sending 40 stored sessions must not be answered with
 * `too_many_sessions`), while new sessions count together with those stored and those earlier in the same push.
 *
 * The limits that never clear for that event (per-user storage, baselines, prefs per day, sessions per local day) come
 * before the ones that pass with time (the daily event and byte budgets, the database size guard): an event that can never be stored
 * is rejected at once instead of being retried for ever behind the others.
 */
export function planInserts(input: PlanInput): Plan {
  const perDay = new Map(input.sessionsPerDay);
  const plan: Plan = { toInsert: [], duplicates: [], rejected: [], deferred: [] };
  const sameDay = input.stored.insDay === input.today;
  let count = input.stored.eventCount;
  let bytes = input.stored.eventBytes;
  let baselines = input.stored.baselineCount;
  let addedToday = sameDay ? input.stored.insCount : 0;
  let prefsToday = sameDay ? input.stored.insPrefs : 0;
  let bytesToday = sameDay ? input.stored.insBytes : 0;

  for (const c of input.candidates) {
    if (input.foreignIds.has(c.id)) {
      plan.rejected.push({ id: c.id, reason: "id_conflict" });
      continue;
    }
    if (input.ownIds.has(c.id)) {
      plan.duplicates.push(c.id);
      continue;
    }
    if (
      count + 1 > MAX_EVENTS_PER_USER ||
      bytes + c.bytes > MAX_EVENT_BYTES_PER_USER ||
      (c.type === "baseline" && baselines >= MAX_BASELINES_PER_USER) ||
      (c.type === "prefs" && prefsToday >= MAX_PREFS_PER_USER_PER_DAY)
    ) {
      plan.rejected.push({ id: c.id, reason: "quota_exceeded" });
      continue;
    }
    const sessionsThatDay = c.type === "session" && c.localDay !== null ? (perDay.get(c.localDay) ?? 0) : 0;
    if (sessionsThatDay >= MAX_SESSIONS_PER_DAY) {
      plan.rejected.push({ id: c.id, reason: "too_many_sessions" });
      continue;
    }
    // Per event, not per batch: an event too big for what is left of today's bytes waits, and a smaller one after it may still fit.
    if (input.databaseFull || addedToday >= MAX_NEW_EVENTS_PER_USER_PER_DAY || bytesToday + c.bytes > MAX_NEW_BYTES_PER_USER_PER_DAY) {
      plan.deferred.push(c.id);
      continue;
    }

    if (c.type === "session" && c.localDay !== null) perDay.set(c.localDay, sessionsThatDay + 1);
    if (c.type === "baseline") baselines += 1;
    if (c.type === "prefs") prefsToday += 1;
    count += 1;
    bytes += c.bytes;
    bytesToday += c.bytes;
    addedToday += 1;
    plan.toInsert.push(c);
  }
  return plan;
}
