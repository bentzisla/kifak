import type { Exercise, ItemId, Lesson, LexiconItem } from '@app/content-schema';
import type { ChallengeLevel } from '../challenge/controller';
import { latencyFlag, type LatencyFlag } from '../challenge/latency';
import type { Skill } from '../challenge/skills';
import { transformLesson, type TransformUi } from '../challenge/transforms';
import { isUnitTestLessonId } from './unittest';
import { isDeepLessonId } from '../deep/chapter';
import { KIND_TRAITS, kindTraits, kindsWhere, type Evidence } from './kinds';
import {
  allForms,
  checkAnswer,
  isGraded,
  itemsForArabic,
  isSayLine,
  isUserTaskLine,
  narrowToAlternative,
  testedItems,
  testedItemsOfDialogueLine,
  testedItemsOfPair,
  type Answer,
  type AnswerContext,
  type CheckResult,
  type SimpleAnswer,
  type Verdict,
} from './answers';
import { isCheckpointLessonId } from './checkpoint';
import { normalizeHeMeaning } from '../text/hebrew';
import { isUngradedNarration, storyAskedChecks } from './story';
import { promptKey, separateRepeats } from './repeats';
import { NewWordTyping } from './new-word-typing';
import { sayHeToArAsTypeAr, voicedByAsker } from './say-he-to-ar';
import {
  constituentCredit,
  constituentTextOfDialogueLine,
  constituentTextOfPair,
  constituentTexts,
  creditedItems,
  creditingAlternatives,
  type ConstituentCredit,
} from './constituents';
import { classifyLineMistake, classifyMistake, classifyStoryCheckMistake, type ClassifiedMistake, type Mistake } from './mistakes';
import { presentChoices, presentationSeed } from './shuffle-options';

/**
 * Lesson session as an immutable state + pure reducer functions (state lives in Zustand in the app).
 *
 * Rules (docs/screens/lesson-player.md, docs/02-architecture.md §3):
 *  - authored exercises run in order; no SRS injection;
 *  - prefs REMOVE exercises, never substitute: skipSpeaking drops speak / speak_respond (and any dialogue that
 *    has a user `speak` line, since it can't be done without speaking); skipListening drops listen_select / listen_type.
 *    The one exception is `say_he_to_ar` (ADR 0017 §8): with speaking off it is played as a `type_ar` with the same Hebrew
 *    and answers (`sayHeToArAsTypeAr`), in `createSession` and in `skipSpeakingFromHere`, so the rest of the engine sees a typing exercise.
 *    A `story` and a dialogue with no user line (an old story) are never removed: with sound off the player reads them
 *    as text (ADR 0014 §4, §6), and a story leaves its `build` checks out (`storyAskedChecks`);
 *  - a `wrong` verdict re-queues the exercise at the END of the queue, once per wrong attempt. Exception:
 *    match_pairs is never re-queued (every pair was eventually matched; the mistake only costs accuracy);
 *  - `almost` and `correct` complete the exercise;
 *  - dialogue is ONE exercise (see Answer in answers.ts): any wrong user line = wrong verdict, but the dialogue is never
 *    re-queued (wrong lines are fixed in place, a missed `say` line is graded and not replayed: `requeuesWhenWrong`);
 *    a dialogue with no user line (`isUngradedNarration`) is not graded: it is not in `totalGraded`, accuracy or
 *    `correctRun`, and `progress` treats it like a card (ADR 0014 §6);
 *  - a `story` (ADR 0014 §5) is one slot, never re-queued, and not an answer by itself: each check that was asked counts as
 *    ONE graded answer by its first attempt (`totalGraded` / `completedGraded` / accuracy / `correctRun`), `firstTryInfo`
 *    keeps them in `checks`, and item outcomes come from the check's line text like a dialogue user line;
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
 *    shared with a later item is credited to the item the lesson has introduced, and no item is credited early;
 *  - a wrong FIRST try also records why (ADR 0018 §2, `classifyMistake`) on the items it blamed, the first mistake of an
 *    item in the session wins; a first-try correct choice whose options held the item's confusion partner
 *    (`opts.contrastPartners`, ADR 0018 §3) records that partner as `contrast`. Neither changes a grade;
 *  - `createSession` opts `remedy` (ADR 0018 §4): one `tip_card` / `grammar_tip` played before everything else (even the
 *    warm-up), ungraded, never removed by prefs, marked `remedy` on its slot.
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
  /** The authored kind. Set when `createSession` ran the transforms (`opts.levels`) or had a new word picked instead of typed. */
  originalKind?: Exercise['kind'];
  /**
   * What a `say_he_to_ar` or a dialogue with a new word of the lesson becomes when speaking goes off mid-lesson
   * (`skipSpeakingFromHere`): the new word is then picked, not typed (engine/new-word-typing). Absent = the usual rule.
   */
  silent?: Exercise;
  /** Presentation flags from the transforms (e.g. hide the slow-audio button). Set together with `originalKind`. */
  ui?: TransformUi;
  /** A `story` only: how many of its checks are asked under the prefs, which is what the slot adds to `totalGraded`. */
  storyChecks?: number;
  /** A warm-up exercise (`opts.warmup`), played before the lesson's own; its `authoredIndex` is `-1 - i`. Absent otherwise. */
  warmup?: boolean;
  /** The remedy card (`opts.remedy`, ADR 0018 §4): where it comes from. Its `authoredIndex` is `REMEDY_AUTHORED_INDEX`. */
  remedy?: { key: string; lessonId: string };
}

/** `authoredIndex` of the remedy slot (warm-up slots are -1, -2, ...). */
export const REMEDY_AUTHORED_INDEX = -1000;

/** A card to open the lesson with (ADR 0018 §4): a `tip_card` or `grammar_tip` from a lesson the learner has played. */
export interface RemedySlot {
  exercise: Exercise;
  /** The card's key (`remedyCardKey`). */
  key: string;
  /** The lesson the card belongs to (a `grammar_tip` shows that lesson's unit tip). */
  lessonId: string;
}

/** Options of `createSession`. Every field is optional. */
export interface SessionOptions {
  /**
   * Challenge levels (`levelsOf(challengeState)`): each exercise goes through `transformExercise` (`transformLesson`: an
   * exercise where the learner picks a new word of the lesson stays a choice).
   */
  levels?: Record<Skill, ChallengeLevel>;
  /**
   * The lexicon the transforms read (a `listen_select` prompt can be an ItemId). With it, a word the lesson introduces is
   * never typed in that lesson (`NewWordTyping`); without it the authored exercises are played as they are (e2e, unit test).
   */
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
  /**
   * Play the exercises exactly in the authored order: no moving apart of two neighbours with the same prompt
   * (`separateRepeats`). The e2e harness answers by the authored list; a unit test is always played as authored.
   */
  authoredOrder?: boolean;
  /** The `msa` forms of the MSA blocklist, for the `msa` mistake type (ADR 0018 §2). Absent = never `msa`. */
  msaForms?: readonly string[];
  /** Active confusion pairs (`partnersOf(activePairs)`, ADR 0018 §3): item -> the items it is confused with. */
  contrastPartners?: Readonly<Record<ItemId, readonly ItemId[]>>;
  /** A remedy card to open the lesson with (ADR 0018 §4, `pickRemedy`). Ignored unless it is a `tip_card` or `grammar_tip`. */
  remedy?: RemedySlot;
  /**
   * QA-01: shuffle the options of every choice (`presentChoices`) with this seed, mixed with the slot and the attempt, so
   * the right answer is not first more often than chance and a re-queued exercise comes back in a new order. The app
   * passes a fresh number per lesson run (core reads no clock). Absent: options as authored (the e2e harness, tests).
   */
  seed?: number;
}

