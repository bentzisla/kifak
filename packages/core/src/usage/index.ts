import type { Lesson } from '@app/content-schema';
import type { LatencySample } from '../challenge/latency';
import { kindsWhere } from '../engine/kinds';
import type { SessionState } from '../engine/session';
import { addLocalDays, type LocalDay } from '../progress/localDay';

/**
 * The anonymous usage log of ADR 0029 §2: what the device notes per local day while the learner agreed to send usage
 * data, and how a finished day becomes one entry of the batch. Pure: the app passes the day in and stores the log.
 *
 * The log holds counts and times only: lesson ids of the course, exercise kind names, seconds, shares. Nothing the
 * learner typed or said, no item ids, no account. It is kept for `USAGE_DAYS_KEPT` days at most and a day leaves it
 * the moment it was sent.
 */

/** Days the device keeps (and sends in one batch); `MAX_USAGE_DAYS` of the wire format. */
export const USAGE_DAYS_KEPT = 7;
/** Lesson plays noted per day; `MAX_USAGE_LESSONS_PER_DAY` of the wire format. Later ones only count in the day's totals. */
export const USAGE_LESSONS_PER_DAY = 40;
/** Answer times kept per kind and day for the median. */
export const USAGE_SAMPLES_PER_KIND = 200;
const MAX_ACTIVE_SECONDS = 4 * 60 * 60;
const MAX_LEFT_AT = 200;
const MAX_COUNT = 10_000;

export interface UsageLessonPlay {
  lessonId: string;
  completed: boolean;
  leftAt?: number;
  activeSeconds?: number;
  firstTryShare?: number;
}

export interface UsageDayLog {
  lessons: UsageLessonPlay[];
  /** Per exercise kind: the answer times of the day in milliseconds, and how many were left out with speaking or listening off. */
  kinds: Record<string, { ms: number[]; skipped: number }>;
  lessonsDone: number;
  reviews: number;
  goalMet: boolean;
}

export type UsageLog = Record<LocalDay, UsageDayLog>;

export type UsageEntry =
  | {
      type: 'lesson';
      lessonId: string;
      /** `SessionSummary.accuracy`. */
      firstTryShare: number;
      activeSeconds?: number;
      /** `SessionSummary.latencies`. */
      latencies?: readonly LatencySample[];
      /** `skippedKinds` of the finished session. */
      skipped?: Readonly<Record<string, number>>;
    }
  | { type: 'left'; lessonId: string; leftAt?: number; activeSeconds?: number }
  | { type: 'review' };

const emptyDay = (): UsageDayLog => ({ lessons: [], kinds: {}, lessonsDone: 0, reviews: 0, goalMet: false });

