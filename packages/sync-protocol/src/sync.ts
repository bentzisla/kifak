import { z } from "zod";
import { SyncEvent } from "./events";
import { MAX_PUSH_EVENTS } from "./limits";
import { EventId, IsoTimestamp, LocalDay, NonNegInt, StepId } from "./primitives";

/**
 * Display-only numbers the client computes from its own data (the server cannot derive them: they need the lexicon
 * and the FSRS cards). The Worker stores them as given for the friends view; nothing is decided from them.
 */
export const ClientStats = z.object({
  learnedItems: z.int().min(0).max(100_000),
  strengthenedWeek: z.int().min(0).max(100_000),
  /** The furthest completed path step, or null when there is none yet. */
  currentStepId: StepId.nullable(),
  /** Lessons completed so far; friends derive the level label from it. Optional and additive: an older client omits it. */
  completedLessons: z.int().min(0).max(10_000).optional(),
});
export type ClientStats = z.infer<typeof ClientStats>;

const requestHead = {
  deviceId: z.string().min(1).max(64),
  schemaVersion: z.int().min(1),
  /** The `cursor` of the previous response; null on the first pull of a device. */
  cursor: z.string().max(64).nullable(),
  /** Optional and additive: an older client simply omits it and the server keeps the stored values. */
  clientStats: ClientStats.optional(),
};

/** POST /v1/sync body. */
export const SyncRequest = z.object({
  ...requestHead,
  push: z.array(SyncEvent).max(MAX_PUSH_EVENTS),
});
export type SyncRequest = z.infer<typeof SyncRequest>;

/**
 * Same body with push left unparsed. The Worker parses this first, then runs SyncEvent.safeParse per
 * event so one bad event lands in `rejected` instead of failing the whole batch.
 */
export const SyncRequestEnvelope = z.object({
  ...requestHead,
  push: z.array(z.unknown()).max(MAX_PUSH_EVENTS),
});
export type SyncRequestEnvelope = z.infer<typeof SyncRequestEnvelope>;

/** The learner's server-side numbers; friends read these. */
export const UserStats = z.object({
  totalXp: NonNegInt,
  weekXp: NonNegInt,
  /**
   * Sunday that starts the week of `lastActiveDay` (Israeli weeks start on Sunday), or of the current week in
   * Asia/Jerusalem for a learner with no activity. `weekXp` counts the days from this Sunday on, so a reader that
   * sees a `weekStart` before the current week's Sunday must show this week as 0.
   */
  weekStart: LocalDay,
  streakCurrent: NonNegInt,
  streakLongest: NonNegInt,
  lastActiveDay: LocalDay.nullable(),
  currentStepId: StepId.nullable(),
  learnedItems: NonNegInt,
  strengthenedWeek: NonNegInt,
  updatedAt: IsoTimestamp,
});
export type UserStats = z.infer<typeof UserStats>;

/** Pull is events the device has not seen (by server seq); `cursor` is opaque to the client. */
export const SyncResponse = z.object({
  accepted: z.array(EventId),
  rejected: z.array(z.object({ id: z.string().max(64), reason: z.string().max(200) })),
  pull: z.array(SyncEvent),
  cursor: z.string().max(64),
  hasMore: z.boolean(),
  stats: UserStats,
});
export type SyncResponse = z.infer<typeof SyncResponse>;
