import type { ArText, Exercise, ItemId, LexiconItem } from '@app/content-schema';
import { normalizeArabic } from '../answer-match';
import { allForms } from '../engine/answers';
import { sayHeToArAsTypeAr } from '../engine/say-he-to-ar';
import { normalizeHeMeaning } from '../text/hebrew';
import { hash, rng, shuffle } from './rng';

/**
 * Generated single-item review exercises (ADR 0008 §3). An item with no usable authored exercise gets one built
 * from lexicon data, with existing exercise kinds only. No Arabic or Hebrew string is ever produced: options and
 * prompts are the `text` (ArText, `byGender` kept) and `he[0]` values of lexicon items, recombined.
 * Pure and deterministic for a given input (the seed picks the kind, the distractors and the option order).
 */

export type GeneratedKind = 'listen_select' | 'translate_select' | 'type_translit' | 'say_he_to_ar';

/** From this FSRS stability (days) an item is asked in production (say it from the Hebrew, or type the transliteration) instead of recognition. */
export const GENERATE_PRODUCTION_STABILITY_DAYS = 7;
/** Options in a generated select exercise: the right one plus up to 3 distractors. */
export const GENERATE_OPTIONS = 4;
/** Fewer distractors than this and a select exercise is not generated (two options would be a coin flip). */
export const GENERATE_MIN_DISTRACTORS = 2;
/** Distractors are drawn at random from the nearest this-many candidates, so the same item varies across seeds. */
export const GENERATE_DISTRACTOR_WINDOW = 9;

export interface GenerateItemExerciseInput {
  itemId: ItemId;
  lexicon: Record<string, LexiconItem>;
  /** Items the learner has been taught: only these are used as distractors. */
  learned: ReadonlySet<ItemId>;
  seed: string;
  /** FSRS stability in days; unknown counts as weak (recognition). */
  stability?: number;
  /** Course order (`lessonOrder(bundle)`): distractors introduced near the target's lesson are preferred. Absent = lexicon order. */
  lessonOrder?: readonly string[];
  /** Only these exercise kinds may be generated (course `enabledExerciseKinds`). Absent = all three. */
  enabledKinds?: readonly string[];
  /**
   * The learner cannot speak (`prefs.skipSpeaking`, i.e. the mic is off): a strong item is then still recalled, but typed:
   * the `say_he_to_ar` is converted with `sayHeToArAsTypeAr` into a `type_ar` (Hebrew prompt, type the Arabic or its
   * transliteration; ADR 0017 §7, Ben 2026-10-18). Absent / false = speaking is allowed.
   */
  skipSpeaking?: boolean;
  /** Always generate a select (recognition) exercise, whatever the stability: used to re-teach a leech. */
  recognitionOnly?: boolean;
}

// ---- the item pool -------------------------------------------------------------------------------

interface PoolEntry {
  item: LexiconItem;
  /** Position in the lexicon (its key order). */
  index: number;
  /** Normalized `he[0]`. */
  heKey: string;
  /** Normalized `he[0]` and every other meaning. */
  heAll: ReadonlySet<string>;
  /** Normalized Arabic of the base text and of both gender variants. */
  arForms: ReadonlySet<string>;
}

interface Pool {
  entries: readonly PoolEntry[];
  byId: ReadonlyMap<ItemId, PoolEntry>;
}

const poolCache = new WeakMap<object, Pool>();

const normalizeHe = normalizeHeMeaning;

/**
 * A word or chunk that stands alone: frames, grammar items and chunks with a blank (`___`) cannot be asked as is.
 * No review exercise can test such an item, so it must not count as due or be picked for a review.
 */
export function isReviewableItem(item: LexiconItem): boolean {
  if (item.kind !== 'word' && item.kind !== 'chunk') return false;
  const he0 = item.he[0];
  if (!he0 || normalizeHe(he0) === '') return false;
  return allForms(item.text).every((f) => f.ar.trim() !== '' && !f.ar.includes('___'));
}

