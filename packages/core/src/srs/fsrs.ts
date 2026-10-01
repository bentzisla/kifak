import { createEmptyCard, fsrs, Rating, State, type Card } from 'ts-fsrs';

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

const scheduler = fsrs();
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

export function review(card: CardJson, grade: Grade, now: Date): CardJson {
  return toJson(scheduler.next(fromJson(card), now, RATINGS[grade]).card);
}

export function isDue(card: CardJson, now: Date): boolean {
  return new Date(card.due).getTime() <= now.getTime();
}
