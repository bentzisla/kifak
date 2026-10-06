import { and, isNotNull, lt, or } from "drizzle-orm";
import { db } from "../db/client";
import { authSessions } from "../db/schema";
import type { Env } from "../env";

/** A revoked session row is kept this long (it is the audit of a refresh token being reused) before it is swept. */
export const REVOKED_SESSION_KEEP_DAYS = 30;

/**
 * Deletes the auth sessions nobody can use any more: expired ones, and ones revoked more than REVOKED_SESSION_KEEP_DAYS ago.
 * Returns how many rows were deleted.
 *
 * A sign-in already sweeps its own user's sessions (routes/auth.ts), so a user who never signs in again would keep their
 * dead sessions for ever: this is the sweep for everybody, run daily by the Cron Trigger in wrangler.jsonc (F16). The
 * strict `<` keeps a session that expires, or was revoked 30 days ago, at exactly this instant. It is one statement and
 * needs no index: the table holds at most a few live sessions per user, and a daily scan of it is a few thousand reads.
 */
export async function sweepAuthSessions(env: Pick<Env, "DB">, now: Date): Promise<number> {
  const revokedCutoff = new Date(now.getTime() - REVOKED_SESSION_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const result = await db(env)
    .delete(authSessions)
    .where(or(lt(authSessions.expiresAt, now.toISOString()), and(isNotNull(authSessions.revokedAt), lt(authSessions.revokedAt, revokedCutoff))));
  return result.meta.changes;
}