/** Word/chunk items that can be generated, in lexicon order (cached per lexicon object, like the answer index). */
function poolOf(lexicon: Record<string, LexiconItem>): Pool {
  let pool = poolCache.get(lexicon);
  if (!pool) {
    const entries: PoolEntry[] = [];
    Object.values(lexicon).forEach((item, index) => {
      if (!isReviewableItem(item)) return;
      entries.push({
        item,
        index,
        heKey: normalizeHe(item.he[0]!),
        heAll: new Set(item.he.map(normalizeHe)),
        arForms: new Set(allForms(item.text).map((f) => normalizeArabic(f.ar))),
      });
    });
    pool = { entries, byId: new Map(entries.map((e) => [e.item.id, e])) };
    poolCache.set(lexicon, pool);
  }
  return pool;
}

/** `a` and `b` differ in meaning (neither `he[0]` is any meaning of the other) and share no Arabic form. */
function distinct(a: PoolEntry, b: PoolEntry): boolean {
  if (a.heAll.has(b.heKey) || b.heAll.has(a.heKey)) return false;
  for (const f of a.arForms) if (b.arForms.has(f)) return false;
  return true;
}

// ---- distractors ---------------------------------------------------------------------------------

export interface PickDistractorsInput {
  itemId: ItemId;
  lexicon: Record<string, LexiconItem>;
  learned: ReadonlySet<ItemId>;
  seed: string;
  lessonOrder?: readonly string[];
}

/**
 * Up to `count` (default 3) distractor ids for a generated select exercise on `itemId`; fewer when the learned
 * pool is small, none when `itemId` is not a generatable word/chunk. Rules:
 * - learned word/chunk items only, other than the item itself, without a blank (`___`);
 * - different meaning (normalized `he[0]`, and not any other meaning of the item) and a different normalized
 *   Arabic (base text and gender variants), also from each other;
 * - same `kind` (and same `pos` when both items have one) preferred; only when fewer than `count` of those
 *   exist is the pool widened to any learned word/chunk (the same-kind ones are always kept);
 * - closest first by where the item was introduced (position of `introducedIn` in `lessonOrder`, else lexicon
 *   order), then a seeded pick among the nearest `GENERATE_DISTRACTOR_WINDOW`.
 */
export function pickDistractors(input: PickDistractorsInput, count = GENERATE_OPTIONS - 1): ItemId[] {
  const { itemId, lexicon, learned, seed, lessonOrder } = input;
  const pool = poolOf(lexicon);
  const target = pool.byId.get(itemId);
  if (!target) return [];

  const lessonPos = lessonOrder ? new Map(lessonOrder.map((id, i) => [id, i])) : undefined;
  const at = (e: PoolEntry): number | undefined => (lessonPos ? lessonPos.get(e.item.introducedIn) : e.index);
  const targetAt = at(target);
  const proximity = (e: PoolEntry): number => {
    const p = at(e);
    return p === undefined || targetAt === undefined ? Infinity : Math.abs(p - targetAt);
  };
  // Closest first; an unknown position is farthest (Infinity - Infinity is NaN, which falls through to the next key).
  const order = (a: PoolEntry, b: PoolEntry) =>
    proximity(a) - proximity(b) || Math.abs(a.index - target.index) - Math.abs(b.index - target.index) || a.index - b.index;

  const usable = pool.entries
    .filter((e) => e.item.id !== itemId && learned.has(e.item.id) && distinct(target, e))
    .sort(order);
  const sameClass = (e: PoolEntry) =>
    e.item.kind === target.item.kind && (!e.item.pos || !target.item.pos || e.item.pos === target.item.pos);

  /** Keep the first of any group clashing in meaning or Arabic, so no two options look alike. */
  const mutuallyDistinct = (list: readonly PoolEntry[], kept: PoolEntry[]): PoolEntry[] => {
    const out = [...kept];
    for (const e of list) if (out.every((k) => distinct(k, e))) out.push(e);
    return out.slice(kept.length);
  };

  const near = mutuallyDistinct(usable.filter(sameClass), []);
  let forced: PoolEntry[] = [];
  let candidates = near;
  if (near.length < count) {
    // Widen: keep every same-kind candidate and fill the rest from any learned word/chunk.
    forced = near;
    candidates = mutuallyDistinct(usable.filter((e) => !sameClass(e)), forced);
  }
  const window = candidates.slice(0, Math.max(GENERATE_DISTRACTOR_WINDOW, count));
  const picked = shuffle(window, rng(hash(`${seed}|${itemId}|distractors`))).slice(0, Math.max(0, count - forced.length));
  return [...forced, ...picked].map((e) => e.item.id);
}

// ---- contrast (ADR 0018 §3) ----------------------------------------------------------------------

