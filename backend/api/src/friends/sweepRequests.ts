import { and, eq, lt } from "drizzle-orm";
import { db } from "../db/client";
import { follows } from "../db/schema";
import type { Env } from "../env";

const DAY_MS = 24 * 60 * 60 * 1000;

/** A follow request nobody answered is dropped after this many days (the sender may ask again). */
export const PENDING_REQUEST_KEEP_DAYS = 60;

/**
 * Deletes the follow requests still pending after PENDING_REQUEST_KEEP_DAYS days, for everybody, so a private account that is
 * never opened again does not keep its spam queue for ever (B3). Run daily by the Cron Trigger next to `sweepNudges`. One
 * statement; the strict `<` keeps a request exactly at the limit. Returns how many rows were deleted.
 */
export async function sweepFollowRequests(env: Pick<Env, "DB">, now: Date): Promise<number> {
  const cutoff = new Date(now.getTime() - PENDING_REQUEST_KEEP_DAYS * DAY_MS).toISOString();
  const result = await db(env).delete(follows).where(and(eq(follows.status, "pending"), lt(follows.createdAt, cutoff)));
  return result.meta.changes;
}
