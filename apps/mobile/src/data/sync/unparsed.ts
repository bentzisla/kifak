/*
 * Pulled events this app could not read (audit DATA-03). A newer app on another device can write an event this one does
 * not understand yet (a new mistake type, a new session kind): the protocol schema refuses it, but the cursor still has
 * to move past it, or the sync would stall on it forever. So the raw event is kept here, in the device-local key/value
 * store, and read again after the app was updated (a new `appVersion`): whatever the new app understands then joins the
 * log as if it had just been pulled. Nothing is lost for good.
 *
 * The list is bounded (`MAX_UNPARSED_KEPT` events of at most `MAX_UNPARSED_EVENT_BYTES` each). An item that is not an
 * object with an id is junk, never an event, and is not kept. When more arrive than fit, the list is marked `overflow`:
 * the first run of a newer app then forgets the cursor, so the server sends the whole history again (set union by id
 * makes that safe), and every event gets its second chance.
 */
import type { ProgressRepo } from '../types';

export const UNPARSED_KEY = 'sync_unparsed';
export const MAX_UNPARSED_KEPT = 500;
export const MAX_UNPARSED_EVENT_BYTES = 16_000;

export type UnparsedEvents = {
  /** The app version that could not read them (null when the caller did not say). */
  appVersion: string | null;
  /** More arrived than the list keeps: a newer app pulls everything again. */
  overflow: boolean;
  events: { id: string; raw: unknown }[];
};

const empty = (appVersion: string | null): UnparsedEvents => ({ appVersion, overflow: false, events: [] });

/** The kept events. Unreadable data counts as none. */
export async function loadUnparsedEvents(repo: Pick<ProgressRepo, 'getKv'>): Promise<UnparsedEvents> {
  try {
    const parsed = JSON.parse((await repo.getKv(UNPARSED_KEY)) ?? 'null') as Partial<UnparsedEvents> | null;
    if (!parsed || !Array.isArray(parsed.events)) return empty(null);
    return {
      appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : null,
      overflow: parsed.overflow === true,
      events: parsed.events.filter((e): e is { id: string; raw: unknown } => typeof (e as { id?: unknown } | null)?.id === 'string'),
    };
  } catch {
    return empty(null);
  }
}

export async function saveUnparsedEvents(repo: Pick<ProgressRepo, 'setKv'>, kept: UnparsedEvents): Promise<void> {
  await repo.setKv(UNPARSED_KEY, JSON.stringify(kept));
}

/** The id of a raw pulled item worth keeping, or null for junk (not an object, no usable id, too big). */
function keepableId(item: unknown): string | null {
  if (typeof item !== 'object' || item === null || Array.isArray(item)) return null;
  const id = (item as { id?: unknown }).id;
  if (typeof id !== 'string' || id.length === 0 || id.length > 64) return null;
  try {
    if (JSON.stringify(item).length > MAX_UNPARSED_EVENT_BYTES) return null;
  } catch {
    return null;
  }
  return id;
}

/** Adds pulled items the schema refused to `kept` (in place); an id already there is not added twice. */
export function addUnparsed(kept: UnparsedEvents, items: readonly unknown[], appVersion: string | null): void {
  const known = new Set(kept.events.map((e) => e.id));
  for (const raw of items) {
    const id = keepableId(raw);
    if (id === null || known.has(id)) continue;
    if (kept.events.length >= MAX_UNPARSED_KEPT) {
      kept.overflow = true;
      continue;
    }
    known.add(id);
    kept.events.push({ id, raw });
  }
  kept.appVersion = appVersion;
}
