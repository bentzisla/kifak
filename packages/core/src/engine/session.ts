import type { Exercise, ItemId, Lesson } from '@app/content-schema';
import {
  checkAnswer,
  isGraded,
  isUserTaskLine,
  testedItems,
  testedItemsOfDialogueLine,
  testedItemsOfPair,
  type Answer,
  type AnswerContext,
  type CheckResult,
  type Verdict,
} from './answers';
import {
  constituentCredit,
  constituentTextOfDialogueLine,
  constituentTextOfPair,
  constituentTexts,
  type ConstituentCredit,
} from './constituents';

/**
 * Lesson session as an immutable state + pure reducer functions (state lives in Zustand in the app).
 *
 * Rules (docs/screens/lesson-player.md, docs/02-architecture.md §3):
 *  - authored exercises run in order; no SRS injection;
 *  - prefs REMOVE exercises, never substitute: skipSpeaking drops speak / speak_respond (and any dialogue that
 *    has a user `speak` line, since it can't be done without speaking); skipListening drops listen_select / listen_type
 *    and any dialogue with no user line (a narrated story is listening only);
 *  - a `wrong` verdict re-queues the exercise at the END of the queue, once per wrong attempt. Exception:
 *    match_pairs is never re-queued (every pair was eventually matched; the mistake only costs accuracy);
 *  - `almost` and `correct` complete the exercise;
 *  - dialogue is ONE exercise (see Answer in answers.ts): any wrong user line = wrong verdict = whole dialogue re-queued;
 *  - item outcomes (FSRS grades) come from `testedItems` (whole-text match) and, for the items inside a sentence, from
 *    `constituentCredit` (token match, see constituents.ts); pass `ctx.introducedBefore` (`introducedByLesson`) so Arabic
 *    shared with a later item is credited to the item the lesson has introduced, and no item is credited early.
 */

export interface SessionPrefs {
  skipSpeaking: boolean;
  skipListening: boolean;
}

export interface SessionExercise {
  exercise: Exercise;
  /** Index in the authored `lesson.exercises` (stable id of the exercise within the lesson). */
  authoredIndex: number;
}

export interface QueueEntry {
  /** Index into `SessionState.exercises`. */
  slot: number;
  /** 0 for the first showing, +1 for every re-queue. */
  attempt: number;
}

/**
 * Accumulated per-item outcome across all attempts in this session. `wrong` (again) and `almost` (hard) come from
 * an exercise that is the item's whole text; `weak` (hard) from a sentence the item only occurs in, which was
 * missed or almost right without the diff blaming this item. No flag at all = good.
 */
export interface ItemOutcome {
  wrong: boolean;
  almost: boolean;
  weak: boolean;
}

export interface SessionState {
  readonly lessonId: string;
  readonly exercises: readonly SessionExercise[];
  readonly queue: readonly QueueEntry[];
  readonly cursor: number;
  /** 'feedback' between submit() and advance(). */
  readonly phase: 'answering' | 'feedback';
  readonly lastResult?: CheckResult;
  readonly totalGraded: number;
  readonly completedGraded: number;
  /** slot -> verdict of the first attempt (graded exercises only). */
  readonly firstTry: Readonly<Record<number, Verdict>>;
  readonly itemOutcomes: Readonly<Record<ItemId, ItemOutcome>>;
  /** Number of submitted answers (including repeats). */
  readonly attempts: number;
}

const SPEAK_KINDS = new Set<string>(['speak', 'speak_respond']);
const LISTEN_KINDS = new Set<string>(['listen_select', 'listen_type']);

function removedByPrefs(e: Exercise, prefs: SessionPrefs): boolean {
  if (prefs.skipSpeaking) {
    if (SPEAK_KINDS.has(e.kind)) return true;
    if (e.kind === 'dialogue' && e.lines.some((l) => isUserTaskLine(l) && l.userTask === 'speak')) return true;
  }
  if (prefs.skipListening) {
    if (LISTEN_KINDS.has(e.kind)) return true;
    if (e.kind === 'dialogue' && !e.lines.some(isUserTaskLine)) return true;
  }
  return false;
}