export interface GenerateContrastInput {
  itemId: ItemId;
  /** The item `itemId` is confused with: always one of the distractors. */
  partnerId: ItemId;
  lexicon: Record<string, LexiconItem>;
  learned: ReadonlySet<ItemId>;
  seed: string;
  lessonOrder?: readonly string[];
  /** Course `enabledExerciseKinds`. */
  enabledKinds?: readonly string[];
}

/**
 * A contrast exercise for an active confusion pair (ADR 0018 §3): a `translate_select` or `listen_select` on `itemId`
 * (alternating by seed, as `generateItemExercise` does) whose distractors are `partnerId` plus up to two more from
 * `pickDistractors`. Only existing `text` and `he[0]` values are recombined (ADR 0008 §3). `undefined` when either item is
 * not a generatable word/chunk, the two look alike (same meaning or Arabic), or no select kind is enabled.
 */
export function generateContrastExercise(input: GenerateContrastInput): Exercise | undefined {
  const { itemId, partnerId, lexicon, learned, seed, lessonOrder } = input;
  const pool = poolOf(lexicon);
  const target = pool.byId.get(itemId);
  const partner = pool.byId.get(partnerId);
  if (!target || !partner || itemId === partnerId || !learned.has(partnerId) || !distinct(target, partner)) return undefined;
  const more = pickDistractors({ itemId, lexicon, learned, seed, ...(lessonOrder ? { lessonOrder } : {}) }, GENERATE_OPTIONS - 1)
    .filter((id) => id !== partnerId && distinct(partner, pool.byId.get(id)!))
    .slice(0, GENERATE_OPTIONS - 2);
  const ids = [itemId, partnerId, ...more];
  const order = shuffle(ids, rng(hash(`${seed}|${itemId}|${partnerId}|contrast`)));
  const answer = order.indexOf(itemId);
  const kinds: GeneratedKind[] =
    hash(`${seed}|${itemId}|contrast-kind`) % 2 === 0 ? ['listen_select', 'translate_select'] : ['translate_select', 'listen_select'];
  const enabled = input.enabledKinds ? new Set(input.enabledKinds) : undefined;
  const kind = kinds.find((k) => !enabled || enabled.has(k));
  if (kind === 'listen_select') return { kind: 'listen_select', prompt: itemId, options: order.map((id) => lexicon[id]!.he[0]!), answer };
  if (kind === 'translate_select') return { kind: 'translate_select', promptHe: target.item.he[0]!, options: order.map((id) => lexicon[id]!.text), answer };
  return undefined;
}

// ---- generation ----------------------------------------------------------------------------------

/** The kinds to try, best first, limited to the enabled ones. Recognition never falls back to typing (too hard for a weak item). */
function kindOrder(input: GenerateItemExerciseInput, canHear: boolean): GeneratedKind[] {
  const { itemId, seed, stability, recognitionOnly } = input;
  const production = !recognitionOnly && stability !== undefined && stability >= GENERATE_PRODUCTION_STABILITY_DAYS;
  let kinds: GeneratedKind[];
  if (production) {
    // With speaking off `say_he_to_ar` is still built, then played as `type_ar` (see `generateItemExercise`), which needs `type_ar`
    // enabled too. `type_translit` (see the Arabic, type its transliteration; not recall) is only the fallback.
    kinds = ['say_he_to_ar', 'type_translit'];
  } else if (!canHear) {
    kinds = ['translate_select'];
  } else {
    // Alternate by seed.
    kinds = hash(`${seed}|${itemId}|kind`) % 2 === 0 ? ['listen_select', 'translate_select'] : ['translate_select', 'listen_select'];
  }
  const enabled = input.enabledKinds ? new Set(input.enabledKinds) : undefined;
  return enabled ? kinds.filter((k) => enabled.has(k) && (k !== 'say_he_to_ar' || !input.skipSpeaking || enabled.has('type_ar'))) : kinds;
}

/**
 * What a learner may also say for `say_he_to_ar` (ADR 0017 §7), besides `target` resolved for their gender: both gender forms of the
 * item itself (a bare Hebrew word does not say whom the learner addresses), and the `text` of every other learned word/chunk whose
 * Hebrew (`he`, any meaning) includes this item's `he[0]` (two Arabic words for one Hebrew meaning are both right), with its
 * gender forms. Each as a plain `ArText`, in lexicon order, one per Arabic spelling.
 */
