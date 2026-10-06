import type { SyncEvent } from './types';

/*
 * Ordering and de-duplication shared by every derivation. Internal: not re-exported from the package.
 * Everything here is a total order, so two devices holding the same events always compute the same result.
 */

/** Code-unit order. `localeCompare` would depend on the device's locale, and ties must break the same way everywhere. */
export function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Epoch ms of an ISO timestamp; -Infinity when it cannot be parsed, so bad data sorts first instead of throwing. */
export function timeOf(iso: string): number {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : Number.NEGATIVE_INFINITY;
}

/** Chronological order; equal instants written differently ("…:00Z" vs "…:00.000Z") fall back to text order. */
export function compareIso(a: string, b: string): number {
  const ta = timeOf(a);
  const tb = timeOf(b);
  return ta < tb ? -1 : ta > tb ? 1 : compareText(a, b);
}

/** Total order on events: (`createdAt`, `id`). */
export function compareEvents(a: SyncEvent, b: SyncEvent): number {
  return compareIso(a.createdAt, b.createdAt) || compareText(a.id, b.id);
}

/** Set union by `id`: the first occurrence wins (events are immutable, so a repeated id is the same event). */
export function uniqueEvents(events: readonly SyncEvent[]): SyncEvent[] {
  const seen = new Map<string, SyncEvent>();
  for (const e of events) if (!seen.has(e.id)) seen.set(e.id, e);
  return [...seen.values()];
}

/** Sorted copy by (`createdAt`, `id`). Parses each timestamp once instead of once per comparison. */
export function sortEvents(events: readonly SyncEvent[]): SyncEvent[] {
  return events
    .map((e) => ({ e, t: timeOf(e.createdAt) }))
    .sort((x, y) => (x.t < y.t ? -1 : x.t > y.t ? 1 : compareEvents(x.e, y.e)))
    .map((x) => x.e);
}

/**
 * Deduplicated and sorted: the canonical input of every `derive*`. Deriving from this makes results independent of
 * the order and of repeats in what the caller passed (and keeps float sums, if any, in one fixed order).
 */
export function canonicalEvents(events: readonly SyncEvent[]): SyncEvent[] {
  return sortEvents(uniqueEvents(events));
}