export function createSession(lesson: Lesson, prefs: SessionPrefs): SessionState {
  const exercises = lesson.exercises
    .map((exercise, authoredIndex) => ({ exercise, authoredIndex }))
    .filter((x) => !removedByPrefs(x.exercise, prefs));
  return {
    lessonId: lesson.id,
    exercises,
    queue: exercises.map((_, slot) => ({ slot, attempt: 0 })),
    cursor: 0,
    phase: 'answering',
    totalGraded: exercises.filter((x) => isGraded(x.exercise)).length,
    completedGraded: 0,
    firstTry: {},
    itemOutcomes: {},
    attempts: 0,
  };
}

export interface CurrentExercise extends SessionExercise {
  slot: number;
  attempt: number;
  isRetry: boolean;
}

export function current(state: SessionState): CurrentExercise | undefined {
  const entry = state.queue[state.cursor];
  if (!entry) return undefined;
  const ex = state.exercises[entry.slot]!;
  return { ...ex, slot: entry.slot, attempt: entry.attempt, isRetry: entry.attempt > 0 };
}

export function isFinished(state: SessionState): boolean {
  return state.cursor >= state.queue.length;
}

/**
 * Lesson progress 0..1. Ungraded cards (intro_card, grammar_tip, tip_card) count once passed, so the bar moves
 * through a run of new-word cards too; graded exercises count once answered without a re-queue.
 *
 * `intra` (0..1) is how far the current exercise has gotten before it is submitted. Stories are one `dialogue`,
 * so without this the bar sits still for the whole story. Ignored once the exercise is already in the feedback
 * phase (it is then counted in `completedGraded`, or re-queued and not counted).
 */
export function progress(state: SessionState, intra = 0): number {
  const ungraded = state.queue.filter((q) => !isGraded(state.exercises[q.slot]!.exercise));
  const passed = state.queue.slice(0, state.cursor).filter((q) => !isGraded(state.exercises[q.slot]!.exercise)).length;
  const total = state.totalGraded + ungraded.length;
  if (total === 0) return 1;
  const partial = state.phase === 'answering' && state.cursor < state.queue.length ? Math.min(1, Math.max(0, intra)) : 0;
  return Math.min(1, (state.completedGraded + passed + partial) / total);
}

const NO_OUTCOME: ItemOutcome = { wrong: false, almost: false, weak: false };

function markItems(
  outcomes: Record<ItemId, ItemOutcome>,
  ids: readonly ItemId[],
  verdict: Verdict,
): Record<ItemId, ItemOutcome> {
  const next = { ...outcomes };
  for (const id of ids) {
    const prev = next[id] ?? NO_OUTCOME;
    next[id] = { ...prev, wrong: prev.wrong || verdict === 'wrong', almost: prev.almost || verdict === 'almost' };
  }
  return next;
}

function markConstituents(outcomes: Record<ItemId, ItemOutcome>, credit: ConstituentCredit): Record<ItemId, ItemOutcome> {
  const next = { ...outcomes };
  for (const id of credit.good) next[id] = next[id] ?? NO_OUTCOME;
  for (const id of credit.weak) next[id] = { ...(next[id] ?? NO_OUTCOME), weak: true };
  for (const id of credit.wrong) next[id] = { ...(next[id] ?? NO_OUTCOME), wrong: true };
  return next;
}

/** Whole-text items first (their rules are exact), then the items inside the sentence that were not already graded. */
function markExercise(
  outcomes: Record<ItemId, ItemOutcome>,
  whole: readonly ItemId[],
  texts: readonly string[],
  result: Pick<CheckResult, 'verdict' | 'diff'>,
  ctx: AnswerContext,
): Record<ItemId, ItemOutcome> {
  return markConstituents(markItems(outcomes, whole, result.verdict), constituentCredit(texts, result, ctx, whole));
}

