import { newCard, review as fsrsReview, type CardJson, type Grade } from '../srs/fsrs';
import { compareIso, compareText, timeOf, uniqueEvents } from './order';
import type { ReviewEntry, SyncEvent } from './types';

/** Applies one grade to a card. Injectable because importance-weighted schedulers (ADR 0008) replace plain FSRS later. */
export type ReviewFn = (card: CardJson, grade: Grade, now: Date) => CardJson;

/** Worst grade first: when two reviews share an instant, any fixed order works as long as every device uses it. */
const GRADE_ORDER: Record<Grade, number> = { again: 0, hard: 1, good: 2, easy: 3 };

function cmpNum(a: number, b: number): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The card of one item after replaying its reviews.
 *
 * - Starts from `baseline.card`, or from `newCard(at of the first review)` when there is no baseline.
 * - Only reviews strictly AFTER `baseline.at` apply: the baseline already contains everything up to then.
 * - Reviews are sorted by (`at`, grade order, latency), so the result does not depend on the order of `reviews`.
 * - Entries with an unparseable `at` or an unknown grade are skipped, so one bad remote event cannot break the replay.
 *
 * Returns `undefined` when there is neither a baseline nor a usable review.
 */
export function replayCard(input: {
  baseline?: { card: CardJson; at: string };
  reviews: readonly ReviewEntry[];
  review?: ReviewFn;
}): CardJson | undefined {
  const apply = input.review ?? fsrsReview;
  const after = input.baseline ? timeOf(input.baseline.at) : Number.NEGATIVE_INFINITY;
  const ordered = input.reviews
    .map((r) => ({ r, t: Date.parse(r.at), latency: r.latencyMs ?? Number.POSITIVE_INFINITY }))
    .filter((x) => Number.isFinite(x.t) && x.t > after && Object.hasOwn(GRADE_ORDER, x.r.grade))
    .sort(
      (x, y) =>
        cmpNum(x.t, y.t) || cmpNum(GRADE_ORDER[x.r.grade], GRADE_ORDER[y.r.grade]) || cmpNum(x.latency, y.latency),
    );
  let card = input.baseline?.card;
  for (const { r, t } of ordered) {
    const now = new Date(t);
    card = apply(card ?? newCard(now), r.grade, now);
  }
  return card;
}

/**
 * FSRS cards of every item, derived from the event log.
 *
 * Per item: the latest baseline that contains it (by baseline `createdAt`, then `id`) plus every session review
 * after that baseline. A baseline is authoritative up to its own `createdAt`: reviews older than the item's latest
 * baseline are assumed to be inside it and are not replayed.
 *
 * `reviewForItem` (e.g. `id => reviewFor(importanceOf(lexicon[id]))`) wins over `review`.
 * With `itemIds`, only those items are computed (replay just the items touched by newly pulled events).
 * Items with neither a baseline nor a review are absent from the result.
 */
export function deriveCards(
  events: readonly SyncEvent[],
  opts: { review?: ReviewFn; reviewForItem?: (itemId: string) => ReviewFn; itemIds?: ReadonlySet<string> } = {},
): Record<string, CardJson> {
  const { itemIds } = opts;
  const wanted = (itemId: string): boolean => !itemIds || itemIds.has(itemId);
  const baselines = new Map<string, { at: string; id: string; card: CardJson }>();
  const reviews = new Map<string, ReviewEntry[]>();

  for (const e of uniqueEvents(events)) {
    if (e.type === 'baseline') {
      for (const [itemId, card] of Object.entries(e.cards)) {
        if (!wanted(itemId)) continue;
        const cur = baselines.get(itemId);
        // Latest (createdAt, id) wins; the max is the same whatever order the baselines arrive in.
        if (!cur || (compareIso(cur.at, e.createdAt) || compareText(cur.id, e.id)) < 0) {
          baselines.set(itemId, { at: e.createdAt, id: e.id, card });
        }
      }
    } else if (e.type === 'session') {
      for (const r of e.reviews) {
        if (!wanted(r.itemId)) continue;
        const list = reviews.get(r.itemId);
        if (list) list.push(r);
        else reviews.set(r.itemId, [r]);
      }
    }
  }

  const ids = [...new Set([...baselines.keys(), ...reviews.keys()])].sort(compareText);
  const entries: [string, CardJson][] = [];
  for (const itemId of ids) {
    const b = baselines.get(itemId);
    const card = replayCard({
      ...(b ? { baseline: { card: b.card, at: b.at } } : {}),
      reviews: reviews.get(itemId) ?? [],
      // Per-item scheduling (importance tiers, ADR 0008 §2) must match what the device did live.
      ...(opts.reviewForItem ? { review: opts.reviewForItem(itemId) } : opts.review ? { review: opts.review } : {}),
    });
    if (card) entries.push([itemId, card]);
  }
  // fromEntries defines own properties, so an item id such as "__proto__" in a remote event stays harmless data.
  return Object.fromEntries(entries);
}
