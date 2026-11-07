import { retrievability, type CardJson } from '../srs/fsrs';
import type { SyncEvent } from '../sync/types';
import { LEVELS, type Level, type LevelPosition } from './level';
import { CORE_AT_RISK_R } from './report';

/*
 * The proven level (ADR 0027 §2): what the app can vouch for, read off the learner's own answers. Pure: the event log,
 * the cards, the level word list and `now` are passed in.
 */

/** Share of a level's words that must be proven for the level to be proven. */
export const PROVEN_LEVEL_SHARE = 0.9;

/** FSRS's review state in `CardJson.state` (ts-fsrs `State.Review`). */
const REVIEW_STATE = 2;

/**
 * The level word list as the bundle carries it (`levelVocab`, from `content/reference/level-vocab.yaml`): each word's
 * level and the lexicon items that teach it (none while it waits for a catch-up lesson or a later unit), and the levels
 * whose list is complete enough to prove a learner against.
 */
export type LevelVocab = {
  verifiable: readonly string[];
  words: readonly { level: string; items: readonly string[] }[];
};

/**
 * Items the learner has proven: graded `good` or `easy` (first try, no hint, no lenient pass) in a session other than the
 * one that introduced them, or carried in by a baseline in FSRS's review state; and not fading now (retrievability at
 * least `CORE_AT_RISK_R`). An item without a card is not proven (it was reset or never learned on this store).
 */
export function provenItems(events: readonly SyncEvent[], cards: Readonly<Record<string, CardJson>>, now: Date): Set<string> {
  const graded = new Set<string>();
  for (const e of events) {
    if (e.type === 'baseline') {
      for (const [itemId, card] of Object.entries(e.cards)) if (card.state === REVIEW_STATE) graded.add(itemId);
    } else if (e.type === 'session') {
      const introduced = new Set(e.newItems ?? []);
      for (const r of e.reviews) if ((r.grade === 'good' || r.grade === 'easy') && !introduced.has(r.itemId)) graded.add(r.itemId);
    }
  }
  const out = new Set<string>();
  for (const itemId of graded) {
    const card = cards[itemId];
    if (card && retrievability(card, now) >= CORE_AT_RISK_R) out.add(itemId);
  }
  return out;
}

export type LevelWordsRow = {
  level: Level;
  /** Words of the level in the list. */
  words: number;
  /** Of them, words no lesson teaches yet (no items: a catch-up lesson or a later unit will). */
  untaught: number;
  /** Of them, words the learner proved (one of their items is in the proven set). */
  proven: number;
  /** The list is complete enough to prove the level (`verifiable`). */
  verifiable: boolean;
};

export type ProvenLevel = {
  /** Scale coordinate, as `levelPosition`: Pre-A1 = 0, A1 = 1, ... */
  position: LevelPosition;
  /** The level proven so far (floor of the position). */
  level: Level;
  /** Per level of the list (A1 and up, in scale order). */
  rows: LevelWordsRow[];
};

/** The words of each level, how many no lesson teaches yet and how many the learner proved. */
export function levelWordsRows(vocab: LevelVocab, proven: ReadonlySet<string>): LevelWordsRow[] {
  return LEVELS.slice(1).map((level) => {
    const words = vocab.words.filter((w) => w.level === level);
    return {
      level,
      words: words.length,
      untaught: words.filter((w) => w.items.length === 0).length,
      proven: words.filter((w) => w.items.some((id) => proven.has(id))).length,
      verifiable: vocab.verifiable.includes(level) && words.length > 0,
    };
  });
}

/**
 * Where the learner is proven on the scale: each level counts once `PROVEN_LEVEL_SHARE` of its words are proven, and the
 * marker moves with the share toward the first level that is not. It stops at the first level whose list is not
 * verifiable. Untaught words count against their level, so a gap in the course is never proven.
 */
export function provenLevel(vocab: LevelVocab, proven: ReadonlySet<string>): ProvenLevel {
  const rows = levelWordsRows(vocab, proven);
  let position = 0;
  for (const [i, row] of rows.entries()) {
    if (!row.verifiable) break;
    const share = row.proven / row.words;
    if (share >= PROVEN_LEVEL_SHARE) {
      position = i + 1;
      continue;
    }
    position = i + share / PROVEN_LEVEL_SHARE;
    break;
  }
  return { position, level: LEVELS[Math.min(Math.floor(position), LEVELS.length - 1)]!, rows };
}