function recordItems(
  outcomes: Record<ItemId, ItemOutcome>,
  exercise: Exercise,
  answer: Answer,
  result: CheckResult,
  ctx: AnswerContext,
): Record<ItemId, ItemOutcome> {
  if (exercise.kind === 'dialogue' && result.lines) {
    let out = outcomes;
    exercise.lines.filter(isUserTaskLine).forEach((line, i) => {
      const lineResult = result.lines![i] ?? result;
      out = markExercise(
        out,
        testedItemsOfDialogueLine(line, ctx.lexicon, ctx),
        [constituentTextOfDialogueLine(line, ctx.addressGender)],
        lineResult,
        ctx,
      );
    });
    return out;
  }
  if (exercise.kind === 'match_pairs') {
    const missed = answer.kind === 'pairs' ? answer.missedPairs : undefined;
    let out = outcomes;
    exercise.pairs.forEach((pair, i) => {
      const v: Verdict = result.verdict === 'wrong' && (!missed || missed.includes(i)) ? 'wrong' : 'correct';
      out = markExercise(out, testedItemsOfPair(pair, ctx.lexicon, ctx), [constituentTextOfPair(pair, ctx.addressGender)], { verdict: v }, ctx);
    });
    return out;
  }
  return markExercise(outcomes, testedItems(exercise, ctx.lexicon, ctx), constituentTexts(exercise, ctx), result, ctx);
}

/**
 * Grade the current exercise. Returns the new state (phase 'feedback', wrong answers appended to the queue)
 * and the result. Throws if there is no current exercise, it is not graded, or it was already answered.
 */
export function submit(
  state: SessionState,
  answer: Answer,
  ctx: AnswerContext,
): { state: SessionState; result: CheckResult } {
  const cur = current(state);
  if (!cur) throw new Error('Session is finished');
  if (state.phase !== 'answering') throw new Error('Current exercise already answered; call advance()');
  if (!isGraded(cur.exercise)) throw new Error(`${cur.exercise.kind} is not graded; call advance()`);

  const result = checkAnswer(cur.exercise, answer, ctx);
  const requeue = result.verdict === 'wrong' && cur.exercise.kind !== 'match_pairs';
  const firstTry = cur.attempt === 0 ? { ...state.firstTry, [cur.slot]: result.verdict } : state.firstTry;
  return {
    result,
    state: {
      ...state,
      phase: 'feedback',
      lastResult: result,
      queue: requeue ? [...state.queue, { slot: cur.slot, attempt: cur.attempt + 1 }] : state.queue,
      completedGraded: state.completedGraded + (requeue ? 0 : 1),
      firstTry,
      itemOutcomes: recordItems({ ...state.itemOutcomes }, cur.exercise, answer, result, ctx),
      attempts: state.attempts + 1,
    },
  };
}

/** Move to the next queue entry. Allowed after submit(), or directly for intro_card / grammar_tip. */
export function advance(state: SessionState): SessionState {
  const cur = current(state);
  if (!cur) return state;
  if (state.phase === 'answering' && isGraded(cur.exercise)) {
    throw new Error('Graded exercise not answered yet; call submit() first');
  }
  return { ...state, cursor: state.cursor + 1, phase: 'answering', lastResult: undefined };
}

function dropFromHere(state: SessionState, kinds: Set<string>): SessionState {
  const keepFrom = state.phase === 'feedback' ? state.cursor + 1 : state.cursor;
  const removedSlots = new Set<number>();
  const rest = state.queue.slice(keepFrom).filter((entry) => {
    const drop = kinds.has(state.exercises[entry.slot]!.exercise.kind);
    if (drop) removedSlots.add(entry.slot);
    return !drop;
  });

  // Only slots that were never answered (no firstTry entry) should reduce totalGraded.
  // Slots with firstTry entries are already counted in completedGraded or will be once answered.
  const unansweredRemovedCount = Array.from(removedSlots).filter((slot) => !state.firstTry.hasOwnProperty(slot)).length;
  // Slots that were already answered but are now dropped should be marked as completed.
  const answeredRemovedCount = removedSlots.size - unansweredRemovedCount;

  return {
    ...state,
    queue: [...state.queue.slice(0, keepFrom), ...rest],
    totalGraded: state.totalGraded - unansweredRemovedCount,
    completedGraded: state.completedGraded + answeredRemovedCount,
  };
}

/**
 * "I can't speak now" mid-lesson (lesson-player.md): drops every speak / speak_respond exercise that has not
 * been answered yet, including the current one, so they don't count toward progress or accuracy.
 * Dialogues stay; the player skips their speak lines.
 */
export function skipSpeakingFromHere(state: SessionState): SessionState {
  return dropFromHere(state, SPEAK_KINDS);
}

/** "I can't listen now" mid-lesson: same as skipSpeakingFromHere for listen_select / listen_type. */
export function skipListeningFromHere(state: SessionState): SessionState {
  return dropFromHere(state, LISTEN_KINDS);
}
