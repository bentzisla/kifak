import { extraLessonOrder, lessonOrder, type CourseBundle, type Exercise, type ItemId, type Lesson } from '@app/content-schema';
import { isProductionKind } from '../challenge/skills';
import { introducedByLesson, testedItems } from '../engine/answers';
import { constituentMatches, constituentTexts } from '../engine/constituents';
import { SPEAK_KINDS } from '../engine/session';
import { unitTestLessonId } from '../engine/unittest';
import type { SessionSummary } from '../engine/finish';
import { hash, rng, shuffle } from '../practice/rng';
import { REVIEW_EXCLUDED_KINDS } from '../practice/review';
import { stepIdOf } from '../sync/stepId';
import type { StepId } from '../sync/types';
import { unitIdOfLessonId, type PathStep } from './path';

export { UNIT_TEST_LESSON_PREFIX, isUnitTestLessonId, unitIdOfUnitTest, unitTestLessonId } from '../engine/unittest';

/**
 * Test-out / fast track (ADR 0008 §6): two good lessons in a row offer to jump over the rest of a unit, to its
 * checkpoint or, when it has none, to a unit test. Pure: the app records the lesson runs and the completion.
 * All thresholds are the constants below, so tuning is a one-line change.
 */

/** A lesson run counts toward the offer at this first-try accuracy or better. */
export const TESTOUT_MIN_ACCURACY = 0.95;
/** ... when production exercises are at least this share of its graded exercises. */
export const TESTOUT_MIN_PRODUCTION_SHARE = 0.5;
/** This many consecutive qualifying lessons of one unit make the offer. */
export const TESTOUT_RUNS = 2;
/** Exercises in a unit test. */
export const UNIT_TEST_SIZE = 12;
/** First-try accuracy that passes a unit test. */
export const UNIT_TEST_PASS_SCORE = 0.85;
/** A unit with fewer eligible exercises than this has no unit test. */
export const UNIT_TEST_MIN_EXERCISES = 8;

/** One finished lesson play, as the app knows it from the session it just recorded and the event log. */
export type LessonRun = { lessonId: string; accuracy: number; graded: number; productionGraded: number };

/** Graded production exercises of a finished session: its `skillOutcomes` of a production exercise (`isProductionKind`, so dictation counts; 0 when it has none). */
export function productionGradedOf(summary: Pick<SessionSummary, 'skillOutcomes'>): number {
  return summary.skillOutcomes?.filter((o) => o.production ?? o.skill === 'production').length ?? 0;
}

/**
 * The run of a finished lesson. `graded` and `productionGraded` both count `skillOutcomes` (one per graded first try,
 * one per user line of a dialogue), so the production share is never above 1; without outcomes, `summary.graded`.
 */
export function lessonRunOf(lessonId: string, summary: Pick<SessionSummary, 'accuracy' | 'graded' | 'skillOutcomes'>): LessonRun {
  const graded = summary.skillOutcomes ? summary.skillOutcomes.length : summary.graded;
  return { lessonId, accuracy: summary.accuracy, graded, productionGraded: productionGradedOf(summary) };
}

export type TestOutTarget = { kind: 'checkpoint'; unitId: string } | { kind: 'unittest'; unitId: string };
export type TestOutOffer = {
  unitId: string;
  target: TestOutTarget;
  /** The unit's lesson steps not yet completed, in path order: what passing completes. Never empty. */
  skips: PathStep[];
};

type LessonStep = Extract<PathStep, { kind: 'lesson' }>;

/** The unit's lesson steps, in path order. */
function lessonStepsOf(steps: readonly PathStep[], unitId: string): LessonStep[] {
  return steps.filter((s): s is LessonStep => s.kind === 'lesson' && unitIdOfLessonId(s.lessonId) === unitId);
}

function qualifies(run: LessonRun): boolean {
  return (
    Number.isFinite(run.accuracy) &&
    run.accuracy >= TESTOUT_MIN_ACCURACY &&
    Number.isFinite(run.graded) &&
    run.graded > 0 &&
    run.productionGraded / run.graded >= TESTOUT_MIN_PRODUCTION_SHARE
  );
}