function alsoAccepted(target: PoolEntry, input: GenerateItemExerciseInput): ArText[] {
  const out: ArText[] = [];
  const seen = new Set<string>();
  const add = (t: ArText) => {
    const key = normalizeArabic(t.ar);
    if (!seen.has(key)) {
      seen.add(key);
      out.push(t);
    }
  };
  if (target.item.text.byGender) allForms(target.item.text).forEach(add);
  for (const e of poolOf(input.lexicon).entries) {
    if (e.item.id === target.item.id || !input.learned.has(e.item.id) || !e.heAll.has(target.heKey)) continue;
    if ([...e.arForms].every((f) => target.arForms.has(f))) continue;
    if (e.item.text.byGender) allForms(e.item.text).forEach(add);
    else add(e.item.text);
  }
  return out;
}

/**
 * One exercise for one item, built from lexicon data (ADR 0008 §3), or `undefined` when none can be built:
 * the item is not a word/chunk in the lexicon (frames and grammar are not generated), its Arabic has a blank
 * (`___`), a select exercise would have fewer than 2 distractors, or its kind is not in `enabledKinds`.
 *
 * - Stability below 7 days (or unknown): `listen_select` (audio of the item, choose its Hebrew meaning) or
 *   `translate_select` (Hebrew meaning, choose the Arabic), alternating by seed. Four options when there are 3
 *   distractors, else three.
 * - Stability 7 days or more: `say_he_to_ar` (ADR 0017 §7: `he[0]` is the prompt, the item's text the target, the
 *   text of every other learned item with the same Hebrew, and the other gender form, `alsoAccept`; no distractors). With `skipSpeaking` the same exercise is
 *   converted with `sayHeToArAsTypeAr` into a `type_ar` (Hebrew prompt, type the Arabic; transliteration is accepted too).
 *   `type_translit` (the item's text, type its transliteration; every gender variant is accepted) is only the fallback when
 *   `say_he_to_ar` (or, with speaking off, `type_ar`) is not enabled by the course.
 *
 * The exercise has no `explainHe`.
 */
export function generateItemExercise(input: GenerateItemExerciseInput): Exercise | undefined {
  const { itemId, lexicon, seed } = input;
  const target = poolOf(lexicon).byId.get(itemId);
  if (!target) return undefined;
  const item = target.item;
  const canHear = item.text.ar.trim() !== '';

  for (const kind of kindOrder(input, canHear)) {
    if (kind === 'say_he_to_ar') {
      // ADR 0017 §7: the Hebrew meaning (`he[0]`, parentheses kept: they say which meaning is wanted) is the prompt, the
      // item's text the target; the other gender form and other learned items with the same Hebrew are accepted too.
      const alsoAccept = alsoAccepted(target, input);
      const say = { kind: 'say_he_to_ar' as const, promptHe: item.he[0]!, target: item.text, ...(alsoAccept.length > 0 ? { alsoAccept } : {}) };
      // Speaking off: the same recall, typed (the engine does the same for an authored `say_he_to_ar`).
      return input.skipSpeaking ? sayHeToArAsTypeAr(say) : say;
    }
    if (kind === 'type_translit') {
      const translits = [item.text.heTranslit, item.text.byGender?.m?.heTranslit, item.text.byGender?.f?.heTranslit];
      const answers = [...new Set(translits.filter((t): t is string => typeof t === 'string' && t !== ''))];
      if (answers.length === 0) continue;
      return { kind: 'type_translit', prompt: item.text, answers };
    }
    const distractors = pickDistractors(
      { itemId, lexicon, learned: input.learned, seed, lessonOrder: input.lessonOrder },
      GENERATE_OPTIONS - 1,
    );
    if (distractors.length < GENERATE_MIN_DISTRACTORS) continue;
    const ids = [itemId, ...distractors];
    const order = shuffle(ids, rng(hash(`${seed}|${itemId}|options`)));
    const answer = order.indexOf(itemId);
    if (kind === 'listen_select') {
      return { kind: 'listen_select', prompt: itemId, options: order.map((id) => lexicon[id]!.he[0]!), answer };
    }
    const options: ArText[] = order.map((id) => lexicon[id]!.text);
    return { kind: 'translate_select', promptHe: item.he[0]!, options, answer };
  }
  return undefined;
}
