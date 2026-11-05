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

export interface ReviewOptions {
  /**
   * The item's importance tier (ADR 0008 §2): schedules towards that tier's target retention
   * (0.95 ... 0.85). Omitted or invalid = tier 3 = the stock scheduler (retention 0.9).
   */
  importance?: Importance;
}

export function review(card: CardJson, grade: Grade, now: Date, opts: ReviewOptions = {}): CardJson {
  const s = opts.importance === undefined ? scheduler : schedulerFor(opts.importance);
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
export function reviewFor(importance?: Importance): (card: CardJson, grade: Grade, now: Date) => CardJson {
  return (card, grade, now) => review(card, grade, now, { importance });
}

const DAY_MS = 86_400_000;

/**
 * ADR 0009: an item the learner has not reviewed for this many days is due, whatever FSRS scheduled. FSRS
 * intervals grow without limit, so a well-known word could otherwise go unseen for many months.
 */
export const MAX_UNSEEN_DAYS = 60;

/** Due by its FSRS date, or not reviewed for `MAX_UNSEEN_DAYS`. */
export function isDue(card: CardJson, now: Date): boolean {
  if (new Date(card.due).getTime() <= now.getTime()) return true;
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
 * ADR 0019 §3: a grade that is `hard` only because the item was recognised (never recalled) applies as `hard` to a card in
 * FSRS's review state, and as `good` to a new or learning card: `hard` repeats a learning step, so a weak item that is only
 * ever asked in recognition (generated reviews below 7 days of stability are) would never graduate.
 * Since decision D1 (no short-term steps) every reviewed card is in the review state, so in practice only a new card turns
 * `hard` into `good` (`hard` no longer repeats a step, so the reason above is gone; the rule stays for cards stored earlier).
 */
export function settleRecognitionGrade(grade: Grade, recognitionOnly: boolean | undefined, card: CardJson | undefined): Grade {
  if (!recognitionOnly || grade !== 'hard') return grade;
  return card && card.state === State.Review ? 'hard' : 'good';
}
