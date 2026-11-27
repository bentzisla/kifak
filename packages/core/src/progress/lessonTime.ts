/**
 * How long a lesson really takes (ADR 0029 §1). Pure: the UI passes its clock in.
 *
 * The app keeps an `ActiveClock` while a lesson is played and ticks it on every interaction (a new exercise on screen,
 * a step inside an exercise, an answer, the feedback sheet, the end). The lesson's active time is the sum of the gaps
 * between ticks, where a gap longer than `ACTIVE_GAP_CAP_MS` counts as that cap: the rest of it is a pause (the phone
 * was put down, the app was in the background) and is cut.
 */

/** A gap between two interactions counts up to this; what is beyond it is a pause. */
export const ACTIVE_GAP_CAP_MS = 60_000;

export type ActiveClock = { lastAt: number; activeMs: number };

export function startActiveClock(now: number): ActiveClock {
  return { lastAt: now, activeMs: 0 };
}

/** Adds the time since the last tick (capped, never negative: a device clock can move backwards). */
export function tickActiveClock(clock: ActiveClock, now: number): ActiveClock {
  const gap = now - clock.lastAt;
  if (!Number.isFinite(gap) || gap <= 0) return { lastAt: Number.isFinite(now) ? now : clock.lastAt, activeMs: clock.activeMs };
  return { lastAt: now, activeMs: clock.activeMs + Math.min(gap, ACTIVE_GAP_CAP_MS) };
}

export function activeSecondsOf(clock: ActiveClock): number {
  return Math.round(clock.activeMs / 1000);
}

/** The most an event may carry (4 hours); the wire format has the same bound. */
export const MAX_ACTIVE_SECONDS = 4 * 60 * 60;

/** Lesson times kept on the device for the learner's average, newest last. */
export const LESSON_TIMES_KEPT = 30;
/** The average is trusted from this many measured lessons; below it the estimate keeps `LESSON_MINUTES`. */
export const LESSON_TIME_MIN_SAMPLES = 5;
/** A measured lesson outside these bounds is not a lesson played through (a tap-through, a broken clock) and is left out. */
export const LESSON_TIME_MIN_SECONDS = 60;
export const LESSON_TIME_MAX_SECONDS = 60 * 60;

/**
 * The learner's own minutes per lesson: the mean of their last measured lessons (first plays only, see the app's
 * `writeSession`). `undefined` while there are fewer than `LESSON_TIME_MIN_SAMPLES` usable ones.
 */
export function measuredLessonMinutes(seconds: readonly number[]): number | undefined {
  const usable = seconds
    .filter((s) => Number.isFinite(s) && s >= LESSON_TIME_MIN_SECONDS && s <= LESSON_TIME_MAX_SECONDS)
    .slice(-LESSON_TIMES_KEPT);
  if (usable.length < LESSON_TIME_MIN_SAMPLES) return undefined;
  return usable.reduce((a, b) => a + b, 0) / usable.length / 60;
}
