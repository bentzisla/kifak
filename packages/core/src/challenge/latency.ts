import type { Exercise } from '@app/content-schema';
import { PRODUCTION_KINDS } from './skills';

/**
 * Latency-aware grading (ADR 0008 §5). The UI passes `shownAt` / `answeredAt` (ms epoch); a first-try correct answer
 * that was much faster or slower than the learner's own median for that exercise kind gets a different FSRS grade.
 * Pure: nothing reads a clock. All thresholds are the constants below, so tuning is a one-line change.
 */

/** A first-try correct production answer faster than this share of the learner's median -> `easy`. */
export const EASY_BELOW_MEDIAN = 0.5;
/** A first-try correct answer slower than this multiple of the median -> `hard`. */
export const HARD_ABOVE_MEDIAN = 2.5;
/** A first-try correct choice answer after more than this many ms -> `hard`, even without a median. */
export const CHOICE_HARD_MS = 12_000;

/** Kinds where the learner builds or types Arabic (`PRODUCTION_KINDS`): they can be graded `easy` when fast. */
export const LATENCY_PRODUCTION_KINDS: ReadonlySet<Exercise['kind']> = new Set([...PRODUCTION_KINDS].filter((k) => k !== 'say_he_to_ar'));

/** Kinds where the learner picks one option: they are `hard` after `CHOICE_HARD_MS` even without a median. */
export const LATENCY_CHOICE_KINDS: ReadonlySet<Exercise['kind']> = new Set<Exercise['kind']>([
  'listen_select',
  'read_select',
  'translate_select',
  'what_would_you_say',
  'fill_gap',
]);

/** A median needs at least this many first-try correct samples of a kind before `medianLatenciesByKind` reports it. */
export const MEDIAN_MIN_SAMPLES = 5;
/** `medianLatenciesByKind` looks at the most recent samples of a kind only. */
export const MEDIAN_WINDOW = 50;

/** One first-try answer's time, as `finishSession` reports it and the app stores it. */
export interface LatencySample {
  /** The kind the learner saw (after any challenge transform). */
  kind: Exercise['kind'];
  ms: number;
  firstTryCorrect: boolean;
}

/** `easy` = fast production answer; `slow` = the answer was slow (graded `hard`). */
export type LatencyFlag = 'easy' | 'slow';

/**
 * Which latency flag a FIRST-TRY CORRECT answer of `kind` taking `ms` earns, or `undefined` for none.
 * `median` is the learner's median for that kind; without one (or when it is not > 0) only the choice rule applies.
 * A dialogue or a story is never flagged: its time is dominated by reading and listening to the story.
 */
export function latencyFlag(kind: Exercise['kind'], ms: number, median?: number): LatencyFlag | undefined {
  // `say_he_to_ar` (ADR 0017 §3) is timed by the recognizer, not by the learner: no latency grade, slow or easy.
  if (kind === 'dialogue' || kind === 'story' || kind === 'say_he_to_ar' || !Number.isFinite(ms) || ms < 0) return undefined;
  const hasMedian = median !== undefined && Number.isFinite(median) && median > 0;
  if (hasMedian && ms > HARD_ABOVE_MEDIAN * median) return 'slow';
  if (LATENCY_CHOICE_KINDS.has(kind) && ms > CHOICE_HARD_MS) return 'slow';
  if (hasMedian && LATENCY_PRODUCTION_KINDS.has(kind) && ms < EASY_BELOW_MEDIAN * median) return 'easy';
  return undefined;
}

/** Median of a latency history (plain ms numbers or samples). `undefined` when there is nothing usable. */
export function medianLatency(history: readonly (number | { ms: number })[]): number | undefined {
  const values = history
    .map((h) => (typeof h === 'number' ? h : h.ms))
    .filter((v) => Number.isFinite(v) && v >= 0)
    .sort((a, b) => a - b);
  if (values.length === 0) return undefined;
  const mid = Math.floor(values.length / 2);
  return values.length % 2 === 1 ? values[mid]! : (values[mid - 1]! + values[mid]!) / 2;
}

export interface MedianOptions {
  /** Default `MEDIAN_MIN_SAMPLES`. */
  minSamples?: number;
  /** Most recent samples of a kind that are used. Default `MEDIAN_WINDOW`. */
  window?: number;
}

/**
 * Personal median per exercise kind from a chronological history (oldest first), ready to pass as
 * `createSession`'s `medianLatencyMs`. Only first-try correct samples are a baseline (a wrong answer's time says
 * nothing about fluency), and a kind with fewer than `minSamples` of them is left out.
 */
export function medianLatenciesByKind(
  history: readonly LatencySample[],
  opts: MedianOptions = {},
): Partial<Record<Exercise['kind'], number>> {
  const minSamples = opts.minSamples ?? MEDIAN_MIN_SAMPLES;
  const window = opts.window ?? MEDIAN_WINDOW;
  const byKind = new Map<Exercise['kind'], number[]>();
  for (const s of history) {
    if (!s.firstTryCorrect || s.kind === 'dialogue' || s.kind === 'story') continue;
    (byKind.get(s.kind) ?? byKind.set(s.kind, []).get(s.kind)!).push(s.ms);
  }
  const out: Partial<Record<Exercise['kind'], number>> = {};
  for (const [kind, values] of byKind) {
    const recent = window > 0 ? values.slice(-window) : values;
    const median = recent.length >= minSamples ? medianLatency(recent) : undefined;
    if (median !== undefined) out[kind] = median;
  }
  return out;
}
