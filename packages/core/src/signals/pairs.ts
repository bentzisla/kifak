import type { ItemId } from '@app/content-schema';
import type { MistakeType } from '../engine/mistakes';
import type { LocalDay } from '../progress/localDay';
import { compareIso, compareText, timeOf, uniqueEvents } from '../sync/order';
import type { StepId, SyncEvent } from '../sync/types';

/*
 * Learning signals derived from the event log (ADR 0018 §2-§3), like cards: every device that holds the same events
 * computes the same mistakes and confusion pairs, so they sync with no event type of their own.
 */

/** A pair is active after this many confusions (either direction) ... */
export const PAIR_CONFUSIONS = 2;
/** ... within this many days before now. */
export const PAIR_WINDOW_DAYS = 30;
/** It is retired after a right contrast answer on this many different local days since its last confusion. */
export const PAIR_RETIRE_DAYS = 3;

const DAY_MS = 86_400_000;

/** One classified mistake from the log: a `ReviewEntry.mistake` with where and when it was made. */
export interface MistakeRecord {
  itemId: ItemId;
  type: MistakeType;
  otherItemId?: ItemId;
  /** The review's `at` (ISO). */
  at: string;
  localDay: LocalDay;
  /** The session's step (a lesson, checkpoint, unit test, or the step a section refresh belongs to); absent for a plain review. */
  stepId?: StepId;
}

/** Every classified mistake in the log, oldest first (ties by item id). Entries with an unparseable `at` are left out. */
export function deriveMistakes(events: readonly SyncEvent[]): MistakeRecord[] {
  const out: MistakeRecord[] = [];
  for (const e of uniqueEvents(events)) {
    if (e.type !== 'session') continue;
    for (const r of e.reviews) {
      if (!r.mistake || !Number.isFinite(Date.parse(r.at))) continue;
      out.push({
        itemId: r.itemId,
        type: r.mistake.type,
        ...(r.mistake.otherItemId !== undefined ? { otherItemId: r.mistake.otherItemId } : {}),
        at: r.at,
        localDay: e.localDay,
        ...(e.stepId !== undefined ? { stepId: e.stepId } : {}),
      });
    }
  }
  return out.sort((a, b) => compareIso(a.at, b.at) || compareText(a.itemId, b.itemId));
}

/** An active confusion pair (ADR 0018 §3). `a` < `b` in code-unit order. */
export interface ConfusionPair {
  a: ItemId;
  b: ItemId;
  /** Confusions inside the window. */
  confusions: number;
  /** The latest confusion (ISO). */
  lastAt: string;
}

const pairKey = (x: ItemId, y: ItemId): [ItemId, ItemId] => (compareText(x, y) <= 0 ? [x, y] : [y, x]);

/**
 * The active confusion pairs at `now`: a pair (A, B) confused at least `PAIR_CONFUSIONS` times in the last
 * `PAIR_WINDOW_DAYS` days, in either direction (`ReviewEntry.mistake` of type `confusion` with `otherItemId`), and not
 * retired. It is retired once right contrast answers (`ReviewEntry.contrast`: A asked with B among the options, or the
 * other way round, on a grade other than `again`) were given on `PAIR_RETIRE_DAYS` different local days after its latest
 * confusion; a new confusion starts that count again. Most confusions first, then the latest, then by ids.
 */
export function deriveConfusionPairs(events: readonly SyncEvent[], now: Date): ConfusionPair[] {
  const since = now.getTime() - PAIR_WINDOW_DAYS * DAY_MS;
  const until = now.getTime();
  const confusions = new Map<string, { a: ItemId; b: ItemId; times: string[] }>();
  const contrasts = new Map<string, { at: string; day: LocalDay }[]>();
  for (const e of uniqueEvents(events)) {
    if (e.type !== 'session') continue;
    for (const r of e.reviews) {
      const t = timeOf(r.at);
      if (!Number.isFinite(t) || t > until) continue;
      const other = r.mistake?.type === 'confusion' ? r.mistake.otherItemId : undefined;
      if (other !== undefined && other !== r.itemId) {
        const [a, b] = pairKey(r.itemId, other);
        const k = `${a}\u0000${b}`;
        const entry = confusions.get(k) ?? { a, b, times: [] };
        entry.times.push(r.at);
        confusions.set(k, entry);
      }
      if (r.contrast !== undefined && r.contrast !== r.itemId && r.grade !== 'again') {
        const [a, b] = pairKey(r.itemId, r.contrast);
        const k = `${a}\u0000${b}`;
        const list = contrasts.get(k) ?? [];
        list.push({ at: r.at, day: e.localDay });
        contrasts.set(k, list);
      }
    }
  }
  const out: ConfusionPair[] = [];
  for (const [k, { a, b, times }] of confusions) {
    const recent = times.filter((at) => timeOf(at) >= since).sort(compareIso);
    if (recent.length < PAIR_CONFUSIONS) continue;
    const lastAt = recent[recent.length - 1]!;
    const last = timeOf(lastAt);
    const days = new Set((contrasts.get(k) ?? []).filter((c) => timeOf(c.at) > last).map((c) => c.day));
    if (days.size >= PAIR_RETIRE_DAYS) continue;
    out.push({ a, b, confusions: recent.length, lastAt });
  }
  return out.sort((x, y) => y.confusions - x.confusions || compareIso(y.lastAt, x.lastAt) || compareText(x.a, y.a) || compareText(x.b, y.b));
}

/** Item -> the items it is in an active pair with (for `createSession` opts `contrastPartners` and the review builder). */
export function partnersOf(pairs: readonly ConfusionPair[]): Record<ItemId, ItemId[]> {
  const out: Record<ItemId, ItemId[]> = Object.create(null) as Record<ItemId, ItemId[]>;
  const add = (x: ItemId, y: ItemId) => {
    const list = Object.hasOwn(out, x) ? out[x]! : (out[x] = []);
    if (!list.includes(y)) list.push(y);
  };
  for (const p of pairs) {
    add(p.a, p.b);
    add(p.b, p.a);
  }
  return out;
}
