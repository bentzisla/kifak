import { z } from "zod";

/** Client-generated UUIDv7, lowercase; the server never mints event ids. */
export const EventId = z
  .string()
  .regex(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/, "not a lowercase UUIDv7");
export type EventId = z.infer<typeof EventId>;

/** ISO-8601 in UTC with a trailing Z, e.g. 2026-10-05T08:30:00.000Z. */
export const IsoTimestamp = z.iso.datetime();
export type IsoTimestamp = z.infer<typeof IsoTimestamp>;

/** The learner's calendar day (YYYY-MM-DD) in their own time zone; streaks and daily XP key on it. */
export const LocalDay = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "expected YYYY-MM-DD")
  .refine((s) => {
    // Date.UTC rolls 2026-02-30 over to March, so compare the parts back (and never throws on month 13).
    const [y, m, d] = s.split("-").map(Number) as [number, number, number];
    const t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  }, "not a real calendar day");
export type LocalDay = z.infer<typeof LocalDay>;

/**
 * A path step by content id, never by index, so content updates cannot move a learner:
 * lesson:u01.l1, checkpoint:u05, unittest:u08.
 */
export const StepId = z
  .string()
  .max(64)
  .regex(/^(lesson|checkpoint|unittest):[a-z0-9.]+$/, "expected lesson|checkpoint|unittest:<id>");
export type StepId = z.infer<typeof StepId>;

/** Lexicon item id (w. / c. / f. / g. prefix); validated against content on the client, not here. */
export const ItemId = z.string().min(1).max(100);
export type ItemId = z.infer<typeof ItemId>;

export const NonNegInt = z.int().min(0);