/** When the exercise was shown and answered, in ms epoch (the UI's clock; core never reads one). */
export interface AnswerTiming {
  shownAt: number;
  answeredAt: number;
}

/** Facts about how the answer was found, from the player. */
export interface SubmitOptions {
  /**
   * The learner opened a hint before answering (ADR 0020 §2: a gloss that gave the answer or a phrase away). A correct
   * answer then grades its items `hard`, records no latency, holds the correct run and is no first-try success.
   */
  hinted?: boolean;
  /**
   * Production exercises (ADR 0020 §5): the items whose Arabic a hint showed (`revealedItems`). In a correct answer they
   * grade `hard` with no evidence; the items the learner produced unaided keep their grade. Any of them also makes the
   * slot `hinted` (no first-try success, no latency, run held, no perfect bonus).
   */
  hintedItems?: readonly ItemId[];
}

/** One user line of a dialogue, as answered on the first attempt. */
export interface FirstTryLine {
  verdict: Verdict;
  userTask: 'speak' | 'select' | 'tile_build' | 'say';
  /** The answer was "I said it right" (a `self` answer). */
  self: boolean;
  /** A `say` line answered by typing (speaking off, ADR 0021 §2 step 4): its skill is production, and it was not said aloud. */
  typed?: boolean;
  /** A pass after a recognizer miss (`CheckResult.retried`): the verdict is `correct`, but the line was not right on the first try. */
  retried?: boolean;
  /**
   * The items to review if the line is missed: the lexicon items the line's whole text is
   * (`testedItemsOfDialogueLine`) plus the items inside the sentence its verdict puts at risk (constituent credit).
   */
  items: ItemId[];
  /** The learner skipped the line (`{ kind: 'skipped' }`): it is not assessed (verdict `correct`, no items). Absent otherwise. */
  skipped?: boolean;
}

/** One check of a story, as answered on the first attempt. */
export interface FirstTryCheck {
  /** Index of the check's line in `story.lines`. */
  line: number;
  check: 'meaning' | 'reply' | 'build';
  verdict: Verdict;
  /** The items to review if the check is missed, as for a dialogue line (`FirstTryLine.items`). */
  items: ItemId[];
}

/** Facts about a slot's first attempt, kept for `finishSession`. */
export interface FirstTryInfo {
  /** The kind the learner saw (after transforms). */
  kind: Exercise['kind'];
  /** The answer was "I said it right" (a `self` answer). */
  self: boolean;
  /**
   * A pass after a recognizer miss (`CheckResult.retried`; for a dialogue: some line was). `state.firstTry[slot]` holds
   * `wrong` for it, so accuracy and the skill outcome count a first-try miss while the verdict the learner saw is `correct`.
   */
  retried?: boolean;
  /** Time between `shownAt` and `answeredAt`, when the UI passed valid timing. */
  ms?: number;
  /** A correct answer found with a hint (ADR 0020 §3): counted like `retried` by the skill outcomes, not as a first-try success. */
  hinted?: boolean;
  /** dialogue only: one entry per user task line. */
  lines?: FirstTryLine[];
  /** story only: one entry per check that was asked, in line order. */
  checks?: FirstTryCheck[];
}

export interface QueueEntry {
  /** Index into `SessionState.exercises`. */
  slot: number;
  /** 0 for the first showing, +1 for every re-queue. */
  attempt: number;
}

/**
 * Accumulated per-item outcome across all attempts in this session. `wrong` (again) and `almost` (hard) come from
 * an exercise that is the item's whole text, or a sentence the item occurs in that was almost right (`almost`) or whose diff
 * blamed this item (`wrong`); `weak` from a sentence the item only occurs in, which was missed without the diff blaming it; `hinted` from a hint that showed the item; `slow` (hard) and `easy` come from
 * answer latency. `recall` / `recognized` say what kind of exercise answered the item right (ADR 0019 §3, `EVIDENCE_OF_KIND`).
 * Precedence (decision D10): wrong > almost / slow > easy > recall (good) > recognized only (hard, recognition only) >
 * anything else (weak, hinted, a clean pass of a re-queued exercise: no grade, no evidence either way).
 */
export interface ItemOutcome {
  wrong: boolean;
  almost: boolean;
  weak: boolean;
  /**
   * Decision D10 (audit SRS-01): a hint showed this item (ADR 0020 §5), or the whole answer was found with a hint (§3). The learner
   * did not produce it from memory, and did not fail it either: no grade unless another answer of the session gives one.
   */
  hinted?: boolean;
  /** A first-try correct answer much slower than the learner's median (or a choice after 12 s): FSRS `hard`. */
  slow: boolean;
  /** A first-try correct production answer much faster than the median: FSRS `easy` when nothing else is flagged. */
  easy: boolean;
  /** ADR 0019 §3: a recall exercise (tiles, typing, saying it from the Hebrew, dictation, a spoken reply) answered the item right. */
  recall?: boolean;
  /** ADR 0019 §3: a recognition exercise (a choice, a match, a gap) answered the item right; `hard` unless recall evidence exists. */
  recognized?: boolean;
  /**
   * The item was wrong in a recall exercise (or a story's or dialogue's recall task). Without it a `wrong` came only from
   * recognition exercises (a choice, a match): a mis-tap there on a well-known word is weak evidence (`GradeContext.recognitionOnly`
   * on an `again`; bug hunt 2026-11-29).
   */
  wrongRecall?: boolean;
  /**
   * ADR 0027 §2a: the item was said aloud from memory and the recognizer heard it, on a first try with no hint (a
   * `say_he_to_ar`, or a dialogue `say` line). "I said it right" does not set it: the app did not hear the answer.
   */
  spoken?: boolean;
  /** ADR 0018 §2: why the item's first wrong first try was wrong. Absent when it was never wrong on a first try (or no reason could be told). */
  mistake?: Mistake;
  /** ADR 0018 §3: a first-try correct choice whose wrong options held this confusion partner of the item. */
  contrast?: ItemId;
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
  /**
   * `promptKey` of every slot (`exercises` order): the queue is arranged so that no two neighbours share a prompt, and
   * dropping exercises mid-lesson keeps it so (see `./repeats`). A retry is appended at the end as before, so the one
   * repeat left is a retry of the very last exercise. Absent in a state built without it.
   */
  readonly promptKeys?: readonly (string | undefined)[];
  /** `opts.msaForms`. */
  readonly msaForms?: readonly string[];
  /** `opts.contrastPartners`. */
  readonly contrastPartners?: Readonly<Record<ItemId, readonly ItemId[]>>;
  /** `opts.seed`: choice options are shown in a seeded order per showing (`presentChoices`). Absent: as authored. */
  readonly choiceSeed?: number;
}

