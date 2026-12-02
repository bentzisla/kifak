import type { LocalDay } from '../progress/localDay';
import { newCard, review as fsrsReview, type CardJson, type Grade, type GradeContext } from '../srs/fsrs';
import { compareIso, compareText, timeOf, uniqueEvents } from './order';
import type { ReviewEntry, SyncEvent } from './types';

/** Applies one grade to a card. Injectable because importance-weighted schedulers (ADR 0008) replace plain FSRS later. */
export type ReviewFn = (card: CardJson, grade: Grade, now: Date, ctx?: GradeContext) => CardJson;

/**
 * A review to replay: the wire entry plus the local day of the session that wrote it (`SessionEvent.localDay`), and
 * `legacyHard` for a plain `hard` from before decision D10 (`LEGACY_HARD_BEFORE`).
 */
export type DatedReview = ReviewEntry & { day?: LocalDay; legacyHard?: true };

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
 * - Decision D10 (audit SRS-04): a review on the same local `day` as the last review that changed the card is `sameDay`, so
 *   only the first grade of a day counts. The day of a baseline's own last review is not known, so the first review after
 *   a baseline always counts. A `recognitionOnly` entry is passed on (ADR 0019 §3 as amended).
 *
 * Returns `undefined` when there is neither a baseline nor a usable review.
 */
export function replayCard(input: {
  baseline?: { card: CardJson; at: string };
  reviews: readonly DatedReview[];
  review?: ReviewFn;
}): CardJson | undefined {
  const apply = input.review ?? fsrsReview;
  const after = input.baseline ? timeOf(input.baseline.at) : Number.NEGATIVE_INFINITY;
  const ordered = input.reviews
    .map((r) => ({ r, t: Date.parse(r.at), latency: r.latencyMs ?? Number.POSITIVE_INFINITY }))
    .filter((x) => Number.isFinite(x.t) && x.t > after && Object.hasOwn(GRADE_ORDER, x.r.grade))
    .sort(
      (x, y) =>
        cmpNum(x.t, y.t) ||
        cmpNum(GRADE_ORDER[x.r.grade], GRADE_ORDER[y.r.grade]) ||
        cmpNum(x.latency, y.latency) ||
        cmpNum(x.r.recognitionOnly ? 1 : 0, y.r.recognitionOnly ? 1 : 0),
    );
  let card = input.baseline?.card;
  let lastDay: LocalDay | undefined;
  for (const { r, t } of ordered) {
    const now = new Date(t);
    const before = card ?? newCard(now);
    const ctx: GradeContext = {
      ...(r.recognitionOnly ? { recognitionOnly: true } : {}),
      ...(r.day !== undefined && r.day === lastDay ? { sameDay: true } : {}),
      ...(r.legacyHard ? { keepDifficulty: true } : {}),
    };
    card = apply(before, r.grade, now, ctx);
    if (card.last_review !== before.last_review) lastDay = r.day;
  }
  return card;
}

/**
 * Before decision D10 (1.10.31, 2026-11-11) a right answer in a choice or a match was written as a plain `hard`, which raised
 * the card's difficulty every time: Ben's لا got 33 of them (bug hunt 2026-11-29). Such an entry is replayed with the
 * schedule step it had and without its difficulty step (`GradeContext.keepDifficulty`): D10's rule, weak evidence never
 * raises difficulty. (Replayed as `recognitionOnly` instead, it would no longer move a card before its due date, and on Ben's
 * log 36 fewer words were well known.) An entry is from that time when it is older than the log's first `recognitionOnly`
 * entry (the first session of an app with D10), and older than this date in any case (every device had D10 by then).
 */
export const LEGACY_HARD_BEFORE = '2026-11-14T00:00:00.000Z';

/**
 * Lexicon items merged into another: the old id is no longer in the lexicon, and a replay (`deriveCards`) credits its
 * reviews and baselines to the new one. ضغط was taught twice, as `w.daghet` in u12 ("pressure, load") and `w.daght` in u32
 * ("blood pressure"), so one answer graded two cards of the same word (bug hunt 2026-11-29).
 */
export const MERGED_ITEMS: Readonly<Record<string, string>> = { 'w.daght': 'w.daghet' };

