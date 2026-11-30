import { z } from "zod";
import { MAX_REVIEWS_PER_SESSION, MAX_XP_PER_SESSION } from "./limits";
import { EventId, IsoTimestamp, ItemId, LocalDay, NonNegInt, StepId } from "./primitives";

/*
 * Domain events. Objects are not strict: unknown keys are stripped, so a newer client can add an
 * optional field without breaking an older Worker or device (a breaking change bumps SYNC_SCHEMA_VERSION).
 */

export const Grade = z.enum(["again", "hard", "good", "easy"]);
export type Grade = z.infer<typeof Grade>;

export const Skill = z.enum(["recognition", "production", "listening", "speaking"]);
export type Skill = z.infer<typeof Skill>;

/** ADR 0018 §2: mirror of `MistakeType` in packages/core/src/engine/mistakes.ts. */
export const MistakeType = z.enum(["confusion", "gender", "msa", "order", "other"]);
export type MistakeType = z.infer<typeof MistakeType>;

/*
 * `mistake` and `contrast` (ADR 0018 §2-§3) are new optional fields: this object is not strict, so a Worker that does
 * not know them strips them and the confusion pairs they carry never reach another device. Deploy the Worker first.
 * `recognitionOnly` (decision D10) is the same kind of field; the Worker deploys with the app on every push to main.
 */
export const ReviewEntry = z.object({
  itemId: ItemId,
  grade: Grade,
  at: IsoTimestamp,
  latencyMs: NonNegInt.optional(),
  kind: z.string().max(40).optional(),
  skill: Skill.optional(),
  mistake: z.object({ type: MistakeType, otherItemId: ItemId.optional() }).optional(),
  contrast: ItemId.optional(),
  /** ADR 0019 §3 as amended by decision D10: the grade came from recognition only (a `hard` moves a card only when due, never its difficulty; a `good` is a card's first graded answer and proves nothing). */
  recognitionOnly: z.literal(true).optional(),
});
export type ReviewEntry = z.infer<typeof ReviewEntry>;

export const SessionKind = z.enum(["lesson", "review", "checkpoint", "warmup", "unittest"]);
export type SessionKind = z.infer<typeof SessionKind>;

/** One finished session; its reviews are batched so it costs one D1 row. */
export const SessionEvent = z.object({
  id: EventId,
  type: z.literal("session"),
  createdAt: IsoTimestamp,
  sessionKind: SessionKind,
  stepId: StepId.optional(),
  completedStep: z.boolean(),
  localDay: LocalDay,
  xp: z.int().min(0).max(MAX_XP_PER_SESSION),
  accuracy: z.number().min(0).max(1),
  reviews: z.array(ReviewEntry).max(MAX_REVIEWS_PER_SESSION),
  newItems: z.array(ItemId).max(100).optional(),
  /** ADR 0029 §1: active seconds of the session, pauses cut. Optional and new: an older Worker strips it. */
  activeSeconds: z.int().min(0).max(4 * 60 * 60).optional(),
});
export type SessionEvent = z.infer<typeof SessionEvent>;

/** Mirror of packages/core/src/srs/fsrs.ts CardJson (dates as ISO strings). */
export const CardJson = z.object({
  due: IsoTimestamp,
  stability: z.number().finite(),
  difficulty: z.number().finite(),
  // Not int/min(0): a device clock that moved backwards can make these odd, and a rejected baseline never syncs.
  elapsed_days: z.number().finite(),
  scheduled_days: z.number().finite(),
  learning_steps: NonNegInt,
  reps: NonNegInt,
  lapses: NonNegInt,
  state: z.int().min(0).max(3),
  last_review: IsoTimestamp.nullable(),
});
export type CardJson = z.infer<typeof CardJson>;

const LessonBest = z.object({ bestAccuracy: z.number().min(0).max(1), completedAt: IsoTimestamp });

/** Written once, when an install that predates sync migrates; replay of a card starts from it. */
export const BaselineEvent = z.object({
  id: EventId,
  type: z.literal("baseline"),
  createdAt: IsoTimestamp,
  cards: z.record(ItemId, CardJson),
  completedSteps: z.array(StepId),
  xpByDay: z.record(LocalDay, NonNegInt),
  lessonBest: z.record(z.string().max(64), LessonBest).optional(),
  streak: z.object({ current: NonNegInt, longest: NonNegInt, lastDay: LocalDay.nullable() }).optional(),
});
export type BaselineEvent = z.infer<typeof BaselineEvent>;

/** Synced account settings; device settings (audio, theme, reminder, ...) never leave the device. */
export const AccountPrefs = z.object({
  name: z.string().max(40).optional(),
  addressGender: z.enum(["m", "f"]),
  includeSection0: z.boolean(),
  dailyGoalMinutes: z.union([
    z.literal(5),
    z.literal(10),
    z.literal(15),
    z.literal(20),
    z.literal(30),
    z.literal(45),
    z.literal(60),
  ]),
  translit: z.boolean().nullable(),
  speechCheck: z.boolean(),
  challenge: z.enum(["adaptive", "gentle"]).optional(),
});
export type AccountPrefs = z.infer<typeof AccountPrefs>;

/** Last writer wins on updatedAt; only the fields that changed are in values. */
export const PrefsEvent = z.object({
  id: EventId,
  type: z.literal("prefs"),
  createdAt: IsoTimestamp,
  updatedAt: IsoTimestamp,
  values: AccountPrefs.partial(),
});
export type PrefsEvent = z.infer<typeof PrefsEvent>;

export const SyncEvent = z.discriminatedUnion("type", [SessionEvent, BaselineEvent, PrefsEvent]);
export type SyncEvent = z.infer<typeof SyncEvent>;