/** The speaking kinds ("I can't speak now" drops them; a unit test never uses them). */
export const SPEAK_KINDS: ReadonlySet<Exercise['kind']> = kindsWhere('needs', (n) => n === 'speaking');
const LISTEN_KINDS: ReadonlySet<Exercise['kind']> = kindsWhere('needs', (n) => n === 'listening');

function removedByPrefs(e: Exercise, prefs: SessionPrefs): boolean {
  if (prefs.skipSpeaking) {
    if (SPEAK_KINDS.has(e.kind)) return true;
    // A dialogue with a `say` line stays (ADR 0021 §2 step 4): that line is typed and the player skips its `speak` lines.
    if (e.kind === 'dialogue' && e.lines.some((l) => isUserTaskLine(l) && l.userTask === 'speak') && !e.lines.some(isSayLine)) return true;
  }
  if (prefs.skipListening && LISTEN_KINDS.has(e.kind)) return true;
  return false;
}

/** Whether the exercise is a graded answer of its own (a story counts per check, a narrated dialogue not at all). */
function countsAsGraded(e: Exercise): boolean {
  return isGraded(e) && e.kind !== 'story' && !isUngradedNarration(e);
}

/** How much the exercise adds to `totalGraded`. */
function gradedCount(e: Exercise, prefs: SessionPrefs): number {
  return e.kind === 'story' ? storyAskedChecks(e, prefs).length : countsAsGraded(e) ? 1 : 0;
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

/** With speaking off a `say_he_to_ar` is typed instead (ADR 0017); everything else is as authored. */
/**
 * How an exercise is played under the prefs: a `say_he_to_ar` is typed when speaking is off, else said in the gender of
 * the character pictured asking it (`voicedByAsker`).
 */
function playedWith(e: Exercise, prefs: SessionPrefs): Exercise {
  if (e.kind !== 'say_he_to_ar') return e;
  return prefs.skipSpeaking ? sayHeToArAsTypeAr(e) : voicedByAsker(e);
}

/** A slot whose exercise was `usual` before the new-word rule: the kind is kept when the rule changed it. */
function replaced(exercise: Exercise, usual: Exercise, authoredIndex: number): SessionExercise {
  return { exercise, authoredIndex, ...(exercise.kind === usual.kind ? {} : { originalKind: usual.kind }) };
}

export function createSession(lesson: Lesson, prefs: SessionPrefs, opts?: SessionOptions): SessionState {
  // A word is not typed in the lesson that introduces it (Ben, 2026-12-27).
  const newWords =
    opts?.lexicon && lesson.newItems.length > 0 && !isUnitTestLessonId(lesson.id)
      ? new NewWordTyping(lesson.exercises, {
          lexicon: opts.lexicon,
          newItems: lesson.newItems,
          reviewItems: lesson.reviewItems,
          lessonId: lesson.id,
          skipListening: prefs.skipListening,
        })
      : undefined;
  const authored = lesson.exercises
    .map((exercise, authoredIndex): SessionExercise => {
      if (!newWords) return { exercise: playedWith(exercise, prefs), authoredIndex };
      // The kind it replaces is what it counts as in the challenge skills and the production share, as for a transform.
      const usual = playedWith(exercise, prefs);
      if (prefs.skipSpeaking) return replaced(newWords.playSilent(exercise), usual, authoredIndex);
      const silent = newWords.playSilent(exercise);
      const eased = newWords.play(exercise);
      const speaks = exercise.kind === 'say_he_to_ar' || exercise.kind === 'dialogue';
      return { ...replaced(eased === exercise ? usual : eased, usual, authoredIndex), ...(speaks && silent !== exercise && silent.kind !== 'type_ar' ? { silent } : {}) };
    })
    .filter((x) => !removedByPrefs(x.exercise, prefs));
  const levels = opts?.levels;
  const transform = levels !== undefined && transformsAllowed(lesson, opts?.lessonType ?? lesson.type);
  const transformed = transform
    ? transformLesson(authored.map((x) => x.exercise), levels, { lexicon: opts?.lexicon ?? {}, newItems: lesson.newItems })
    : undefined;
  const own: SessionExercise[] = transformed
    ? authored.map((x, i) => ({ ...x, exercise: transformed[i]!.exercise, originalKind: x.originalKind ?? x.exercise.kind, ui: transformed[i]!.ui }))
    : authored;
  // Warm-up first (ADR 0008 §3): as handed over (no transforms), minus what the prefs remove. The index is the
  // position in `opts.warmup`, so it stays stable when a pref drops an earlier one.
  const warm: SessionExercise[] = (opts?.warmup ?? [])
    .map((exercise, i): SessionExercise => ({ exercise: playedWith(exercise, prefs), authoredIndex: -1 - i, warmup: true }))
    .filter((x) => !removedByPrefs(x.exercise, prefs));
  const remedy: SessionExercise[] =
    opts?.remedy && (opts.remedy.exercise.kind === 'tip_card' || opts.remedy.exercise.kind === 'grammar_tip')
      ? [{ exercise: opts.remedy.exercise, authoredIndex: REMEDY_AUTHORED_INDEX, remedy: { key: opts.remedy.key, lessonId: opts.remedy.lessonId } }]
      : [];
  const seed = opts?.seed;
  const exercises = [...remedy, ...warm, ...own]
    .map((x): SessionExercise => (x.exercise.kind === 'story' ? { ...x, storyChecks: storyAskedChecks(x.exercise, prefs).length } : x))
    .map((x, slot): SessionExercise => (seed === undefined ? x : { ...x, exercise: presentChoices(x.exercise, presentationSeed(seed, slot, 0)) }));
  // A unit test is a test of the authored exercises, played exactly as authored: no neighbour separation for it.
  const promptKeys = isUnitTestLessonId(lesson.id) || isDeepLessonId(lesson.id) || opts?.authoredOrder ? undefined : exercises.map((x) => promptKey(x.exercise, opts?.lexicon));
  return {
    lessonId: lesson.id,
    exercises,
    ...(promptKeys ? { promptKeys } : {}),
    queue: (promptKeys
      ? separateRepeats(
          exercises.map((_, slot): QueueEntry => ({ slot, attempt: 0 })),
          (e) => promptKeys[e.slot],
        )
      : exercises.map((_, slot): QueueEntry => ({ slot, attempt: 0 }))) as QueueEntry[],
    cursor: 0,
    phase: 'answering',
    totalGraded: exercises.reduce((n, x) => n + gradedCount(x.exercise, prefs), 0),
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
    ...(opts?.msaForms ? { msaForms: opts.msaForms } : {}),
    ...(opts?.contrastPartners ? { contrastPartners: opts.contrastPartners } : {}),
    ...(seed === undefined ? {} : { choiceSeed: seed }),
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
 * Lesson progress 0..1. Ungraded cards (intro_card, grammar_tip, tip_card, a narrated dialogue) count once passed, so
 * the bar moves through a run of new-word cards too; graded exercises count once answered without a re-queue, and
 * a story counts its checks when it is submitted.
 *
 * `intra` (0..1) is how far the current exercise has gotten before it is submitted. A story is one slot,
 * so without this the bar sits still for the whole story. Ignored once the exercise is already in the feedback
 * phase (it is then counted in `completedGraded`, or re-queued and not counted).
 */
export function progress(state: SessionState, intra = 0): number {
  const isCard = (q: QueueEntry) => {
    const e = state.exercises[q.slot]!.exercise;
    return !countsAsGraded(e) && e.kind !== 'story';
  };
  const ungraded = state.queue.filter(isCard);
  const passed = state.queue.slice(0, state.cursor).filter(isCard).length;
  const total = state.totalGraded + ungraded.length;
  if (total === 0) return 1;
  const entry = state.phase === 'answering' ? state.queue[state.cursor] : undefined;
  // A story weighs as many as its checks, so the bar moves by that much while it is read.
  const weight = entry ? (state.exercises[entry.slot]!.storyChecks ?? 1) : 0;
  const partial = entry ? Math.min(1, Math.max(0, intra)) * weight : 0;
  return Math.min(1, (state.completedGraded + passed + partial) / total);
}

const NO_OUTCOME: ItemOutcome = { wrong: false, almost: false, weak: false, slow: false, easy: false };
const NONE_REVEALED: ReadonlySet<ItemId> = new Set();

/** ADR 0019 §3 (`evidence` in `KIND_TRAITS`). Dialogue lines and story checks go by their task (`LINE_EVIDENCE`). */
export const EVIDENCE_OF_KIND: Readonly<Record<Exercise['kind'], Evidence>> = Object.fromEntries(
  Object.entries(KIND_TRAITS).map(([kind, t]) => [kind, t.evidence]),
) as Record<Exercise['kind'], Evidence>;
const LINE_EVIDENCE: Record<string, Evidence> = { select: 'recognition', speak: 'recall', tile_build: 'recall', say: 'recall' };

/**
 * A dialogue line whose correct answer only earns `hard`: a pass after a recognizer miss (`retried`), and a `say` line answered
 * "I said it right" after the reveal (ADR 0021 §3, as `say_he_to_ar`).
 */
function lineHardOnly(line: DialogueLineOf, answer: SimpleAnswer | undefined, result: CheckResult): boolean {
  if (result.verdict !== 'correct') return false;
  return result.retried === true || (isSayLine(line) && answer?.kind === 'self');
}
type DialogueLineOf = Extract<Exercise, { kind: 'dialogue' }>['lines'][number];

function markEvidence(outcomes: Record<ItemId, ItemOutcome>, ids: readonly ItemId[], evidence: Evidence): Record<ItemId, ItemOutcome> {
  if (evidence === 'repetition') return outcomes;
  const next = { ...outcomes };
  for (const id of ids) next[id] = { ...(next[id] ?? NO_OUTCOME), ...(evidence === 'recall' ? { recall: true } : { recognized: true }) };
  return next;
}

function markSpoken(outcomes: Record<ItemId, ItemOutcome>, ids: readonly ItemId[]): Record<ItemId, ItemOutcome> {
  const next = { ...outcomes };
  for (const id of ids) next[id] = { ...(next[id] ?? NO_OUTCOME), spoken: true };
  return next;
}

function markItems(
  outcomes: Record<ItemId, ItemOutcome>,
  ids: readonly ItemId[],
  verdict: Verdict,
  evidence: Evidence = 'recall',
): Record<ItemId, ItemOutcome> {
  const next = { ...outcomes };
  for (const id of ids) {
    const prev = next[id] ?? NO_OUTCOME;
    next[id] = {
      ...prev,
      wrong: prev.wrong || verdict === 'wrong',
      almost: prev.almost || verdict === 'almost',
      ...(verdict === 'wrong' && evidence === 'recall' ? { wrongRecall: true } : {}),
    };
  }
  return next;
}

function markHinted(outcomes: Record<ItemId, ItemOutcome>, ids: readonly ItemId[]): Record<ItemId, ItemOutcome> {
  const next = { ...outcomes };
  for (const id of ids) next[id] = { ...(next[id] ?? NO_OUTCOME), hinted: true };
  return next;
}

/**
 * `credit.weak` of an `almost` answer (a typo, "I said it right", a pass after a recognizer miss) is effortful recall: `almost`
 * (hard). Of a wrong answer it is an item the diff did not blame: `weak`, no evidence either way (decision D10, audit C5).
 */
function markConstituents(
  outcomes: Record<ItemId, ItemOutcome>,
  credit: ConstituentCredit,
  verdict: Verdict,
  evidence: Evidence = 'recall',
): Record<ItemId, ItemOutcome> {
  const next = { ...outcomes };
  for (const id of credit.good) next[id] = next[id] ?? NO_OUTCOME;
  for (const id of credit.weak) next[id] = { ...(next[id] ?? NO_OUTCOME), ...(verdict === 'almost' ? { almost: true } : { weak: true }) };
  for (const id of credit.wrong) next[id] = { ...(next[id] ?? NO_OUTCOME), wrong: true, ...(evidence === 'recall' ? { wrongRecall: true } : {}) };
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
 * `evidence` (ADR 0019 §3): a first-try pass of a repetition kind credits nothing; recall and recognition mark the items.
 */
function markExercise(
  outcomes: Record<ItemId, ItemOutcome>,
  whole: readonly ItemId[],
  texts: readonly string[],
  result: Pick<CheckResult, 'verdict' | 'diff' | 'missed' | 'blamed'>,
  ctx: AnswerContext,
  latency?: LatencyFlag,
  evidence: Evidence = 'recall',
  revealed: ReadonlySet<ItemId> = NONE_REVEALED,
  requireAll = false,
  hintedAll = false,
  spoken = false,
): Record<ItemId, ItemOutcome> {
  // A clean pass of a repetition kind proves nothing; `almost` (a pass only after a recognizer miss, a typo) still grades `hard`.
  if (evidence === 'repetition' && result.verdict === 'correct') return outcomes;
  const blamed = constituentCredit(texts, result, ctx, whole, { requireAll });
  // A typed answer's word blame (decision D2) never lands on an item a hint showed (ADR 0020 §5): it keeps `hard`.
  const credit: ConstituentCredit =
    result.blamed && revealed.size > 0
      ? { ...blamed, wrong: blamed.wrong.filter((id) => !revealed.has(id)), weak: [...blamed.weak, ...blamed.wrong.filter((id) => revealed.has(id))] }
      : blamed;
  let marked = markConstituents(markItems(outcomes, whole, result.verdict, evidence), credit, result.verdict, evidence);
  if (result.verdict !== 'correct') return marked;
  // ADR 0020 §3, §5: an item a hint showed (all of them when the answer was found with a hint) was not produced from memory:
  // `hinted` (no grade, decision D10), no evidence, no latency.
  const credited = [...whole, ...credit.good];
  const shown = hintedAll ? credited : credited.filter((id) => revealed.has(id));
  const own = shown.length > 0 ? credited.filter((id) => !shown.includes(id)) : credited;
  if (shown.length > 0) marked = markHinted(marked, shown);
  marked = markEvidence(marked, own, evidence);
  if (spoken && evidence === 'recall') marked = markSpoken(marked, own);
  return latency ? markLatency(marked, own, latency) : marked;
}


function recordItems(
  outcomes: Record<ItemId, ItemOutcome>,
  exercise: Exercise,
  answer: Answer,
  result: CheckResult,
  ctx: AnswerContext,
  latency?: LatencyFlag,
  hinted = false,
  revealed: ReadonlySet<ItemId> = NONE_REVEALED,
  retry = false,
): Record<ItemId, ItemOutcome> {
  // A skipped line / exercise is not assessed: no item is credited or blamed for it.
  if (result.skipped && exercise.kind !== 'dialogue') return outcomes;
  // Decision D10: a re-queued exercise is answered after its correct answer was shown, so a clean pass of it credits
  // nothing (as a clean pass of a repetition kind); a miss or an `almost` still grades as on a first try.
  const evidenceOf = (e: Evidence): Evidence => (retry ? 'repetition' : e);
  if (exercise.kind === 'story') {
    let out = outcomes;
    if (answer.kind !== 'story') return out;
    answer.checks.forEach((c, i) => {
      const line = exercise.lines[c.line];
      const checkResult = result.lines?.[i];
      if (!line || !checkResult) return;
      const evidence: Evidence = line.check?.kind === 'build' ? 'recall' : 'recognition';
      out = markExercise(out, testedItemsOfDialogueLine(line, ctx.lexicon, ctx), [constituentTextOfDialogueLine(line, ctx.addressGender)], checkResult, ctx, undefined, evidenceOf(evidence));
    });
    return out;
  }
  if (exercise.kind === 'dialogue' && result.lines) {
    let out = outcomes;
    exercise.lines.filter(isUserTaskLine).forEach((line, i) => {
      const lineResult = result.lines![i] ?? result;
      if (lineResult.skipped) return;
      const lineAnswer = answer.kind === 'dialogue' ? answer.lines[i] : undefined;
      out = markExercise(
        out,
        testedItemsOfDialogueLine(line, ctx.lexicon, ctx),
        [constituentTextOfDialogueLine(line, ctx.addressGender)],
        lineHardOnly(line, lineAnswer, lineResult) ? { verdict: 'almost' } : lineResult,
        ctx,
        undefined,
        evidenceOf(LINE_EVIDENCE[line.userTask ?? ''] ?? 'recall'),
        revealed,
        false,
        false,
        !retry && isSayLine(line) && heardFirstTry(lineAnswer, lineResult),
      );
    });
    return out;
  }
  if (exercise.kind === 'match_pairs') {
    const missed = answer.kind === 'pairs' ? answer.missedPairs : undefined;
    let out = outcomes;
    exercise.pairs.forEach((pair, i) => {
      const v: Verdict = result.verdict === 'wrong' && (!missed || missed.includes(i)) ? 'wrong' : 'correct';
      out = markExercise(out, testedItemsOfPair(pair, ctx.lexicon, ctx), [constituentTextOfPair(pair, ctx.addressGender)], { verdict: v }, ctx, latency, evidenceOf('recognition'));
    });
    return out;
  }
  // `say_he_to_ar` and `speak_respond` answered "I said it right" (ADR 0017 §3, decision 1; decision D4 of the 2026-10-25
  // audit): a self-judgement, so the items are `hard`, not `good`.
  // A speaking pass after a recognizer miss (`retried`, `speak` / `speak_respond`) is `hard` too: not a first-try answer.
  // A correct answer found with a hint (ADR 0020 §3) grades nothing (decision D10): its items are `hinted`. A self-judged or
  // retried pass stays `hard` even after a hint (decision D4: revealing the model answer first changes nothing).
  const hardOnly = hardOutcomeOnly(exercise, answer, result);
  const hintedAll = hinted && !hardOnly && result.verdict === 'correct';
  const scope = creditScope(exercise, result, ctx);
  return markExercise(
    outcomes,
    scope.whole,
    scope.texts,
    hardOnly ? { verdict: 'almost' } : result,
    ctx,
    hardOnly || hintedAll ? undefined : latency,
    evidenceOf(EVIDENCE_OF_KIND[exercise.kind]),
    revealed,
    scope.requireAll,
    hintedAll,
    !retry && !hinted && exercise.kind === 'say_he_to_ar' && heardFirstTry(answer, result),
  );
}

/** The recognizer heard the answer and passed it, with no miss before it (ADR 0027 §2a). */
function heardFirstTry(answer: Answer | SimpleAnswer | undefined, result: CheckResult): boolean {
  return answer?.kind === 'stt' && result.verdict === 'correct' && result.retried !== true;
}

/** The items an answer is credited to: whole-text items, the texts whose constituents count, and how (see `creditScope`). */
interface CreditScope {
  whole: ItemId[];
  texts: string[];
  /** `texts` are alternatives the learner may have given: only the constituents they all share count (`ConstituentOptions`). */
  requireAll: boolean;
}

/**
 * What an answer credits (ENG-02). An exercise with one answer: its tested items and texts. With alternative answers
 * (`answerAlternatives`: `speak_respond`, `type_ar`, `tile_build` with `alsoAccept`), only the one the learner gave when the
 * check knows it (`CheckResult.matched`); otherwise ("I said it right", a wrong answer, "don't know", transliteration) only
 * what every alternative shares, so saying بدّي قهوة never credits شاي, and a miss blames no item the learner never tried.
 */
function creditScope(exercise: Exercise, result: Pick<CheckResult, 'matched'>, ctx: AnswerContext): CreditScope {
  const only = (one: Exercise): CreditScope => ({ whole: testedItems(one, ctx.lexicon, ctx), texts: constituentTexts(one, ctx), requireAll: false });
  const own = creditingAlternatives(exercise, ctx);
  if (!own) return only(exercise);
  if (result.matched !== undefined) {
    // A variant spelling that credits nothing (البوسطة for بوسطة) stands for the first answer.
    const said = narrowToAlternative(exercise, result.matched, ctx.addressGender);
    return only(creditedItems(said, ctx).length > 0 ? said : narrowToAlternative(exercise, 0, ctx.addressGender));
  }
  if (own.length === 1) return only(own[0]!);
  const wholes = own.map((one) => testedItems(one, ctx.lexicon, ctx));
  return {
    whole: wholes[0]!.filter((id) => wholes.every((w) => w.includes(id))),
    texts: own.flatMap((one) => constituentTexts(one, ctx)),
    requireAll: true,
  };
}

// ---- learning signals (ADR 0018 §2-§3) ------------------------------------------------------------

/** The items one answer marks wrong: its whole-text items when it is wrong, plus the sentence items the diff blames. */
function blamedBy(
  whole: readonly ItemId[],
  texts: readonly string[],
  result: Pick<CheckResult, 'verdict' | 'diff' | 'missed' | 'blamed'>,
  ctx: AnswerContext,
  requireAll = false,
): ItemId[] {
  const credit = constituentCredit(texts, result, ctx, whole, { requireAll });
  return [...new Set([...(result.verdict === 'wrong' ? whole : []), ...credit.wrong])];
}

/** Puts `m` on the blamed items that have no mistake yet; only the confused item keeps `otherItemId`, the rest are `other`. */
function markMistake(outcomes: Record<ItemId, ItemOutcome>, blamed: readonly ItemId[], m: ClassifiedMistake | undefined): Record<ItemId, ItemOutcome> {
  if (!m) return outcomes;
  for (const id of blamed) {
    const prev = outcomes[id];
    if (!prev || prev.mistake) continue;
    const mistake: Mistake =
      m.type !== 'confusion' ? { type: m.type } : id === m.itemId && m.otherItemId ? { type: 'confusion', otherItemId: m.otherItemId } : { type: 'other' };
    outcomes[id] = { ...prev, mistake };
  }
  return outcomes;
}

/** Item ids of the WRONG options of a choice exercise (Arabic options by their text, Hebrew options by meaning). */
function wrongOptionItems(exercise: Exercise, ctx: AnswerContext): ItemId[] {
  const heItems = (he: string) => {
    const key = normalizeHeMeaning(he);
    return key === '' ? [] : Object.values(ctx.lexicon).filter((i) => i.he.some((h) => normalizeHeMeaning(h) === key)).map((i) => i.id);
  };
  switch (exercise.kind) {
    case 'translate_select':
    case 'what_would_you_say':
      return exercise.options.flatMap((o, i) => (i === exercise.answer ? [] : itemsForArabic(allForms(o).map((f) => f.ar), ctx.lexicon)));
    case 'fill_gap':
      return exercise.options.flatMap((o, i) => (i === exercise.answer ? [] : itemsForArabic([o], ctx.lexicon)));
    case 'listen_select':
    case 'read_select':
      return exercise.options.flatMap((o, i) => (i === exercise.answer ? [] : heItems(o)));
    default:
      return [];
  }
}

/** A first-try correct choice that put an item next to its confusion partner: the partner is recorded as `contrast`. */
function markContrast(
  outcomes: Record<ItemId, ItemOutcome>,
  exercise: Exercise,
  result: CheckResult,
  ctx: AnswerContext,
  partners: Readonly<Record<ItemId, readonly ItemId[]>> | undefined,
): Record<ItemId, ItemOutcome> {
  if (!partners || result.verdict !== 'correct') return outcomes;
  const tested = testedItems(exercise, ctx.lexicon, ctx).filter((id) => Object.hasOwn(partners, id));
  if (tested.length === 0) return outcomes;
  const options = new Set(wrongOptionItems(exercise, ctx));
  for (const id of tested) {
    const partner = partners[id]!.find((p) => options.has(p));
    const prev = outcomes[id];
    if (partner && prev) outcomes[id] = { ...prev, contrast: partner };
  }
  return outcomes;
}

type SignalContext = AnswerContext & { msaForms?: readonly string[] | undefined };

/** The first-try signals of one answer on top of its item outcomes: mistake types and contrast credit. */
function recordSignals(
  outcomes: Record<ItemId, ItemOutcome>,
  exercise: Exercise,
  answer: Answer,
  result: CheckResult,
  signalCtx: SignalContext,
  partners: Readonly<Record<ItemId, readonly ItemId[]>> | undefined,
): Record<ItemId, ItemOutcome> {
  const { msaForms, ...ctx } = signalCtx;
  const mctx = msaForms ? { ...ctx, msaForms } : ctx;
  if (result.skipped && exercise.kind !== 'dialogue') return outcomes;
  if (exercise.kind === 'story') {
    if (answer.kind !== 'story') return outcomes;
    answer.checks.forEach((c, i) => {
      const line = exercise.lines[c.line];
      const r = result.lines?.[i];
      if (!line || !r || r.verdict !== 'wrong') return;
      const blamed = blamedBy(testedItemsOfDialogueLine(line, ctx.lexicon, ctx), [constituentTextOfDialogueLine(line, ctx.addressGender)], r, ctx);
      markMistake(outcomes, blamed, classifyStoryCheckMistake(line, c.answer, r, blamed, mctx));
    });
    return outcomes;
  }
  if (exercise.kind === 'dialogue') {
    if (answer.kind !== 'dialogue' || !result.lines) return outcomes;
    exercise.lines.filter(isUserTaskLine).forEach((line, i) => {
      const r = result.lines![i];
      const a = answer.lines[i];
      if (!r || !a || r.verdict !== 'wrong' || r.skipped) return;
      const blamed = blamedBy(testedItemsOfDialogueLine(line, ctx.lexicon, ctx), [constituentTextOfDialogueLine(line, ctx.addressGender)], r, ctx);
      markMistake(outcomes, blamed, classifyLineMistake(line, a, r, blamed, mctx));
    });
    return outcomes;
  }
  if (exercise.kind === 'match_pairs') return outcomes;
  if (result.verdict !== 'wrong') return markContrast(outcomes, exercise, result, ctx, partners);
  const scope = creditScope(exercise, result, ctx);
  const blamed = blamedBy(scope.whole, scope.texts, result, ctx, scope.requireAll);
  return markMistake(outcomes, blamed, classifyMistake(exercise, answer, result, blamed, mctx));
}

/** The kinds whose "I said it right" grades `hard`: a recall the learner judged themselves (ADR 0017 decision 1, audit D4). */
const SELF_GRADED_HARD: ReadonlySet<string> = new Set(['say_he_to_ar', 'speak_respond']);

/**
 * True when a correct answer only earns `hard` for the items it tests: "I said it right" on `say_he_to_ar` (the learner
 * judged after seeing and hearing the answer, ADR 0017 decision 1) and on `speak_respond` (decision D4 of the 2026-10-25
 * audit: the same `hard` whether or not the model answer was revealed first, so not looking pays nothing), and a speaking
 * pass after a recognizer miss (`retried`).
 */
function hardOutcomeOnly(exercise: Exercise, answer: Answer, result: CheckResult): boolean {
  if (result.verdict !== 'correct') return false;
  return result.retried === true || (SELF_GRADED_HARD.has(exercise.kind) && answer.kind === 'self');
}

/** Milliseconds between `shownAt` and `answeredAt`; `undefined` when there is no usable timing. */
function elapsedMs(timing: AnswerTiming | undefined): number | undefined {
  if (!timing) return undefined;
  const ms = timing.answeredAt - timing.shownAt;
  return Number.isFinite(ms) && ms >= 0 ? ms : undefined;
}

function firstTryInfoOf(exercise: Exercise, answer: Answer, result: CheckResult, ctx: AnswerContext, ms: number | undefined, hinted = false): FirstTryInfo {
  const info: FirstTryInfo = {
    kind: exercise.kind,
    self: answer.kind === 'self',
    ...(result.retried ? { retried: true } : {}),
    ...(hinted ? { hinted: true } : {}),
    ...(ms === undefined ? {} : { ms }),
  };
  if (exercise.kind === 'story' && answer.kind === 'story' && result.lines) {
    return {
      ...info,
      checks: answer.checks.flatMap((c, i): FirstTryCheck[] => {
        const line = exercise.lines[c.line];
        const checkResult = result.lines![i];
        if (!line?.check || !checkResult) return [];
        const whole = testedItemsOfDialogueLine(line, ctx.lexicon, ctx);
        const credit = constituentCredit([constituentTextOfDialogueLine(line, ctx.addressGender)], checkResult, ctx, whole);
        return [{ line: c.line, check: line.check.kind, verdict: checkResult.verdict, items: [...new Set([...whole, ...credit.wrong, ...credit.weak])] }];
      }),
    };
  }
  if (exercise.kind !== 'dialogue' || !result.lines) return info;
  return {
    ...info,
    lines: exercise.lines.filter(isUserTaskLine).map((line, i) => {
      const lineResult = result.lines![i] ?? result;
      if (lineResult.skipped) return { verdict: 'correct', userTask: line.userTask!, self: false, items: [], skipped: true };
      const whole = testedItemsOfDialogueLine(line, ctx.lexicon, ctx);
      const lineAnswer = answer.kind === 'dialogue' ? answer.lines[i] : undefined;
      // A sentence is rarely a lexicon item itself: also keep the items inside it that this miss would put at risk.
      const credit = constituentCredit([constituentTextOfDialogueLine(line, ctx.addressGender)], lineHardOnly(line, lineAnswer, lineResult) ? { verdict: 'almost' } : lineResult, ctx, whole);
      return {
        verdict: lineResult.verdict,
        userTask: line.userTask!,
        self: lineAnswer?.kind === 'self',
        ...(isSayLine(line) && lineAnswer?.kind === 'typed' ? { typed: true } : {}),
        ...(lineResult.retried ? { retried: true } : {}),
        items: [...new Set([...whole, ...credit.wrong, ...credit.weak])],
      };
    }),
  };
}

/**
 * Whether a wrong verdict puts the exercise back at the end of the queue. `match_pairs` is finished once every pair is
 * matched; a `dialogue` and a `story` are fixed IN PLACE by the player (a wrong line / check is answered again right there,
 * ADR 0014 §4, amended 2026-10-18), so replaying them from line 1 would repeat the whole scene for one miss. Their grade
 * stays the learner's FIRST attempt per line / check. A missed dialogue `say` line (ADR 0021) does not re-queue the dialogue
 * either (§3, amended 2026-10-23: the replay was long and tiring); its items are graded `again`, so FSRS brings them back
 * in warm-ups and reviews.
 */
export function requeuesWhenWrong(kind: Exercise['kind']): boolean {
  return kindTraits(kind).requeues;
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
/**
 * The context a slot is checked and credited in. A warm-up slot (ADR 0008 §3) is a review: `buildReviewLesson` took it from
 * any played lesson for items the learner already has, also from a lesson that comes later in the course than this one (a
 * catch-up lesson, ADR 0023, is played after the units that follow it). It is graded as a review is, without the lesson's
 * `introducedBefore`, which rejects every item introduced after this lesson: in u08.l10 the u33 match of فاهم عليّ؟, عارف,
 * شايف and سامع credited only فاهم, so the items it was picked for were never graded, stayed due and opened every catch-up
 * lesson again (Ben, 2026-12-14). No card is created early: the app grades warm-up-only items `existingOnly`.
 */
export function slotContext(slot: Pick<SessionExercise, 'warmup'>, ctx: AnswerContext): AnswerContext {
  if (!slot.warmup || !ctx.introducedBefore) return ctx;
  const { introducedBefore: _lessonOnly, ...review } = ctx;
  return review;
}

export function submit(
  state: SessionState,
  answer: Answer,
  lessonCtx: AnswerContext,
  timing?: AnswerTiming,
  opts?: SubmitOptions,
): { state: SessionState; result: CheckResult } {
  const cur = current(state);
  if (!cur) throw new Error('Session is finished');
  if (state.phase !== 'answering') throw new Error('Current exercise already answered; call advance()');
  if (!isGraded(cur.exercise)) throw new Error(`${cur.exercise.kind} is not graded; call advance()`);
  const ctx = slotContext(cur, lessonCtx);

  const result = checkAnswer(cur.exercise, answer, ctx);
  const requeue = requeuesWhenWrong(cur.exercise.kind) && result.verdict === 'wrong';
  const first = cur.attempt === 0;
  // A story is graded per check and a narrated dialogue not at all: neither has a slot verdict in `firstTry`.
  const story = cur.exercise.kind === 'story';
  const narration = isUngradedNarration(cur.exercise);
  // Nothing to assess on the first attempt (all skipped): the exercise is out of the accuracy / progress counts.
  const unassessed = first && result.skipped === true;
  // A hint matters only for a correct, assessed answer of a single-verdict exercise (ADR 0020 §3).
  const hinted = opts?.hinted === true && result.verdict === 'correct' && !result.skipped && !story && !narration;
  // ADR 0020 §5: the items a hint showed in a production exercise (a dialogue applies them line by line).
  const revealed: ReadonlySet<ItemId> = !story && !narration && !result.skipped ? new Set(opts?.hintedItems ?? []) : NONE_REVEALED;
  const usedHint = hinted || (revealed.size > 0 && result.verdict !== 'wrong');
  // A pass after a recognizer miss (`result.retried`) is recorded as a first-try miss: the learner saw success, the engine counts it.
  const firstTry =
    first && !unassessed && !story && !narration ? { ...state.firstTry, [cur.slot]: result.retried ? ('wrong' as const) : result.verdict } : state.firstTry;
  // A skipped answer assessed nothing, so it neither extends nor breaks the run (`almost` holds it too).
  const stepRun = (run: number, verdict: Verdict, skipped?: boolean) =>
    verdict === 'wrong' ? 0 : verdict === 'correct' && !skipped ? run + 1 : run;
  let correctRun = state.correctRun;
  let longestCorrectRun = state.longestCorrectRun;
  if (story) {
    for (const check of result.lines ?? []) {
      correctRun = stepRun(correctRun, check.verdict);
      longestCorrectRun = Math.max(longestCorrectRun, correctRun);
    }
  } else if (!narration) {
    // A retried pass neither extends nor breaks the run (like `almost`): it was a pass, but not a first-try one.
    correctRun = stepRun(correctRun, result.verdict, result.skipped || result.retried || usedHint);
    longestCorrectRun = Math.max(longestCorrectRun, correctRun);
  }
  const asked = story ? (result.lines?.length ?? 0) : 0;
  const ms = elapsedMs(timing);
  const latency =
    first && result.verdict === 'correct' && !result.skipped && !result.retried && !usedHint && ms !== undefined
      ? latencyFlag(cur.exercise.kind, ms, state.medianLatencyMs?.[cur.exercise.kind])
      : undefined;
  return {
    result,
    state: {
      ...state,
      phase: 'feedback',
      lastResult: result,
      queue: requeue ? [...state.queue, { slot: cur.slot, attempt: cur.attempt + 1 }] : state.queue,
      totalGraded: state.totalGraded - (unassessed ? 1 : 0) + (story ? asked - (cur.storyChecks ?? asked) : 0),
      completedGraded: state.completedGraded + (story ? asked : requeue || unassessed || narration ? 0 : 1),
      firstTry,
      firstTryInfo: first ? { ...state.firstTryInfo, [cur.slot]: firstTryInfoOf(cur.exercise, answer, result, ctx, ms, usedHint) } : state.firstTryInfo,
      itemOutcomes: first
        ? recordSignals(recordItems({ ...state.itemOutcomes }, cur.exercise, answer, result, ctx, latency, hinted, revealed), cur.exercise, answer, result, { ...ctx, msaForms: state.msaForms }, state.contrastPartners)
        : recordItems({ ...state.itemOutcomes }, cur.exercise, answer, result, ctx, latency, hinted, revealed, true),
      ...(state.itemSources ? { itemSources: sourcesAfter(state.itemSources, cur, answer, result, ctx) } : {}),
      attempts: state.attempts + 1,
      correctRun,
      longestCorrectRun,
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

/**
 * Move to the next queue entry. Allowed after submit(), or directly for intro_card / grammar_tip. With a `choiceSeed`, a
 * re-queued choice exercise is shown again in a new option order (QA-01): the slot is re-presented as the retry comes up,
 * never while its feedback is still on screen.
 */
export function advance(state: SessionState): SessionState {
  const cur = current(state);
  if (!cur) return state;
  if (state.phase === 'answering' && isGraded(cur.exercise)) {
    throw new Error('Graded exercise not answered yet; call submit() first');
  }
  const cursor = state.cursor + 1;
  const next = state.queue[cursor];
  const seed = state.choiceSeed;
  const exercises =
    seed !== undefined && next && next.attempt > 0
      ? state.exercises.map((x, slot) =>
          slot === next.slot ? { ...x, exercise: presentChoices(x.exercise, presentationSeed(seed, slot, next.attempt)) } : x,
        )
      : state.exercises;
  return { ...state, exercises, cursor, phase: 'answering', lastResult: undefined };
}

/** `separateRepeats` over the part of the queue the learner has not reached yet, from index `from`. */
function spreadQueue(state: SessionState, queue: readonly QueueEntry[], from: number): readonly QueueEntry[] {
  const keys = state.promptKeys;
  return keys ? separateRepeats(queue, (e) => keys[e.slot], from) : queue;
}

function dropFromHere(state: SessionState, kinds: ReadonlySet<Exercise['kind']>): SessionState {
  const keepFrom = state.phase === 'feedback' ? state.cursor + 1 : state.cursor;
  const removedSlots = new Set<number>();
  const rest = state.queue.slice(keepFrom).filter((entry) => {
    const drop = kinds.has(state.exercises[entry.slot]!.exercise.kind);
    if (drop) removedSlots.add(entry.slot);
    return !drop;
  });

  // Only slots that were never answered (no firstTry entry) should reduce totalGraded.
  // Slots with firstTry entries are already counted in completedGraded or will be once answered.
  const unansweredRemovedCount = Array.from(removedSlots).filter((slot) => !Object.hasOwn(state.firstTry, slot)).length;
  // Slots that were already answered but are now dropped should be marked as completed.
  const answeredRemovedCount = removedSlots.size - unansweredRemovedCount;

  return {
    ...state,
    queue: spreadQueue(state, [...state.queue.slice(0, keepFrom), ...rest], keepFrom),
    totalGraded: state.totalGraded - unansweredRemovedCount,
    completedGraded: state.completedGraded + answeredRemovedCount,
  };
}

/**
 * "I can't speak now" mid-lesson (lesson-player.md): drops every speak / speak_respond exercise that has not
 * been answered yet, including the current one, so they don't count toward progress or accuracy.
 * Dialogues stay; the player skips their speak lines. A `say_he_to_ar` that has not been answered yet (or is queued for a
 * retry) is not dropped but becomes a `type_ar` with the same answers (ADR 0017), the current one included: the
 * player then shows typing for it, and it keeps counting toward progress and accuracy. One with a new word of the lesson
 * becomes tiles or a choice instead (`SessionExercise.silent`).
 */
export function skipSpeakingFromHere(state: SessionState): SessionState {
  const dropped = dropFromHere(state, SPEAK_KINDS);
  const keepFrom = dropped.phase === 'feedback' ? dropped.cursor + 1 : dropped.cursor;
  const slots = new Set(dropped.queue.slice(keepFrom).map((q) => q.slot));
  // The dialogue on screen keeps its lines (some may be answered already); a later one takes its silent form.
  const open = dropped.phase === 'answering' ? dropped.queue[dropped.cursor]?.slot : undefined;
  const silentOf = (x: SessionExercise, slot: number): Exercise => {
    if (!slots.has(slot)) return x.exercise;
    if (x.exercise.kind === 'say_he_to_ar') return x.silent ?? sayHeToArAsTypeAr(x.exercise);
    return x.exercise.kind === 'dialogue' && slot !== open ? (x.silent ?? x.exercise) : x.exercise;
  };
  if (dropped.exercises.every((x, slot) => silentOf(x, slot) === x.exercise)) return dropped;
  return {
    ...dropped,
    exercises: dropped.exercises.map((x, slot) => {
      const exercise = silentOf(x, slot);
      if (exercise === x.exercise) return x;
      const { silent: _silent, ...rest } = x;
      return { ...rest, exercise };
    }),
  };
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
  if (n === 5) return 'חמש ברצף!';
  if (n === 10) return 'עשר ברצף, אין עליך!';
  return `${n} ברצף!`;
}