/**
 * The offer after a lesson, or null. `runs` are the learner's latest lesson plays, oldest first (the app passes the
 * last few). Qualifies when the last `TESTOUT_RUNS` runs are lessons of the same unit, consecutive in path order
 * (a replay of the same lesson twice does not count), each with accuracy >= 0.95 and graded > 0 and
 * productionGraded / graded >= 0.5, and the unit still has incomplete lesson steps.
 *
 * The target is the unit's checkpoint when the PATH has a checkpoint step for it (`buildPath` adds one for every unit
 * whose data has a `checkpoint`; `course.sections[].checkpoint` is only section metadata) and that step is not done yet.
 * Otherwise it is the unit test, which needs a buildable one (`buildUnitTest` non-null), else null.
 */
export function testOutOffer(input: {
  bundle: CourseBundle;
  steps: readonly PathStep[];
  completed: ReadonlySet<StepId>;
  runs: readonly LessonRun[];
}): TestOutOffer | null {
  const { bundle, steps, completed, runs } = input;
  if (runs.length < TESTOUT_RUNS) return null;
  const recent = runs.slice(-TESTOUT_RUNS);
  if (!recent.every(qualifies)) return null;

  const unitId = unitIdOfLessonId(recent[recent.length - 1]!.lessonId);
  if (unitId === undefined) return null;
  const unitSteps = lessonStepsOf(steps, unitId);
  const at = recent.map((r) => unitSteps.findIndex((s) => s.lessonId === r.lessonId));
  if (at.some((i, k) => i < 0 || (k > 0 && i !== at[k - 1]! + 1))) return null;

  const skips = unitSteps.filter((s) => !completed.has(stepIdOf(s)));
  if (skips.length === 0) return null;

  const checkpoint: PathStep = { kind: 'checkpoint', unitId };
  const checkpointOpen = steps.some((s) => s.kind === 'checkpoint' && s.unitId === unitId) && !completed.has(stepIdOf(checkpoint));
  if (checkpointOpen) return { unitId, target: { kind: 'checkpoint', unitId }, skips };
  if (buildUnitTest(bundle, unitId, 0) === null) return null;
  return { unitId, target: { kind: 'unittest', unitId }, skips };
}

// ---- the unit test --------------------------------------------------------------------------------

/** Kinds a unit test never uses: teaching-only cards, dialogues and stories (as in a review), and speaking (the test is silent). */
const EXCLUDED_KINDS: ReadonlySet<Exercise['kind']> = new Set([...REVIEW_EXCLUDED_KINDS, ...SPEAK_KINDS]);

/** A unit test passes at `UNIT_TEST_PASS_SCORE` first-try accuracy or better. */
export function passesUnitTest(accuracy: number): boolean {
  return accuracy >= UNIT_TEST_PASS_SCORE;
}

interface Candidate {
  exercise: Exercise;
  /** The authored lesson it comes from. */
  lessonId: string;
}

/** The eligible exercises of one lesson, split by whether the learner builds or types Arabic. */
interface LessonPool {
  production: Candidate[];
  recognition: Candidate[];
}

/** Eligible exercises per lesson of the unit; `real_life` and `story` lessons (many valid answers) contribute none. */
function unitTestPools(bundle: CourseBundle, unitId: string): LessonPool[] {
  const unit = bundle.units.find((u) => u.id === unitId);
  if (!unit) return [];
  const enabled = new Set<string>(bundle.course.enabledExerciseKinds);
  return unit.lessonsData
    .filter((lesson) => lesson.type !== 'real_life' && lesson.type !== 'story')
    .map((lesson) => {
      const pool: LessonPool = { production: [], recognition: [] };
      for (const exercise of lesson.exercises) {
        if (EXCLUDED_KINDS.has(exercise.kind) || !enabled.has(exercise.kind)) continue;
        (isProductionKind(exercise.kind) ? pool.production : pool.recognition).push({ exercise, lessonId: lesson.id });
      }
      return pool;
    });
}

