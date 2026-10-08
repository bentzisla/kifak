import { NUDGE_RETENTION_DAYS } from "@app/sync-protocol";
import { lt } from "drizzle-orm";
import { db } from "../db/client";
import { nudges } from "../db/schema";
import type { Env } from "../env";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Deletes the nudges sent more than NUDGE_RETENTION_DAYS days before `now`, seen or not, for everybody (ADR 0010). Run daily
 * by the Cron Trigger next to `sweepAuthSessions`. One statement; the table only ever holds a week of nudges (at most
 * 20 a sender a day), so the daily scan of it is small. The strict `<` keeps a nudge that is exactly 7 days old.
 * Returns how many rows were deleted.
 */
export async function sweepNudges(env: Pick<Env, "DB">, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - NUDGE_RETENTION_DAYS * DAY_MS).toISOString();
  const result = await db(env).delete(nudges).where(lt(nudges.createdAt, cutoff));
  return result.meta.changes;
}
