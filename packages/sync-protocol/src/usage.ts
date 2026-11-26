import { z } from "zod";
import { LocalDay } from "./primitives";

/*
 * POST /v1/usage: the anonymous usage batch of ADR 0029 §2, sent by the app to our own Worker at most once a day.
 *
 * It measures the course, not the learner: how long lessons take, where they are left, which exercise kinds are slow
 * or skipped. The schema is strict, so there is no field for an account, an email, a name, a handle, a device id, an
 * answer or any free text, and a client cannot add one. The only identity is `analyticsId`: 32 random hex characters
 * made on the device, unrelated to the account (ADR 0029 §3). Every string is a closed pattern (an id from the course,
 * a version, a kind name), so nothing a learner typed can travel in one.
 */

export const USAGE_PLATFORMS = ["android", "ios", "web"] as const;

/** Finished local days in one batch: a device that was offline catches up on a week at most, older days are dropped. */
export const MAX_USAGE_DAYS = 7;
/** Lesson plays reported for one day (MAX_SESSIONS_PER_DAY of the sync is 40 too). */
export const MAX_USAGE_LESSONS_PER_DAY = 40;
/** Exercise kinds reported for one day (the course has 19). */
export const MAX_USAGE_KINDS_PER_DAY = 30;
/** The Worker refuses a larger request body. A maximal batch is about 30 KB; a usual one is under 1 KB. */
export const MAX_USAGE_BODY_BYTES = 48 * 1024;
/** The most active seconds one lesson play may report (4 hours, like a session event's `activeSeconds`). */
export const MAX_USAGE_ACTIVE_SECONDS = 4 * 60 * 60;

/** 128 random bits as lowercase hex. Not a UUID on purpose: it has no version or time bits, only randomness. */
export const AnalyticsId = z.string().regex(/^[0-9a-f]{32}$/, "expected 32 lowercase hex characters");
export type AnalyticsId = z.infer<typeof AnalyticsId>;

/** A lesson id of the course (`u07.l3`, `u12.rl1`, `r01.l2`): lowercase letters, digits and dots only. */
const UsageLessonId = z.string().max(32).regex(/^[a-z]\d{2,3}\.[a-z0-9.]{1,24}$/, "expected a lesson id");
const UsageKind = z.string().max(32).regex(/^[a-z][a-z_]*$/, "expected an exercise kind");
const Count = z.int().min(0).max(10_000);

export const UsageLesson = z.strictObject({
  lessonId: UsageLessonId,
  /** Played to the end. False: the learner left it through the exit dialog. */
  completed: z.boolean(),
  /** Left lessons only: the authored index of the exercise on screen (absent on a warm-up or a remedy card). */
  leftAt: z.int().min(0).max(200).optional(),
  /** Active time of this play, pauses cut (ADR 0029 §1). Absent when the play was not measured from its start. */
  activeSeconds: z.int().min(0).max(MAX_USAGE_ACTIVE_SECONDS).optional(),
  /** Completed lessons only: first-try correct / graded, 0..1. */
  firstTryShare: z.number().min(0).max(1).optional(),
});
export type UsageLesson = z.infer<typeof UsageLesson>;

export const UsageKindStat = z.strictObject({
  kind: UsageKind,
  /** Timed first-try answers of this kind that day. */
  count: Count,
  /** Their median answer time in seconds. Absent when `count` is 0. */
  medianSeconds: z.number().min(0).max(3600).optional(),
  /** Exercises of this kind left out because speaking or listening was off. */
  skipped: Count,
});
export type UsageKindStat = z.infer<typeof UsageKindStat>;

export const UsageDay = z.strictObject({
  day: LocalDay,
  lessons: z.array(UsageLesson).max(MAX_USAGE_LESSONS_PER_DAY),
  kinds: z.array(UsageKindStat).max(MAX_USAGE_KINDS_PER_DAY),
  /** Lessons played to the end that day. */
  lessonsDone: Count,
  /** Review sessions finished that day. */
  reviews: Count,
  goalMet: z.boolean(),
});
export type UsageDay = z.infer<typeof UsageDay>;

export const UsageBatch = z.strictObject({
  analyticsId: AnalyticsId,
  appVersion: z.string().max(20).regex(/^\d{1,4}\.\d{1,4}\.\d{1,5}$/, "expected a version like 1.10.65"),
  platform: z.enum(USAGE_PLATFORMS),
  contentSchemaVersion: z.int().min(1).max(1000),
  days: z.array(UsageDay).min(1).max(MAX_USAGE_DAYS),
});
export type UsageBatch = z.infer<typeof UsageBatch>;
