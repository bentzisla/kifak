import { retrievability, type CardJson } from '../srs/fsrs';
import type { SyncEvent } from '../sync/types';
import { LEVELS, type Level, type LevelPosition } from './level';
import { CORE_AT_RISK_R } from './report';
import { LEVEL_LAST_UNIT } from './catchUp';

/*
 * The proven level (ADR 0027 §2): what the app can vouch for, read off the learner's own answers. Pure: the event log,
 * the cards, the level word list and `now` are passed in.
 */

/** Share of a level's words that must be proven for the level to be proven. */
export const PROVEN_LEVEL_SHARE = 0.9;

/**
 * The fewest proven words that prove a level of `words` words: `PROVEN_LEVEL_SHARE` of them, by the very test
 * `provenLevel` applies (so a share like 0.9 of 340, which floating point puts a hair above 306, needs 306, not 307).
 */
export function wordsToProve(words: number): number {
  let n = Math.max(0, Math.floor(words * PROVEN_LEVEL_SHARE) - 1);
  while (n < words && n / words / PROVEN_LEVEL_SHARE < 1) n++;
  return n;
}

/**
 * ADR 0027 §2a: from this level on a level is proven only when its words were also said aloud (`PROVEN_SPOKEN_SHARE`) and
 * its section checkpoint was passed. Below it the spoken count is shown and asks for nothing: the app did not record
 * what was said before this part was built, so asking for it there would take the marker from every learner with no real cause.
 */
export const PROVEN_SPEECH_FROM: Level = 'B1';

/** Share of a level's words that must have been said aloud from memory, heard by the recognizer, for the level to be proven. */
export const PROVEN_SPOKEN_SHARE = 0.5;

/** How far toward a level the marker goes while only its checkpoint is missing. */
export const CHECKPOINT_HOLD = 0.95;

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
 * The local day each item was first introduced on (the first session that lists it in `newItems`). A recall that day is
 * still short-term memory: it proves nothing (ADR 0027 §2, amended 2026-12-02).
 */
function introDays(events: readonly SyncEvent[]): Map<string, string> {
  const days = new Map<string, string>();
  for (const e of events) {
    if (e.type !== 'session') continue;
    for (const id of e.newItems ?? []) if (!days.has(id)) days.set(id, e.localDay);
  }
  return days;
}

/** A session that may prove `itemId`: not the one that introduced it, and on a later local day than its introduction. */
function provesAfterIntro(e: { newItems?: readonly string[] | undefined; localDay: string }, itemId: string, intro: ReadonlyMap<string, string>): boolean {
  if (e.newItems?.includes(itemId)) return false;
  const day = intro.get(itemId);
  return day === undefined || e.localDay > day;
}

/**
 * Items the learner has proven: graded `good` or `easy` by recall (first try, no hint, no lenient pass; not a recognition-only
 * answer that `settleRecognitionGrade` made a `good`) in a session other than the one that introduced them and on a later
 * local day, or carried in by a baseline in FSRS's review state; and not fading now (retrievability at least
 * `CORE_AT_RISK_R`). An item without a card is not proven (it was reset or never learned on this store).
 */
export function provenItems(events: readonly SyncEvent[], cards: Readonly<Record<string, CardJson>>, now: Date): Set<string> {
  const graded = new Set<string>();
  const intro = introDays(events);
  for (const e of events) {
    if (e.type === 'baseline') {
      for (const [itemId, card] of Object.entries(e.cards)) if (card.state === REVIEW_STATE) graded.add(itemId);
    } else if (e.type === 'session') {
      // A `good` settled from a recognition (`recognitionOnly`, `settleRecognitionGrade`) is no recall: it proves nothing.
      for (const r of e.reviews) if ((r.grade === 'good' || r.grade === 'easy') && !r.recognitionOnly && provesAfterIntro(e, r.itemId, intro)) graded.add(r.itemId);
    }
  }
  return notFading(graded, cards, now);
}

/**
 * Items the learner has said aloud from memory (ADR 0027 §2a): graded `good` or `easy` with `skill: 'speaking'`, which the
 * app writes only when the recognizer heard a `say_he_to_ar` or a dialogue `say` line right on a first try with no hint
 * ("I said it right" grades `hard` and never counts), in a session other than the one that introduced them and on a later
 * local day, and not fading now. A baseline carries no spoken evidence.
 */
export function spokenItems(events: readonly SyncEvent[], cards: Readonly<Record<string, CardJson>>, now: Date): Set<string> {
  const said = new Set<string>();
  const intro = introDays(events);
  for (const e of events) {
    if (e.type !== 'session') continue;
    for (const r of e.reviews) {
      if (r.skill === 'speaking' && (r.grade === 'good' || r.grade === 'easy') && provesAfterIntro(e, r.itemId, intro)) said.add(r.itemId);
    }
  }
  return notFading(said, cards, now);
}