const wholeIn = (v: unknown, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.min(Math.round(v), max) : undefined;

/** The log with days older than `USAGE_DAYS_KEPT` days before `today` (and days after it: a clock that moved) removed. */
export function pruneUsageLog(log: UsageLog, today: LocalDay): UsageLog {
  const oldest = addLocalDays(today, -USAGE_DAYS_KEPT);
  return Object.fromEntries(Object.entries(log).filter(([day]) => day >= oldest && day <= today));
}

/**
 * Adds one thing that happened on `day` and returns the new log (pruned to the days kept). `goalMet` is whether the
 * daily goal is met after it; once met, a day stays met.
 */
export function recordUsage(log: UsageLog, day: LocalDay, entry: UsageEntry, goalMet: boolean): UsageLog {
  const before = log[day] ?? emptyDay();
  const next: UsageDayLog = { ...before, lessons: [...before.lessons], kinds: { ...before.kinds }, goalMet: before.goalMet || goalMet };
  if (entry.type === 'review') next.reviews = Math.min(before.reviews + 1, MAX_COUNT);
  else {
    const activeSeconds = wholeIn(entry.activeSeconds, MAX_ACTIVE_SECONDS);
    const play: UsageLessonPlay =
      entry.type === 'lesson'
        ? { lessonId: entry.lessonId, completed: true, firstTryShare: Math.min(1, Math.max(0, entry.firstTryShare)) }
        : { lessonId: entry.lessonId, completed: false, ...(wholeIn(entry.leftAt, MAX_LEFT_AT) !== undefined ? { leftAt: wholeIn(entry.leftAt, MAX_LEFT_AT)! } : {}) };
    if (activeSeconds !== undefined) play.activeSeconds = activeSeconds;
    if (next.lessons.length < USAGE_LESSONS_PER_DAY) next.lessons.push(play);
    if (entry.type === 'lesson') {
      next.lessonsDone = Math.min(before.lessonsDone + 1, MAX_COUNT);
      for (const sample of entry.latencies ?? []) {
        if (!Number.isFinite(sample.ms) || sample.ms < 0) continue;
        const kind = next.kinds[sample.kind] ?? { ms: [], skipped: 0 };
        next.kinds[sample.kind] = { ...kind, ms: [...kind.ms, Math.round(sample.ms)].slice(-USAGE_SAMPLES_PER_KIND) };
      }
      for (const [name, count] of Object.entries(entry.skipped ?? {})) {
        const n = wholeIn(count, MAX_COUNT);
        if (!n) continue;
        const kind = next.kinds[name] ?? { ms: [], skipped: 0 };
        next.kinds[name] = { ...kind, skipped: Math.min(kind.skipped + n, MAX_COUNT) };
      }
    }
  }
  return pruneUsageLog({ ...log, [day]: next }, day);
}

const NEEDS_SPEAKING_OR_LISTENING = kindsWhere('needs', (n) => n !== null);

/**
 * How many speaking and listening exercises of `lesson` a finished session left out, per authored kind: the ones
 * removed up front (speaking or listening is off), dropped mid-lesson ("I can't speak now") or passed with the mic off.
 * An exercise counts when no first try of it was graded.
 */
export function skippedKinds(lesson: Pick<Lesson, 'exercises'>, state: Pick<SessionState, 'exercises' | 'firstTry'>): Record<string, number> {
  const answered = new Set<number>();
  state.exercises.forEach((x, slot) => {
    if (state.firstTry[slot] !== undefined) answered.add(x.authoredIndex);
  });
  const out: Record<string, number> = {};
  lesson.exercises.forEach((e, i) => {
    if (NEEDS_SPEAKING_OR_LISTENING.has(e.kind) && !answered.has(i)) out[e.kind] = (out[e.kind] ?? 0) + 1;
  });
  return out;
}

/** One finished day as the batch carries it (`UsageDay` of `@app/sync-protocol`). */
export interface UsageDayReport {
  day: LocalDay;
  lessons: UsageLessonPlay[];
  kinds: { kind: string; count: number; medianSeconds?: number; skipped: number }[];
  lessonsDone: number;
  reviews: number;
  goalMet: boolean;
}

function medianOf(values: readonly number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/**
 * The days of the log that are over (before `today`) and still within the days kept, oldest first: what the next batch
 * sends. Today is never sent: its numbers are not final.
 */
export function finishedUsageDays(log: UsageLog, today: LocalDay): UsageDayReport[] {
  const kept = pruneUsageLog(log, today);
  return Object.keys(kept)
    .filter((day) => day < today)
    .sort()
    .slice(-USAGE_DAYS_KEPT)
    .map((day) => {
      const d = kept[day]!;
      return {
        day,
        lessons: d.lessons,
        kinds: Object.keys(d.kinds)
          .sort()
          .map((kind) => {
            const { ms, skipped } = d.kinds[kind]!;
            return {
              kind,
              count: ms.length,
              ...(ms.length > 0 ? { medianSeconds: Math.min(3600, Math.round(medianOf(ms) / 100) / 10) } : {}),
              skipped,
            };
          }),
        lessonsDone: d.lessonsDone,
        reviews: d.reviews,
        goalMet: d.goalMet,
      };
    });
}

/** The log without `days` (the ones a batch delivered). */
export function withoutUsageDays(log: UsageLog, days: readonly LocalDay[]): UsageLog {
  const gone = new Set(days);
  return Object.fromEntries(Object.entries(log).filter(([day]) => !gone.has(day)));
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const LESSON_ID = /^[a-z]\d{2,3}\.[a-z0-9.]{1,24}$/;
const KIND = /^[a-z][a-z_]{0,31}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** A stored log read back defensively: anything that is not a well-formed entry is dropped, never thrown on. */
export function parseUsageLog(parsed: unknown): UsageLog {
  if (!isRecord(parsed)) return {};
  const out: UsageLog = {};
  for (const [day, raw] of Object.entries(parsed)) {
    if (!DAY.test(day) || !isRecord(raw)) continue;
    const lessons: UsageLessonPlay[] = [];
    for (const l of Array.isArray(raw.lessons) ? raw.lessons : []) {
      if (!isRecord(l) || typeof l.lessonId !== 'string' || !LESSON_ID.test(l.lessonId) || typeof l.completed !== 'boolean') continue;
      const leftAt = wholeIn(l.leftAt, MAX_LEFT_AT);
      const activeSeconds = wholeIn(l.activeSeconds, MAX_ACTIVE_SECONDS);
      const share = typeof l.firstTryShare === 'number' && l.firstTryShare >= 0 && l.firstTryShare <= 1 ? l.firstTryShare : undefined;
      lessons.push({
        lessonId: l.lessonId,
        completed: l.completed,
        ...(leftAt !== undefined && !l.completed ? { leftAt } : {}),
        ...(activeSeconds !== undefined ? { activeSeconds } : {}),
        ...(share !== undefined && l.completed ? { firstTryShare: share } : {}),
      });
    }
    const kinds: UsageDayLog['kinds'] = {};
    for (const [kind, k] of Object.entries(isRecord(raw.kinds) ? raw.kinds : {})) {
      if (!KIND.test(kind) || !isRecord(k)) continue;
      const ms = (Array.isArray(k.ms) ? k.ms : []).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
      kinds[kind] = { ms: ms.slice(-USAGE_SAMPLES_PER_KIND), skipped: wholeIn(k.skipped, MAX_COUNT) ?? 0 };
    }
    out[day] = {
      lessons: lessons.slice(0, USAGE_LESSONS_PER_DAY),
      kinds,
      lessonsDone: wholeIn(raw.lessonsDone, MAX_COUNT) ?? 0,
      reviews: wholeIn(raw.reviews, MAX_COUNT) ?? 0,
      goalMet: raw.goalMet === true,
    };
  }
  return out;
}
