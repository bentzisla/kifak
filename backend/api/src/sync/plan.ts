import { MAX_SESSIONS_PER_DAY } from "@app/sync-protocol";
import { MAX_EVENT_BYTES_PER_USER, MAX_EVENTS_PER_USER } from "./limits";
import type { Candidate, Rejection } from "./screen";

export type PlanInput = {
  candidates: readonly Candidate[];
  /** Candidate ids that already exist and belong to THIS user (a re-push: counts as accepted, nothing to write). */
  ownIds: ReadonlySet<string>;
  /** Candidate ids that exist under ANOTHER user. Never accepted: the event is not this user's to claim. */
  foreignIds: ReadonlySet<string>;
  /** Stored sessions per local day for this user, for the days in the push. */
  sessionsPerDay: ReadonlyMap<string, number>;
  /** What the user already stores (user_stats counters). */
  stored: { eventCount: number; eventBytes: number };
};

export type Plan = {
  toInsert: Candidate[];
  /** Re-pushed events the server already holds. */
  duplicates: string[];
  rejected: Rejection[];
};

/**
 * Decides, for every screened candidate, whether it is a duplicate, a conflict, over a limit, or new.
 * Pure: the database reads happen before and the writes after. Candidates are handled in push order, and a
 * duplicate never counts against a limit (re-sending 40 stored sessions must not be answered with
 * `too_many_sessions`), while new sessions count together with those stored and those earlier in the same push.
 */
export function planInserts(input: PlanInput): Plan {
  const perDay = new Map(input.sessionsPerDay);
  const plan: Plan = { toInsert: [], duplicates: [], rejected: [] };
  let count = input.stored.eventCount;
  let bytes = input.stored.eventBytes;

  for (const c of input.candidates) {
    if (input.foreignIds.has(c.id)) {
      plan.rejected.push({ id: c.id, reason: "id_conflict" });
      continue;
    }
    if (input.ownIds.has(c.id)) {
      plan.duplicates.push(c.id);
      continue;
    }
    if (count + 1 > MAX_EVENTS_PER_USER || bytes + c.bytes > MAX_EVENT_BYTES_PER_USER) {
      plan.rejected.push({ id: c.id, reason: "quota_exceeded" });
      continue;
    }
    if (c.type === "session" && c.localDay !== null) {
      const used = perDay.get(c.localDay) ?? 0;
      if (used >= MAX_SESSIONS_PER_DAY) {
        plan.rejected.push({ id: c.id, reason: "too_many_sessions" });
        continue;
      }
      perDay.set(c.localDay, used + 1);
    }
    count += 1;
    bytes += c.bytes;
    plan.toInsert.push(c);
  }
  return plan;
}