function notFading(ids: ReadonlySet<string>, cards: Readonly<Record<string, CardJson>>, now: Date): Set<string> {
  const out = new Set<string>();
  for (const itemId of ids) {
    const card = cards[itemId];
    if (card && retrievability(card, now) >= CORE_AT_RISK_R) out.add(itemId);
  }
  return out;
}

/** What the speaking part of the proven marker reads (ADR 0027 §2a). Left out, nothing was said and no checkpoint passed. */
export type ProvenSpeech = {
  /** `spokenItems`. */
  spoken: ReadonlySet<string>;
  /** Units whose checkpoint the learner passed (`'u16'`). */
  checkpointUnits: ReadonlySet<string>;
};

export type LevelWordsRow = {
  level: Level;
  /** Words of the level in the list. */
  words: number;
  /** Of them, words no lesson teaches yet (no items: a catch-up lesson or a later unit will). */
  untaught: number;
  /** How many words may stay untaught with the level still provable: `words - wordsToProve(words)`. */
  untaughtAllowed: number;
  /**
   * How many of the untaught words a lesson must still teach before the level can be proven at all (`untaught` beyond
   * `untaughtAllowed`); 0 when the untaught words do not stand in the way.
   */
  missingToProve: number;
  /** Of them, words the learner proved (one of their items is in the proven set). */
  proven: number;
  /** The list is complete enough to prove the level (`verifiable`). */
  verifiable: boolean;
  /** Of the words, those said aloud from memory (one of their items is in the spoken set). */
  spoken: number;
  /** The level asks for the speaking part: `PROVEN_SPOKEN_SHARE` of its words said aloud and its section checkpoint. */
  needsSpeech: boolean;
  /** The level's section checkpoint (`LEVEL_LAST_UNIT`) was passed. */
  checkpointPassed: boolean;
};

export type ProvenLevel = {
  /** Scale coordinate, as `levelPosition`: Pre-A1 = 0, A1 = 1, ... */
  position: LevelPosition;
  /** The level proven so far (floor of the position). */
  level: Level;
  /** Per level of the list (A1 and up, in scale order). */
  rows: LevelWordsRow[];
};

/**
 * The words of each level, how many no lesson teaches yet, how many of those must still be taught before the level
 * can be proven, and how many the learner proved.
 */
export function levelWordsRows(vocab: LevelVocab, proven: ReadonlySet<string>, speech?: ProvenSpeech): LevelWordsRow[] {
  const from = LEVELS.indexOf(PROVEN_SPEECH_FROM);
  return LEVELS.slice(1).map((level) => {
    const words = vocab.words.filter((w) => w.level === level);
    const lastUnit = LEVEL_LAST_UNIT[level];
    const untaught = words.filter((w) => w.items.length === 0).length;
    const untaughtAllowed = words.length - wordsToProve(words.length);
    return {
      spoken: speech ? words.filter((w) => w.items.some((id) => speech.spoken.has(id))).length : 0,
      needsSpeech: LEVELS.indexOf(level) >= from,
      checkpointPassed: lastUnit !== undefined && speech?.checkpointUnits.has(lastUnit) === true,
      level,
      words: words.length,
      untaught,
      untaughtAllowed,
      missingToProve: Math.max(0, untaught - untaughtAllowed),
      proven: words.filter((w) => w.items.some((id) => proven.has(id))).length,
      verifiable: vocab.verifiable.includes(level) && words.length > 0,
    };
  });
}

/**
 * Where the learner is proven on the scale: each level counts once `PROVEN_LEVEL_SHARE` of its words are proven, and the
 * marker moves with the share toward the first level that is not. It stops at the first level whose list is not
 * verifiable. Untaught words count against their level, so a gap in the course is never proven.
 * From `PROVEN_SPEECH_FROM` on (ADR 0027 §2a) the marker moves with the smaller of two shares, the words answered and the
 * words said aloud, and the level counts only once its section checkpoint was passed too.
 */
export function provenLevel(vocab: LevelVocab, proven: ReadonlySet<string>, speech?: ProvenSpeech): ProvenLevel {
  const rows = levelWordsRows(vocab, proven, speech);
  let position = 0;
  for (const [i, row] of rows.entries()) {
    if (!row.verifiable) break;
    const answered = Math.min(1, row.proven / row.words / PROVEN_LEVEL_SHARE);
    const said = row.needsSpeech ? Math.min(1, row.spoken / row.words / PROVEN_SPOKEN_SHARE) : 1;
    const share = Math.min(answered, said);
    if (share >= 1 && (!row.needsSpeech || row.checkpointPassed)) {
      position = i + 1;
      continue;
    }
    position = i + (share >= 1 ? CHECKPOINT_HOLD : share);
    break;
  }
  return { position, level: LEVELS[Math.min(Math.floor(position), LEVELS.length - 1)]!, rows };
}
