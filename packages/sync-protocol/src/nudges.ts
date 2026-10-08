import { z } from "zod";
import { PersonRow, UserId } from "./friends";
import { IsoTimestamp, LocalDay } from "./primitives";

/*
 * Wire format of nudges (ADR 0010 §2): one of six fixed messages (or, behind a hidden switch on the sender's device, one
 * line of their own) sent between two people who follow each other, while the recipient has not studied yet today. The
 * Hebrew wording of the six lives in the app; only their ids cross the wire.
 */

export const NUDGE_TEMPLATE_IDS = ["wake_up", "alone", "five_min", "streak", "coffee", "missing"] as const;
export const NudgeTemplate = z.enum([...NUDGE_TEMPLATE_IDS, "custom"]);
export type NudgeTemplate = z.infer<typeof NudgeTemplate>;

/** Longest custom text (UTF-16 code units), one line. */
export const MAX_NUDGE_TEXT = 80;
/** Nudges one sender may send per local day (their own `today`), over all recipients. */
export const MAX_NUDGES_PER_SENDER_PER_DAY = 20;
/** A nudge is deleted by the daily sweep this many days after it was sent. */
export const NUDGE_RETENTION_DAYS = 7;

/**
 * POST /v1/nudges. `today` is the sender's local day (the Worker only compares it with the recipient's last active day and
 * counts the sender's nudges by it). `text` is for the `custom` template only, and `custom` needs it.
 */
export const NudgeRequest = z
  .object({
    userId: UserId,
    template: NudgeTemplate,
    text: z.string().min(1).max(MAX_NUDGE_TEXT).regex(/^[^\r\n]+$/).optional(),
    today: LocalDay,
  })
  .refine((r) => (r.template === "custom") === (r.text !== undefined), { message: "text is for custom only" });
export type NudgeRequest = z.infer<typeof NudgeRequest>;

/** 201 from POST /v1/nudges. */
export const CreateNudgeResponse = z.object({ id: z.string().min(1) });
export type CreateNudgeResponse = z.infer<typeof CreateNudgeResponse>;

/** An unseen nudge the caller received. `text` is set for `custom` only. */
export const NudgeRow = z.object({
  id: z.string().min(1),
  from: PersonRow,
  template: NudgeTemplate,
  text: z.string().nullable(),
  createdAt: IsoTimestamp,
});
export type NudgeRow = z.infer<typeof NudgeRow>;

/** GET /v1/nudges: the caller's unseen nudges, newest first (at most 20). */
export const NudgesResponse = z.object({ nudges: z.array(NudgeRow) });
export type NudgesResponse = z.infer<typeof NudgesResponse>;

/** POST /v1/nudges/seen (204): marks the caller's own nudges with these ids as seen. */
export const NudgesSeenRequest = z.object({ ids: z.array(z.string().min(1).max(64)).min(1).max(50) });
export type NudgesSeenRequest = z.infer<typeof NudgesSeenRequest>;
