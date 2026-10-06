import { dayDiff } from "@app/core";
import { SyncEvent } from "@app/sync-protocol";
import { utf8Length } from "../lib/crypto";
import { EARLIEST_EVENT_MS, MAX_EVENT_PAYLOAD_BYTES, MAX_FUTURE_SKEW_MS, MAX_LOCAL_DAY_DRIFT_DAYS } from "./limits";

export type Rejection = { id: string; reason: string };

/** A pushed event that passed every check that needs no database. */
export type Candidate = {
  id: string;
  type: SyncEvent["type"];
  /** The validated event re-serialised from the parsed object: unknown keys were stripped by the schema. */
  payload: string;
  bytes: number;
  createdAt: string;
  /** Sessions only. */
  localDay: string | null;
  xp: number | null;
};

/** The event's id when it has a plausible one (rejections echo it so the client can mark that event done). */
function idOf(raw: unknown): string {
  if (typeof raw !== "object" || raw === null || !("id" in raw)) return "";
  return typeof raw.id === "string" && raw.id.length <= 64 ? raw.id : "";
}

/** Zod issue paths hold keys from the client's own JSON, bounded here and never any value. */
const reasonFor = (path: PropertyKey[]): string =>
  `invalid_event${path.length ? `: ${path.map(String).join(".")}` : ""}`.slice(0, 120);

/**
 * Per-event checks that need no database: the event schema, then the clock rules, then the size of the stored form. Invalid events are rejected
 * one by one, never failing the batch. A repeated id inside one push keeps its first copy. The user is not
 * involved here at all: nothing in an event can name another account.
 */
export function screenPush(raw: readonly unknown[], nowMs: number): { candidates: Candidate[]; rejected: Rejection[] } {
  const candidates: Candidate[] = [];
  const rejected: Rejection[] = [];
  const seen = new Set<string>();

  for (const item of raw) {
    const parsed = SyncEvent.safeParse(item);
    if (!parsed.success) {
      rejected.push({ id: idOf(item), reason: reasonFor(parsed.error.issues[0]?.path ?? []) });
      continue;
    }
    const e = parsed.data;
    if (seen.has(e.id)) continue;
    seen.add(e.id);

    const created = Date.parse(e.createdAt);
    const reason = (r: string) => rejected.push({ id: e.id, reason: r });
    if (created > nowMs + MAX_FUTURE_SKEW_MS) {
      reason("created_in_future");
      continue;
    }
    if (created < EARLIEST_EVENT_MS) {
      reason("created_too_old");
      continue;
    }
    // A prefs event with a far-future updatedAt would beat every later edit in the last-writer-wins merge.
    if (e.type === "prefs" && Date.parse(e.updatedAt) > nowMs + MAX_FUTURE_SKEW_MS) {
      reason("updated_in_future");
      continue;
    }
    if (e.type === "session") {
      const createdDay = new Date(created).toISOString().slice(0, 10);
      if (Math.abs(dayDiff(createdDay, e.localDay)) > MAX_LOCAL_DAY_DRIFT_DAYS) {
        reason("bad_local_day");
        continue;
      }
    }

    // The size of what would be stored, after the schema stripped unknown keys: a valid event can still be huge
    // (300 reviews with 100-character ids), and every stored byte counts against the user's and the database's quota.
    const payload = JSON.stringify(e);
    const bytes = utf8Length(payload);
    if (bytes > MAX_EVENT_PAYLOAD_BYTES[e.type]) {
      reason("event_too_large");
      continue;
    }
    candidates.push({
      id: e.id,
      type: e.type,
      payload,
      bytes,
      createdAt: e.createdAt,
      localDay: e.type === "session" ? e.localDay : null,
      xp: e.type === "session" ? e.xp : null,
    });
  }
  return { candidates, rejected };
}
