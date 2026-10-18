import { and, isNotNull, lt, or } from "drizzle-orm";
import { db } from "../db/client";
import { authSessions, deletedDevices, deletedRefreshTokens } from "../db/schema";
import type { Env } from "../env";

/** A revoked session row is kept this long (it is the audit of a refresh token being reused) before it is swept. */
export const REVOKED_SESSION_KEEP_DAYS = 30;

/** How long a deleted account's (account, device) tombstone is kept for POST /v1/me/previous-account. */
export const DELETED_DEVICE_KEEP_DAYS = 365;

/**
 * Deletes the auth sessions nobody can use any more: expired ones, and ones revoked more than REVOKED_SESSION_KEEP_DAYS ago,
 * the tombstones of deleted accounts' refresh tokens (deleted_refresh_tokens) whose token has expired by now, and the
 * (account, device) tombstones (deleted_devices) older than DELETED_DEVICE_KEEP_DAYS. Returns how many rows were deleted, all
 * three tables together.
 *
 * A sign-in already sweeps its own user's sessions (routes/auth.ts), so a user who never signs in again would keep their
 * dead sessions for ever: this is the sweep for everybody, run daily by the Cron Trigger in wrangler.jsonc (F16). The
 * strict `<` keeps a session (or tombstone) that expires, or was revoked 30 days (deleted 365 days) ago, at exactly this instant. Three
 * statements, no index: the tables hold at most a few live rows per user, and a daily scan is a few thousand reads.
 */
export async function sweepAuthSessions(env: Pick<Env, "DB">, now: Date): Promise<number> {
  const nowIso = now.toISOString();
  const revokedCutoff = new Date(now.getTime() - REVOKED_SESSION_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const d = db(env);
  const deviceCutoff = new Date(now.getTime() - DELETED_DEVICE_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  const [sessions, tombstones, devices] = await d.batch([
    d
      .delete(authSessions)
      .where(or(lt(authSessions.expiresAt, nowIso), and(isNotNull(authSessions.revokedAt), lt(authSessions.revokedAt, revokedCutoff)))),
    d.delete(deletedRefreshTokens).where(lt(deletedRefreshTokens.expiresAt, nowIso)),
    d.delete(deletedDevices).where(lt(deletedDevices.deletedAt, deviceCutoff)),
  ]);
  return sessions.meta.changes + tombstones.meta.changes + devices.meta.changes;
}
