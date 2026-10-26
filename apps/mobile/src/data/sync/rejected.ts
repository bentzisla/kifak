/*
 * Events the server rejected for good (`rejected[]` of POST /v1/sync: invalid, xp over the limit, too many sessions a
 * day, id taken, ...). The repo has no "rejected" flag, so a rejected event is marked synced (it is never listed as
 * unsynced again, so never re-sent: the server would refuse it again) and its id and reason are kept here, in the
 * device-local key/value store. The list is capped: the newest `MAX_REJECTED_KEPT` entries stay.
 *
 * The event stays in this device's log and progress, but the account and the other devices never get it, so the
 * learner is told (audit DATA-04): the account screen shows how many were refused since the learner last saw the note
 * (`countUnseenRejected`), until they dismiss it (`markRejectedSeen`).
 */
import type { ProgressRepo } from '../types';

export const REJECTED_KEY = 'sync_rejected';
export const MAX_REJECTED_KEPT = 100;
/** The ids of the rejections the learner has seen the note about (JSON array). */
export const REJECTED_SEEN_KEY = 'sync_rejected_seen';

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

/** Rejections the learner has not been told about yet (not in the list `markRejectedSeen` kept). */
export async function countUnseenRejected(repo: Pick<ProgressRepo, 'getKv'>): Promise<number> {
  const seen = await loadSeen(repo);
  return (await loadRejectedEvents(repo)).filter((e) => !seen.has(e.id)).length;
}

/** The learner saw the note: the rejections kept so far are not counted again. */
export async function markRejectedSeen(repo: Pick<ProgressRepo, 'getKv' | 'setKv'>): Promise<void> {
  await repo.setKv(REJECTED_SEEN_KEY, JSON.stringify((await loadRejectedEvents(repo)).map((e) => e.id)));
}

async function loadSeen(repo: Pick<ProgressRepo, 'getKv'>): Promise<Set<string>> {
  try {
    const parsed: unknown = JSON.parse((await repo.getKv(REJECTED_SEEN_KEY)) ?? '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}
