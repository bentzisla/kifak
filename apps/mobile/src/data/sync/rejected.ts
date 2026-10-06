/*
 * Events the server rejected for good (`rejected[]` of POST /v1/sync: invalid, xp over the limit, too many sessions a
 * day, id taken, ...). The repo has no "rejected" flag, so a rejected event is marked synced (it is never listed as
 * unsynced again, so never re-sent) and its id and reason are kept here, in the device-local key/value store, for
 * diagnostics. The list is capped: the newest `MAX_REJECTED_KEPT` entries stay.
 */
import type { ProgressRepo } from '../types';

export const REJECTED_KEY = 'sync_rejected';
export const MAX_REJECTED_KEPT = 100;

export type RejectedEvent = { id: string; reason: string; at: string };

function isRejectedEvent(v: unknown): v is RejectedEvent {
  const e = v as Partial<RejectedEvent> | null;
  return typeof e?.id === 'string' && typeof e.reason === 'string' && typeof e.at === 'string';
}

/** The kept rejections, oldest first. Unreadable data counts as none. */
export async function loadRejectedEvents(repo: Pick<ProgressRepo, 'getKv'>): Promise<RejectedEvent[]> {
  try {
    const parsed: unknown = JSON.parse((await repo.getKv(REJECTED_KEY)) ?? '[]');
    return Array.isArray(parsed) ? parsed.filter(isRejectedEvent) : [];
  } catch {
    return [];
  }
}

/** Adds rejections to the list (an id that is already there is not added twice) and keeps the newest `MAX_REJECTED_KEPT`. */
export async function recordRejectedEvents(
  repo: Pick<ProgressRepo, 'getKv' | 'setKv'>,
  entries: readonly { id: string; reason: string }[],
  now: Date,
): Promise<void> {
  if (entries.length === 0) return;
  const kept = await loadRejectedEvents(repo);
  const known = new Set(kept.map((e) => e.id));
  for (const { id, reason } of entries) {
    if (known.has(id)) continue;
    known.add(id);
    kept.push({ id, reason, at: now.toISOString() });
  }
  await repo.setKv(REJECTED_KEY, JSON.stringify(kept.slice(-MAX_REJECTED_KEPT)));
}