/**
 * The unit test lesson: id `unittest.<unitId>`, type `frame`, no new items, `reviewItems` = the items its exercises
 * test. `UNIT_TEST_SIZE` authored exercises from the unit's lessons: production kinds (tile_build, type_ar,
 * type_translit, listen_type) first, spread round-robin over the lessons that have some, then, when fewer than that
 * exist, recognition exercises (translate_select, listen_select, match_pairs ...) the same way. The picks and the
 * final order are a seeded shuffle, so the same seed gives the same test. Never used: intro cards, tips, dialogues,
 * speaking, exercises of `real_life` and `story` lessons, kinds the course does not enable. `null` for an unknown unit or when
 * fewer than `UNIT_TEST_MIN_EXERCISES` exercises are eligible. Authored exercises only: no transform is ever applied.
 */
export function buildUnitTest(bundle: CourseBundle, unitId: string, seed: string | number): Lesson | null {
  const pools = unitTestPools(bundle, unitId);
  const eligible = pools.reduce((n, p) => n + p.production.length + p.recognition.length, 0);
  if (eligible < UNIT_TEST_MIN_EXERCISES) return null;

  const id = unitTestLessonId(unitId);
  const rand = rng(hash(`${id}|${seed}`));
  // A shuffled lesson order, so the lessons that lose out in a last, partial round are not always the same.
  const lessons = shuffle(pools, rand).map((p) => ({
    production: shuffle(p.production, rand),
    recognition: shuffle(p.recognition, rand),
  }));
  const picked: Candidate[] = [];
  for (const key of ['production', 'recognition'] as const) {
    for (let round = 0; picked.length < UNIT_TEST_SIZE; round++) {
      const row = lessons.flatMap((p) => p[key][round] ?? []);
      if (row.length === 0) break;
      picked.push(...row.slice(0, UNIT_TEST_SIZE - picked.length));
    }
  }

  const order = lessonOrder(bundle);
  // The test is made of path lessons: a word only an extension lesson teaches is never one of its items (ADR 0035 §3).
  const extraLessons = extraLessonOrder(bundle);
  const introducedBefore = new Map<string, (itemId: ItemId) => boolean>();
  const reviewItems: ItemId[] = [];
  const exercises = shuffle(picked, rand).map((c) => {
    if (!introducedBefore.has(c.lessonId)) introducedBefore.set(c.lessonId, introducedByLesson(bundle.lexicon, order, c.lessonId, { extraLessons }));
    const accepted = introducedBefore.get(c.lessonId)!;
    // Whole-text matches plus the words / chunks occurring inside the exercise sentences (constituent credit, ADR 0008).
    const inside = constituentTexts(c.exercise, { lexicon: bundle.lexicon, addressGender: 'm' }).flatMap((t) => [...constituentMatches(t, bundle.lexicon).keys()]);
    for (const item of [...testedItems(c.exercise, bundle.lexicon, { introducedBefore: accepted }), ...inside.filter(accepted)]) {
      if (!reviewItems.includes(item)) reviewItems.push(item);
    }
    return c.exercise;
  });
  return { id, type: 'frame', newItems: [], reviewItems, exercises };
}

/**
 * What passing (a unit test, or a checkpoint reached by test-out) completes: the unit's lesson steps not yet
 * completed, in path order, and their `newItems` (deduplicated, in that order). The app grades the ones the test did not
 * touch `again` (ADR 0019 §4): they were never shown, so their first review starts with the intro card (`isUnlearned`).
 * The checkpoint step itself is not included: the checkpoint is played, or already done.
 */
export function testOutCompletion(input: {
  bundle: CourseBundle;
  steps: readonly PathStep[];
  completed: ReadonlySet<StepId>;
  unitId: string;
}): { steps: PathStep[]; newItems: ItemId[] } {
  const { bundle, steps, completed, unitId } = input;
  const lessons = new Map(bundle.units.flatMap((u) => u.lessonsData).map((l) => [l.id, l]));
  const remaining = lessonStepsOf(steps, unitId).filter((s) => !completed.has(stepIdOf(s)));
  const newItems = [...new Set(remaining.flatMap((s) => lessons.get(s.lessonId)?.newItems ?? []))];
  return { steps: remaining, newItems };
}
