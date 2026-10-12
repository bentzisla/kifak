import type { Exercise, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import type { ChallengeLevel } from '../challenge/controller';
import { latencyFlag, type LatencyFlag } from '../challenge/latency';
import type { Skill } from '../challenge/skills';
import { transformExercise, type TransformUi } from '../challenge/transforms';
import { isUnitTestLessonId } from './unittest';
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
import { isCheckpointLessonId } from './checkpoint';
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
 *  - `createSession` opts (all optional): `levels` runs every exercise through the challenge transforms (ADR 0008 §4;
 *    never in `real_life`, `story`, checkpoint, review or unit test lessons) and keeps the original kind and UI flags on the slot;
 *    `medianLatencyMs` + the `timing` passed to `submit` turn very fast / slow first-try answers into `easy` / `hard`
 *    item grades (ADR 0008 §5). With none of them a session behaves exactly as before;
 *  - `createSession` opts `warmup` (ADR 0008 §3, from `pickWarmup`): those exercises are played BEFORE the lesson's own,
 *    marked `warmup: true`, never transformed, and graded like any other (accuracy, progress, item outcomes);
 *    `finishSession` then also reports `warmupItems`, the items only a warm-up slot graded (the app grades them `existingOnly`);
 *  - a `skipped` speaking line (`{ kind: 'skipped' }`: the mic is off) is NOT assessed: it records no item outcome and no
 *    skill outcome, it is left out of the checkpoint score, and a standalone speak / a dialogue whose user lines were ALL
 *    skipped does not count toward accuracy or progress either (like `skipSpeakingFromHere`);
 *  - item outcomes (FSRS grades) come from `testedItems` (whole-text match) and, for the items inside a sentence, from
 *    `constituentCredit` (token match, see constituents.ts); pass `ctx.introducedBefore` (`introducedByLesson`) so Arabic
 *    shared with a later item is credited to the item the lesson has introduced, and no item is credited early.
 */

export interface SessionPrefs {
  skipSpeaking: boolean;
  skipListening: boolean;
}

export interface SessionExercise {
  /** What the learner sees; the authored exercise unless a challenge transform re-presented it. */
  exercise: Exercise;
  /** Index in the authored `lesson.exercises` (stable id of the exercise within the lesson). */
  authoredIndex: number;
  /** The authored kind. Set only when `createSession` ran the transforms (`opts.levels`). */
  originalKind?: Exercise['kind'];
  /** Presentation flags from the transforms (e.g. hide the slow-audio button). Set together with `originalKind`. */
  ui?: TransformUi;
  /** A warm-up exercise (`opts.warmup`), played before the lesson's own; its `authoredIndex` is `-1 - i`. Absent otherwise. */
  warmup?: boolean;
}

/** Options of `createSession`. Every field is optional. */
export interface SessionOptions {
  /** Challenge levels (`levelsOf(challengeState)`): each exercise goes through `transformExercise`. */
  levels?: Record<Skill, ChallengeLevel>;
  /** The lexicon the transforms read (a `listen_select` prompt can be an ItemId). */
  lexicon?: Record<string, LexiconItem>;
  /** The lesson's type when it is not `lesson.type`. `real_life` and `story` lessons are never transformed. */
  lessonType?: Lesson['type'];
  /** The learner's median answer time per kind (see `medianLatenciesByKind`), for the `easy` / slow grades. */
  medianLatencyMs?: Partial<Record<Exercise['kind'], number>>;
  /**
   * Interleaved warm-up (ADR 0008 §3): the exercises `pickWarmup` chose, placed before the lesson's own exercises.
   * The learner's `prefs` apply to them like to any exercise (a speak warm-up is dropped when speaking is off);
   * transforms do not. The app passes none for the first lesson of the course.
   */
  warmup?: Exercise[];
}

/** When the exercise was shown and answered, in ms epoch (the UI's clock; core never reads one). */
export interface AnswerTiming {
  shownAt: number;
  answeredAt: number;
}

/** One user line of a dialogue, as answered on the first attempt. */
export interface FirstTryLine {
  verdict: Verdict;
  userTask: 'speak' | 'select' | 'tile_build';
  /** The answer was "I said it right" (a `self` answer). */
  self: boolean;
  /**
   * The items to review if the line is missed: the lexicon items the line's whole text is
   * (`testedItemsOfDialogueLine`) plus the items inside the sentence its verdict puts at risk (constituent credit).
   */
  items: ItemId[];
  /** The learner skipped the line (`{ kind: 'skipped' }`): it is not assessed (verdict `correct`, no items). Absent otherwise. */
  skipped?: boolean;
}

/** Facts about a slot's first attempt, kept for `finishSession`. */
export interface FirstTryInfo {
  /** The kind the learner saw (after transforms). */
  kind: Exercise['kind'];
  /** The answer was "I said it right" (a `self` answer). */
  self: boolean;
  /** Time between `shownAt` and `answeredAt`, when the UI passed valid timing. */
  ms?: number;
  /** dialogue only: one entry per user task line. */
  lines?: FirstTryLine[];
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
 * missed or almost right without the diff blaming this item; `slow` (hard) and `easy` come from answer latency.
 * Precedence: wrong > almost / weak / slow > easy > good (no flag).
 */
export interface ItemOutcome {
  wrong: boolean;
  almost: boolean;
  weak: boolean;
  /** A first-try correct answer much slower than the learner's median (or a choice after 12 s): FSRS `hard`. */
  slow: boolean;
  /** A first-try correct production answer much faster than the median: FSRS `easy` when nothing else is flagged. */
  easy: boolean;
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
  /**
   * Consecutive graded answers whose verdict is `correct` (retries included). `wrong` resets it, `almost` and a skipped
   * answer leave it alone. Drives the in-lesson "N in a row" celebration; it changes no XP rule.
   */
  readonly correctRun: number;
  /** The highest `correctRun` reached in this session. */
  readonly longestCorrectRun: number;
  /** slot -> facts about the first attempt (graded exercises only); feeds the summary's skill outcomes and latencies. */
  readonly firstTryInfo: Readonly<Record<number, FirstTryInfo>>;
  /** Personal median answer time per kind, from `createSession` opts. */
  readonly medianLatencyMs?: Readonly<Partial<Record<Exercise['kind'], number>>>;
  /**
   * True when the caller opted into the challenge / latency inputs (`createSession` opts, or timing on `submit`):
   * `finishSession` then also reports `skillOutcomes`, `latencies` and `productionFirstTryCorrect`.
   */
  readonly tracking: boolean;
  /**
   * Present only when the session has warm-up slots: the items each kind of slot credited, so `finishSession` can tell
   * the items ONLY a warm-up graded (`warmupItems`). Skipped answers credit nothing.
   */
  readonly itemSources?: { readonly warmup: readonly ItemId[]; readonly lesson: readonly ItemId[] };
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

const REVIEW_LESSON_PREFIX = 'review.';

/**
 * Story questions (`real_life` and `story` lessons) have many valid answers, so they, checkpoints and reviews run as authored. A unit
 * test (ADR 0008 §6) is a test of the authored exercises, so it runs as authored too.
 */
function transformsAllowed(lesson: Lesson, lessonType: Lesson['type']): boolean {
  return (
    lessonType !== 'real_life' && lessonType !== 'story' &&
    !isCheckpointLessonId(lesson.id) &&
    !lesson.id.startsWith(REVIEW_LESSON_PREFIX) &&
    !isUnitTestLessonId(lesson.id)
  );
}

export function createSession(lesson: Lesson, prefs: SessionPrefs, opts?: SessionOptions): SessionState {
  const authored = lesson.exercises
    .map((exercise, authoredIndex) => ({ exercise, authoredIndex }))
    .filter((x) => !removedByPrefs(x.exercise, prefs));
  const levels = opts?.levels;
  const transform = levels !== undefined && transformsAllowed(lesson, opts?.lessonType ?? lesson.type);
  const own: SessionExercise[] = transform
    ? authored.map((x) => {
        const t = transformExercise(x.exercise, levels, { lexicon: opts?.lexicon ?? {} });
        return { exercise: t.exercise, authoredIndex: x.authoredIndex, originalKind: x.exercise.kind, ui: t.ui };
      })
    : authored;
  // Warm-up first (ADR 0008 §3): as handed over (no transforms), minus what the prefs remove. The index is the
  // position in `opts.warmup`, so it stays stable when a pref drops an earlier one.
  const warm: SessionExercise[] = (opts?.warmup ?? [])
    .map((exercise, i): SessionExercise => ({ exercise, authoredIndex: -1 - i, warmup: true }))
    .filter((x) => !removedByPrefs(x.exercise, prefs));
  const exercises = [...warm, ...own];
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
    correctRun: 0,
    longestCorrectRun: 0,
    firstTryInfo: {},
    ...(opts?.medianLatencyMs ? { medianLatencyMs: opts.medianLatencyMs } : {}),
    tracking: opts !== undefined,
    ...(warm.length > 0 ? { itemSources: { warmup: [], lesson: [] } } : {}),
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

const NO_OUTCOME: ItemOutcome = { wrong: false, almost: false, weak: false, slow: false, easy: false };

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

/** The latency flag of a first-try correct answer, set on the items that answer was credited to. */
function markLatency(
  outcomes: Record<ItemId, ItemOutcome>,
  ids: readonly ItemId[],
  flag: LatencyFlag,
): Record<ItemId, ItemOutcome> {
  const next = { ...outcomes };
  for (const id of ids) {
    const prev = next[id] ?? NO_OUTCOME;
    next[id] = flag === 'slow' ? { ...prev, slow: true } : { ...prev, easy: true };
  }
  return next;
}

/**
 * Whole-text items first (their rules are exact), then the items inside the sentence that were not already graded.
 * `latency` (only ever given for a first-try correct answer) flags every item the exercise credited.
 */
function markExercise(
  outcomes: Record<ItemId, ItemOutcome>,
  whole: readonly ItemId[],
  texts: readonly string[],
  result: Pick<CheckResult, 'verdict' | 'diff'>,
  ctx: AnswerContext,
  latency?: LatencyFlag,
): Record<ItemId, ItemOutcome> {
  const credit = constituentCredit(texts, result, ctx, whole);
  const marked = markConstituents(markItems(outcomes, whole, result.verdict), credit);
  return latency && result.verdict === 'correct' ? markLatency(marked, [...whole, ...credit.good], latency) : marked;
}

function recordItems(
  outcomes: Record<ItemId, ItemOutcome>,
  exercise: Exercise,
  answer: Answer,
  result: CheckResult,
  ctx: AnswerContext,
  latency?: LatencyFlag,
): Record<ItemId, ItemOutcome> {
  // A skipped line / exercise is not assessed: no item is credited or blamed for it.
  if (result.skipped && exercise.kind !== 'dialogue') return outcomes;
  if (exercise.kind === 'dialogue' && result.lines) {
    let out = outcomes;
    exercise.lines.filter(isUserTaskLine).forEach((line, i) => {
      const lineResult = result.lines![i] ?? result;
      if (lineResult.skipped) return;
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
      out = markExercise(out, testedItemsOfPair(pair, ctx.lexicon, ctx), [constituentTextOfPair(pair, ctx.addressGender)], { verdict: v }, ctx, latency);
    });
    return out;
  }
  return markExercise(outcomes, testedItems(exercise, ctx.lexicon, ctx), constituentTexts(exercise, ctx), result, ctx, latency);
}

/** Milliseconds between `shownAt` and `answeredAt`; `undefined` when there is no usable timing. */
function elapsedMs(timing: AnswerTiming | undefined): number | undefined {
  if (!timing) return undefined;
  const ms = timing.answeredAt - timing.shownAt;
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

function firstTryInfoOf(exercise: Exercise, answer: Answer, result: CheckResult, ctx: AnswerContext, ms: number | undefined): FirstTryInfo {
  const info: FirstTryInfo = { kind: exercise.kind, self: answer.kind === 'self', ...(ms === undefined ? {} : { ms }) };
  if (exercise.kind !== 'dialogue' || !result.lines) return info;
  return {
    ...info,
    lines: exercise.lines.filter(isUserTaskLine).map((line, i) => {
      const lineResult = result.lines![i] ?? result;
      if (lineResult.skipped) return { verdict: 'correct', userTask: line.userTask!, self: false, items: [], skipped: true };
      const whole = testedItemsOfDialogueLine(line, ctx.lexicon, ctx);
      // A sentence is rarely a lexicon item itself: also keep the items inside it that this miss would put at risk.
      const credit = constituentCredit([constituentTextOfDialogueLine(line, ctx.addressGender)], lineResult, ctx, whole);
      return {
        verdict: lineResult.verdict,
        userTask: line.userTask!,
        self: answer.kind === 'dialogue' && answer.lines[i]?.kind === 'self',
        items: [...new Set([...whole, ...credit.wrong, ...credit.weak])],
      };
    }),
  };
}

/**
 * Grade the current exercise. Returns the new state (phase 'feedback', wrong answers appended to the queue)
 * and the result. Throws if there is no current exercise, it is not graded, or it was already answered.
 *
 * `timing` (optional, the UI's ms clock) is kept for the summary's `latencies`; a first-try CORRECT answer that was
 * much faster / slower than `opts.medianLatencyMs` for its kind (or a choice after 12 s) also flags the items it
 * credited (see `latencyFlag`). Without timing nothing changes.
 *
 * A `skipped` answer (see `SimpleAnswer`) completes the exercise without assessing it: `result.skipped` is set, no item
 * outcome is recorded for the skipped lines, and when the FIRST attempt skipped everything (a standalone speak, a dialogue
 * with only skipped user lines) the exercise leaves `totalGraded` and has no `firstTry` entry, so it moves neither
 * accuracy nor skill outcomes. A dialogue keeps its `firstTryInfo` so the checkpoint score can leave the skipped lines out.
 */
export function submit(
  state: SessionState,
  answer: Answer,
  ctx: AnswerContext,
  timing?: AnswerTiming,
): { state: SessionState; result: CheckResult } {
  const cur = current(state);
  if (!cur) throw new Error('Session is finished');
  if (state.phase !== 'answering') throw new Error('Current exercise already answered; call advance()');
  if (!isGraded(cur.exercise)) throw new Error(`${cur.exercise.kind} is not graded; call advance()`);

  const result = checkAnswer(cur.exercise, answer, ctx);
  const requeue = result.verdict === 'wrong' && cur.exercise.kind !== 'match_pairs';
  const first = cur.attempt === 0;
  // Nothing to assess on the first attempt (all skipped): the exercise is out of the accuracy / progress counts.
  const unassessed = first && result.skipped === true;
  const firstTry = first && !unassessed ? { ...state.firstTry, [cur.slot]: result.verdict } : state.firstTry;
  // A skipped answer assessed nothing, so it neither extends nor breaks the run (`almost` holds it too).
  const correctRun =
    result.verdict === 'wrong' ? 0 : result.verdict === 'correct' && !result.skipped ? state.correctRun + 1 : state.correctRun;
  const ms = elapsedMs(timing);
  const latency =
    first && result.verdict === 'correct' && !result.skipped && ms !== undefined
      ? latencyFlag(cur.exercise.kind, ms, state.medianLatencyMs?.[cur.exercise.kind])
      : undefined;
  return {
    result,
    state: {
      ...state,
      phase: 'feedback',
      lastResult: result,
      queue: requeue ? [...state.queue, { slot: cur.slot, attempt: cur.attempt + 1 }] : state.queue,
      totalGraded: state.totalGraded - (unassessed ? 1 : 0),
      completedGraded: state.completedGraded + (requeue || unassessed ? 0 : 1),
      firstTry,
      firstTryInfo: first ? { ...state.firstTryInfo, [cur.slot]: firstTryInfoOf(cur.exercise, answer, result, ctx, ms) } : state.firstTryInfo,
      itemOutcomes: recordItems({ ...state.itemOutcomes }, cur.exercise, answer, result, ctx, latency),
      ...(state.itemSources ? { itemSources: sourcesAfter(state.itemSources, cur, answer, result, ctx) } : {}),
      attempts: state.attempts + 1,
      correctRun,
      longestCorrectRun: Math.max(state.longestCorrectRun, correctRun),
      tracking: state.tracking || ms !== undefined,
    },
  };
}

/** Remember which kind of slot (warm-up or lesson) credited which items, for `finishSession.warmupItems`. */
function sourcesAfter(
  sources: NonNullable<SessionState['itemSources']>,
  cur: CurrentExercise,
  answer: Answer,
  result: CheckResult,
  ctx: AnswerContext,
): NonNullable<SessionState['itemSources']> {
  const touched = Object.keys(recordItems({}, cur.exercise, answer, result, ctx));
  if (touched.length === 0) return sources;
  const kind = cur.warmup ? 'warmup' : 'lesson';
  return { ...sources, [kind]: [...new Set([...sources[kind], ...touched])] };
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

/** A run of correct answers worth a celebration: 3, 5, and every multiple of 5 from 10 (10, 15, 20, ...). */
export function isCorrectRunMilestone(n: number): boolean {
  return n === 3 || n === 5 || (n >= 10 && n % 5 === 0);
}

/** Feedback-sheet title for a run milestone (Hebrew; the app shows it instead of the rotating "correct" titles). */
export function correctRunTitle(n: number): string {
  if (n === 3) return 'שלוש ברצף!';
  if (n === 5) return 'חמש ברצף, אש! 🔥';
  if (n === 10) return 'עשר ברצף, אין עליך!';
  return `${n} ברצף!`;
}
