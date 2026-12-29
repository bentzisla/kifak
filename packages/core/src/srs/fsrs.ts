import { createEmptyCard, fsrs, generatorParameters, Rating, State, type Card, type FSRS } from 'ts-fsrs';
import { DEFAULT_IMPORTANCE, importanceOf, TARGET_RETENTION, type Importance } from './importance';

/** Plain JSON card (dates as ISO strings); stored in item_state.fsrs_card_json. */
export type CardJson = {
  due: string;
  stability: number;
  difficulty: number;
  elapsed_days: number;
  scheduled_days: number;
  learning_steps: number;
  reps: number;
  lapses: number;
  state: number;
  last_review: string | null;
};

/**
 * Lesson outcome -> grade: answered correctly on the first try -> 'good';
 * answered correctly only after a mistake (wrong answers are re-queued) -> 'again'.
 * 'hard' is an `almost` (typo) answer (lesson-player.md §10); 'easy' is available for callers
 * (e.g. very fast correct answers).
 */
export type Grade = 'again' | 'hard' | 'good' | 'easy';

/**
 * Decision D1 (audit C3, 2026-10-23): no short-term learning steps. With ts-fsrs's default `enable_short_term: true` a
 * first `good` made a card due in 10 minutes (and `again` in 1), which inflated due counts and review pressure and let a
 * warm-up take an item met minutes ago; ADR 0012 assumes the first interval is days. Every grade now schedules in whole
 * days and every reviewed card is in the review state (a lapse stays in it too, with lower stability).
 */
const SHORT_TERM = { enable_short_term: false } as const;
/** Stock scheduler (request_retention 0.9 = tier 3); used when no importance is given and for retrievability. */
const scheduler = fsrs(generatorParameters(SHORT_TERM));
/** One scheduler per importance tier (ADR 0008 §2), built on first use. Tier 3 is the stock scheduler. */
const tierSchedulers = new Map<Importance, FSRS>([[DEFAULT_IMPORTANCE, scheduler]]);
export const DAY_MS = 86_400_000;
/**
 * Raised whenever replaying the same event log gives other cards (`deriveCards`): the app then rebuilds its cards from the log
 * once (`rescheduleIfOutdated` in the app). 2 (1.10.84): a legacy plain `hard` keeps the difficulty (`LEGACY_HARD_BEFORE`).
 * 3 (1.10.86): a merged item's history counts for its target (`MERGED_ITEMS`). 4 (ADR 0037 §2): tier 1 schedules towards 0.93.
 * 5 (ADR 0037 §5): a known card is one of 90 days and 4 graded days (a recognition `hard` moves a card only when it is due).
 */
export const SCHEDULE_VERSION = 5;
/** From this stability a miss only in recognition exercises is weak evidence (`review`); below it, a plain `again`. */
export const WEAK_MISS_STABILITY_DAYS = 7;
const RATINGS = { again: Rating.Again, hard: Rating.Hard, good: Rating.Good, easy: Rating.Easy } as const;

function toJson(card: Card): CardJson {
  return {
    due: card.due.toISOString(),
    stability: card.stability,
    difficulty: card.difficulty,
    elapsed_days: card.elapsed_days,
    scheduled_days: card.scheduled_days,
    learning_steps: card.learning_steps,
    reps: card.reps,
    lapses: card.lapses,
    state: card.state,
    last_review: card.last_review ? card.last_review.toISOString() : null,
  };
}

function fromJson(json: CardJson): Card {
  return {
    ...json,
    due: new Date(json.due),
    state: json.state as State,
    last_review: json.last_review ? new Date(json.last_review) : undefined,
  };
}

export function newCard(now: Date): CardJson {
  return toJson(createEmptyCard(now));
}

function schedulerFor(importance: number | undefined): FSRS {
  const tier = importanceOf({ importance });
  let s = tierSchedulers.get(tier);
  if (!s) {
    s = fsrs(generatorParameters({ ...SHORT_TERM, request_retention: TARGET_RETENTION[tier] }));
    tierSchedulers.set(tier, s);
  }
  return s;
}

