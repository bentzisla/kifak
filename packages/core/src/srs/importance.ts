/**
 * Importance tiers (ADR 0008 §2): every constant of the importance-weighted scheduler lives here, so tuning
 * is a one-line change. 1 = everyday core ... 5 = rare.
 */
export type Importance = 1 | 2 | 3 | 4 | 5;

/** `LexiconItem.importance` missing -> the middle tier. It is also the tier of the stock FSRS scheduler (retention 0.9). */
export const DEFAULT_IMPORTANCE: Importance = 3;

/**
 * FSRS `request_retention` per tier: the more useful the word, the more reliably it must stay in memory. Tier 1 was 0.95 until
 * ADR 0037 §2: its intervals were about half of tier 3's, for the words the lessons use most anyway.
 */
export const TARGET_RETENTION: Readonly<Record<Importance, number>> = { 1: 0.93, 2: 0.93, 3: 0.9, 4: 0.87, 5: 0.85 };

/** Priority weight `w` per tier: due items rank by `w x (1 - R)`. */
export const PRIORITY_WEIGHT: Readonly<Record<Importance, number>> = { 1: 3, 2: 2, 3: 1.5, 4: 1, 5: 0.7 };

/** Review pressure counts `w / PRESSURE_UNIT_WEIGHT` per due item, so a due tier-3 item counts exactly 1. */
export const PRESSURE_UNIT_WEIGHT: number = PRIORITY_WEIGHT[DEFAULT_IMPORTANCE];

/** An item with at least this many lapses is a leech: it is re-taught instead of reviewed again as is. */
export const LEECH_LAPSES = 4;

/** Looks up an item's importance by id (the app builds this from the lexicon). */
export type ImportanceOf = (itemId: string) => Importance;

/** The tier of a lexicon item (or anything with an `importance`); a missing or invalid value counts as 3. */
export function importanceOf(item?: { importance?: number }): Importance {
  const v = item?.importance;
  return v === 1 || v === 2 || v === 3 || v === 4 || v === 5 ? v : DEFAULT_IMPORTANCE;
}

export function targetRetention(importance?: number): number {
  return TARGET_RETENTION[importanceOf({ importance })];
}

export function priorityWeight(importance?: number): number {
  return PRIORITY_WEIGHT[importanceOf({ importance })];
}
