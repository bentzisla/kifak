import { z } from "zod";
import { SyncEvent } from "./events";
import { MAX_PUSH_EVENTS } from "./limits";
import { EventId, IsoTimestamp, LocalDay, NonNegInt, StepId } from "./primitives";

const requestHead = {
  deviceId: z.string().min(1).max(64),
  schemaVersion: z.int().min(1),
  /** The `cursor` of the previous response; null on the first pull of a device. */
  cursor: z.string().max(64).nullable(),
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
  /** Monday of the current week, as a local day. */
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