export interface ReviewOptions extends GradeContext {
  /**
   * The item's importance tier (ADR 0008 §2): schedules towards that tier's target retention
   * (0.95 ... 0.85). Omitted or invalid = tier 3 = the stock scheduler (retention 0.9).
   */
  importance?: Importance;
}

/** What a grade carries besides its rating, the same for a live grade and a replayed one (`ReviewFn`). */
export interface GradeContext {
  /**
   * ADR 0019 §3 as amended by decision D10 (audit SRS-01): the item was only recognised, never recalled. It is weak evidence:
   * it never changes the card's difficulty, and it moves the schedule only on a card that is due (`isDue`), by FSRS's `hard`
   * stability step. Before then it changes nothing, so recognising a word in three lessons a day no longer marks it hard.
   */
  recognitionOnly?: boolean;
  /**
   * Decision D10 (audit SRS-04): the card's last review was on the same local day as this one. FSRS counts days, so a second
   * grade on one day is not a spaced review: it changes nothing, except that an `again` pulls the card's due date forward
   * to a day from now at the latest (the first grade of the day stays the card's review; `reps` counts days).
   */
  sameDay?: boolean;
  /**
   * A plain `hard` from before decision D10, when a recognition was written that way (`LEGACY_HARD_BEFORE`, replay only): the
   * schedule step of a `hard`, without its difficulty step.
   */
  keepDifficulty?: boolean;
}

export function review(card: CardJson, grade: Grade, now: Date, opts: ReviewOptions = {}): CardJson {
  const reviewed = card.state !== State.New && card.last_review !== null;
  const byTomorrow = (): CardJson => {
    const tomorrow = now.getTime() + DAY_MS;
    return Date.parse(card.due) > tomorrow ? { ...card, due: new Date(tomorrow).toISOString() } : card;
  };
  if (opts.sameDay && reviewed) {
    if (grade !== 'again' || opts.recognitionOnly) return card;
    return byTomorrow();
  }
  // A miss only in recognition exercises on a well-known card (bug hunt 2026-11-29): a choice or a match on a word asked again
  // and again is tapped fast, and Ben's مرحبا and لا collected lapses from mis-taps. It is a doubt, not a lapse: the card
  // keeps its stability, difficulty and lapses and is due by tomorrow, where a recall exercise settles it.
  if (opts.recognitionOnly && grade === 'again' && reviewed && card.stability >= WEAK_MISS_STABILITY_DAYS) return byTomorrow();
  if (opts.keepDifficulty && grade === 'hard' && reviewed && !opts.recognitionOnly) {
    return { ...scheduleOf(card, 'hard', now, opts.importance), difficulty: card.difficulty };
  }
  if (opts.recognitionOnly && grade === 'hard' && reviewed) {
    if (!isDue(card, now)) return card;
    return { ...scheduleOf(card, 'hard', now, opts.importance), difficulty: card.difficulty };
  }
  return scheduleOf(card, grade, now, opts.importance);
}

/** The plain FSRS step (with the SRS-02 lapse rule): what `review` applies to a grade that counts. */
function scheduleOf(card: CardJson, grade: Grade, now: Date, importance: Importance | undefined): CardJson {
  const s = importance === undefined ? scheduler : schedulerFor(importance);
  // ts-fsrs throws when `now` is a day or more before the last review (a device clock moved back, or a synced
  // review from a device whose clock was ahead). Review at the last-review time instead of losing the session.
  const last = card.last_review ? Date.parse(card.last_review) : NaN;
  const at = Number.isFinite(last) && last > now.getTime() ? new Date(last) : now;
  const next = toJson(s.next(fromJson(card), at, RATINGS[grade]).card);
  // A lapse is forgetting across an interval (ADR 0008 §2). Without short-term steps (D1) ts-fsrs counts every `again` of
  // a review card as one, also a second, third or fourth failure on the same FSRS day, so one bad afternoon made a
  // permanent leech (audit SRS-02). An `again` on the day of the card's last review adds none: at most the first failure
  // after an interval counts. Applied here, so live grading and `replayCard` agree.
  if (grade === 'again' && card.state === State.Review && next.elapsed_days === 0) next.lapses = card.lapses;
  return next;
}

