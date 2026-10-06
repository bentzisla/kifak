import { sortEvents, uniqueEvents } from './order';
import type { SyncEvent } from './types';

/**
 * Set union of two event logs by `id`, sorted by (`createdAt`, `id`).
 *
 * Commutative, associative and idempotent, so two offline devices converge no matter who syncs first or how often.
 * It relies on events being immutable: a repeated id is the same event, so "first occurrence wins" only decides
 * which copy of identical data is kept.
 */
export function mergeEvents(a: readonly SyncEvent[], b: readonly SyncEvent[]): SyncEvent[] {
  return sortEvents(uniqueEvents([...a, ...b]));
}
