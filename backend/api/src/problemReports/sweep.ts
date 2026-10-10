import { lt, or } from "drizzle-orm";
import { db } from "../db/client";
import { problemReports } from "../db/schema";
import type { Env } from "../env";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A report is deleted this many days after it was handled (ADR 0011). */
export const HANDLED_REPORT_KEEP_DAYS = 180;
/** A report is deleted this many days after it was created, handled or not (ADR 0011). */
export const REPORT_KEEP_DAYS = 365;

/**
 * Deletes the problem reports handled more than HANDLED_REPORT_KEEP_DAYS days before `now` and the ones created more than
 * REPORT_KEEP_DAYS days before it, for everybody. Run daily by the Cron Trigger next to `sweepNudges`. One statement; the strict `<`
 * keeps a report exactly at a limit. The `handled_at` half is an index range; the `created_at` half scans the table, which
 * holds at most 30 reports per account per day for a year and is read once a day. Returns how many rows were deleted.
 */
export async function sweepProblemReports(env: Pick<Env, "DB">, now: Date): Promise<number> {
  const handledCutoff = new Date(now.getTime() - HANDLED_REPORT_KEEP_DAYS * DAY_MS).toISOString();
  const createdCutoff = new Date(now.getTime() - REPORT_KEEP_DAYS * DAY_MS).toISOString();
  const result = await db(env)
    .delete(problemReports)
    .where(or(lt(problemReports.handledAt, handledCutoff), lt(problemReports.createdAt, createdCutoff)));
  return result.meta.changes;
}