/**
 * `review` bound to one importance tier: fits `replayCard` / `deriveCards` `review` (a `ReviewFn`), so a card
 * replayed from the event log gets the same schedule as one reviewed live.
 */
export function reviewFor(importance?: Importance): (card: CardJson, grade: Grade, now: Date, ctx?: GradeContext) => CardJson {
  return (card, grade, now, ctx = {}) => review(card, grade, now, { ...ctx, importance });
}

/**
 * ADR 0009: an item the learner has not reviewed for this many days is due, whatever FSRS scheduled. FSRS
 * intervals grow without limit, so a well-known word could otherwise go unseen for many months.
 */
export const MAX_UNSEEN_DAYS = 60;

/**
 * ADR 0037 §1: a **known** card (stability of at least `KNOWN_MIN_STABILITY_DAYS`, at least `KNOWN_MIN_REPS` graded days) is
 * held so well that the 60-day rule no longer applies to it: FSRS alone brings it back, by then months and then years apart.
 * A lapse drops the stability to days, so a known card that is forgotten stops being known at once. Nothing is stored.
 * 180 days and 5 graded days until ADR 0037 §5 (Ben, 2026-12-29): most cards the 60-day rule still brought back had a
 * stability of 60-180 days or only 4 graded days, and were at 90% or more when they came back. 4 is the mastered card's
 * `MASTERY_MIN_REPS`, so a known card that is not due is mastered.
 */
export const KNOWN_MIN_STABILITY_DAYS = 90;
export const KNOWN_MIN_REPS = 4;

export function isKnown(card: CardJson): boolean {
  return card.state === State.Review && card.stability >= KNOWN_MIN_STABILITY_DAYS && card.reps >= KNOWN_MIN_REPS;
}

/** Due by its FSRS date, or not reviewed for `MAX_UNSEEN_DAYS` unless it is known (`isKnown`, ADR 0037 §1). */
export function isDue(card: CardJson, now: Date): boolean {
  if (new Date(card.due).getTime() <= now.getTime()) return true;
  if (isKnown(card)) return false;
  const last = card.last_review ? Date.parse(card.last_review) : NaN;
  return Number.isFinite(last) && now.getTime() - last >= MAX_UNSEEN_DAYS * DAY_MS;
}

/**
 * Probability (0..1) of recalling the item at `now`: the FSRS forgetting curve for the card's stability and the
 * time since `last_review` (fractional days, never negative). A card that was never reviewed has 0.
 * The curve is the same for every importance tier (the tier only changes the intervals).
 */
export function retrievability(card: CardJson, now: Date): number {
  if (card.state === State.New || !card.last_review || !(card.stability > 0)) return 0;
  const last = Date.parse(card.last_review);
  if (!Number.isFinite(last)) return 0;
  const elapsedDays = Math.max((now.getTime() - last) / DAY_MS, 0);
  return scheduler.forgetting_curve(elapsedDays, card.stability);
}

/**
 * ADR 0019 §3: a recognition-only `hard` that creates a card (or meets one that was never reviewed) is applied as `good`: the
 * card has to start somewhere, and its intro card was the first exposure. On a reviewed card it stays `hard`, and `review`
 * with `recognitionOnly` decides what it does (decision D10: nothing before the card is due, then a `hard` step that keeps
 * the difficulty).
 *
 * "Never reviewed" includes a card whose only grade is its first exposure (`reps <= 1`): without learning steps (D1) that
 * card is already in `Review`, but no answer has been graded on it yet. Kept `hard`, the grade changed nothing on it before
 * its due date, so the lesson warm-up's "never graded since its intro" rule (ADR 0012 §4, `pickWarmupItems`) kept picking
 * the same words lesson after lesson however often the learner got them right.
 */
export function settleRecognitionGrade(grade: Grade, recognitionOnly: boolean | undefined, card: CardJson | undefined): Grade {
  if (!recognitionOnly || grade !== 'hard') return grade;
  return card && card.state === State.Review && card.reps > 1 ? 'hard' : 'good';
}