/** The id an item's history counts for: its `MERGED_ITEMS` target, else itself. */
export function mergedItemId(itemId: string): string {
  return Object.hasOwn(MERGED_ITEMS, itemId) ? MERGED_ITEMS[itemId]! : itemId;
}

/** Where `deriveCards` stops reading a plain `hard` as a legacy recognition (`LEGACY_HARD_BEFORE`), in ms. */
export function legacyHardCutoff(events: readonly SyncEvent[]): number {
  let cut = Date.parse(LEGACY_HARD_BEFORE);
  for (const e of events) {
    if (e.type !== 'session') continue;
    for (const r of e.reviews) {
      if (!r.recognitionOnly) continue;
      const t = Date.parse(r.at);
      if (Number.isFinite(t) && t < cut) cut = t;
    }
  }
  return cut;
}

/** Total order on baselines of one item: more advanced card first (reps, last_review), then latest (createdAt, id). */
function compareBaselines(
  a: { at: string; id: string; card: CardJson },
  b: { at: string; id: string; card: CardJson },
): number {
  const lastReview = (c: CardJson): number => (c.last_review ? timeOf(c.last_review) : Number.NEGATIVE_INFINITY);
  return (
    cmpNum(a.card.reps, b.card.reps) ||
    cmpNum(lastReview(a.card), lastReview(b.card)) ||
    compareIso(a.at, b.at) ||
    compareText(a.id, b.id)
  );
}

/**
 * FSRS cards of every item, derived from the event log.
 *
 * Per item: the most advanced baseline card that contains it (more `reps`, then later `last_review`, then the later
 * baseline by `createdAt` and `id`) plus every session review after THAT baseline's own `createdAt`. A baseline is
 * authoritative up to its own `createdAt`: reviews older than the chosen baseline are assumed to be inside it and are
 * not replayed. With baselines from two devices this keeps the device that knows the item better and still replays
 * the other device's reviews (they are session events, which survive), instead of letting the later baseline win and
 * discard the other device's card.
 *
 * `reviewForItem` (e.g. `id => reviewFor(importanceOf(lexicon[id]))`) wins over `review`.
 * With `itemIds`, only those items are computed (replay just the items touched by newly pulled events).
 * Items with neither a baseline nor a review are absent from the result.
 * A plain `hard` from before decision D10 keeps the card's difficulty (`LEGACY_HARD_BEFORE`).
 * An item of `MERGED_ITEMS` is replayed as its target (in `itemIds` too).
 */
export function deriveCards(
  events: readonly SyncEvent[],
  opts: { review?: ReviewFn; reviewForItem?: (itemId: string) => ReviewFn; itemIds?: ReadonlySet<string> } = {},
): Record<string, CardJson> {
  const wantedIds = opts.itemIds && new Set([...opts.itemIds].map(mergedItemId));
  const wanted = (itemId: string): boolean => !wantedIds || wantedIds.has(itemId);
  const baselines = new Map<string, { at: string; id: string; card: CardJson }>();
  const reviews = new Map<string, DatedReview[]>();
  // Over every event, also when only some items are replayed (`itemIds`), so every device and every replay agree.
  const legacyBefore = legacyHardCutoff(events);

  for (const e of uniqueEvents(events)) {
    if (e.type === 'baseline') {
      for (const [rawId, card] of Object.entries(e.cards)) {
        const itemId = mergedItemId(rawId);
        if (!wanted(itemId)) continue;
        const cur = baselines.get(itemId);
        // The max of a total order, so it is the same whatever order the baselines arrive in.
        if (!cur || compareBaselines(cur, { at: e.createdAt, id: e.id, card }) < 0) {
          baselines.set(itemId, { at: e.createdAt, id: e.id, card });
        }
      }
    } else if (e.type === 'session') {
      for (const entry of e.reviews) {
        const itemId = mergedItemId(entry.itemId);
        if (!wanted(itemId)) continue;
        const legacy = entry.grade === 'hard' && !entry.recognitionOnly && Date.parse(entry.at) < legacyBefore;
        const r: DatedReview = { ...entry, itemId, day: e.localDay, ...(legacy ? { legacyHard: true as const } : {}) };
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
