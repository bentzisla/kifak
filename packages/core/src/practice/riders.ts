import type { ItemId, LexiconItem } from '@app/content-schema';
import { resolveGender } from '../engine/answers';
import { constituentMatches } from '../engine/constituents';
import { isDue } from '../srs/fsrs';
import { isLeech, isUnlearned } from '../srs/leech';
import type { ItemState } from '../srs/practice';

/*
 * Riders (ADR 0037 §4, Ben 2026-12-29: "שהוא לא מחשיב משפט של שני מילים כ-3 דברים שדורשים חזרה"). An item whose Arabic
 * is inside another item's (كلّ and يوم inside كلّ يوم, ما في inside ما في ولا إشي) is graded by every exercise on the
 * bigger item: constituent credit (`constituentCredit`) grades the words of a sentence with it. So while both are waiting,
 * the bigger one stands for both: the word is not counted as one more item to review, takes no place of its own in a
 * review or a warm-up, and is reviewed by the chunk's exercise.
 */

const containedCache = new WeakMap<object, Map<ItemId, ReadonlySet<ItemId>>>();

/**
 * The items inside `id`'s Arabic in every form it is shown in (each addressee gender, each `/` alternative), by the same
 * matching constituent credit uses (`constituentMatches`). Only an item found in every form is inside, so whichever form an
 * exercise shows, it grades that item too. Cached per lexicon object.
 */
export function itemsInside(id: ItemId, lexicon: Record<string, LexiconItem>): ReadonlySet<ItemId> {
  let cache = containedCache.get(lexicon);
  if (!cache) {
    cache = new Map();
    containedCache.set(lexicon, cache);
  }
  const hit = cache.get(id);
  if (hit) return hit;
  const item = lexicon[id];
  let inside: Set<ItemId> | undefined;
  if (item) {
    for (const g of ['m', 'f'] as const) {
      for (const form of resolveGender(item.text, g).ar.split('/')) {
        if (form.trim() === '' || form.includes('___')) continue;
        const found = new Set(constituentMatches(form, lexicon).keys());
        inside = inside ? new Set([...inside].filter((x) => found.has(x))) : found;
      }
    }
    inside?.delete(id);
  }
  const out: ReadonlySet<ItemId> = inside ?? new Set();
  cache.set(id, out);
  return out;
}

/**
 * A leech or an item never recalled yet is re-taught with its intro card (ADR 0008 §2, ADR 0019 §4): it keeps its own place.
 */
function canRide(state: ItemState): boolean {
  return !isLeech(state.card) && !isUnlearned(state.card);
}

/**
 * `states` with every rider folded into the item it rides in. A rider is an item inside another item of `states`
 * (`itemsInside`) that may ride (not a leech, not unlearned); two items with the same Arabic are one, the smaller id. The
 * bigger item takes the place of its first member in the given order (a ranked list keeps the rank of its most urgent
 * member), once. Pure; the input is not modified.
 */
export function foldRiders(states: readonly ItemState[], lexicon: Record<string, LexiconItem>): ItemState[] {
  const byId = new Map(states.map((s) => [s.itemId, s]));
  /** The first item of `states` that `s` rides in, or undefined. */
  const hostOf = (s: ItemState): ItemState | undefined => {
    if (!canRide(s)) return undefined;
    for (const other of states) {
      if (other.itemId === s.itemId || !itemsInside(other.itemId, lexicon).has(s.itemId)) continue;
      // The same Arabic both ways (homographs): the smaller id stands for both.
      if (itemsInside(s.itemId, lexicon).has(other.itemId) && other.itemId > s.itemId) continue;
      return other;
    }
    return undefined;
  };
  const out: ItemState[] = [];
  const placed = new Set<ItemId>();
  for (const s of states) {
    let top = s;
    const seen = new Set<ItemId>([s.itemId]);
    for (let host = hostOf(top); host && !seen.has(host.itemId); host = hostOf(top)) {
      seen.add(host.itemId);
      top = host;
    }
    if (placed.has(top.itemId)) continue;
    placed.add(top.itemId);
    out.push(byId.get(top.itemId)!);
  }
  return out;
}

/**
 * The due items of `states` that count as items to review (ADR 0037 §4): due (`isDue`), riders folded into the item they
 * ride in (`foldRiders`). Its length is the learner's due count, and review pressure is summed over it.
 */
export function dueToReview(states: readonly ItemState[], now: Date, lexicon: Record<string, LexiconItem>): ItemState[] {
  return foldRiders(
    states.filter((s) => isDue(s.card, now)),
    lexicon,
  );
}
