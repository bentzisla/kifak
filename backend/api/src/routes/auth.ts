import { GoogleAuthRequest, RefreshRequest } from "@app/sync-protocol";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import { Hono } from "hono";
import { parseClientIds, verifyGoogleIdToken } from "../auth/google";
import { jwtSecretConfigured, newRefreshToken, signAccessToken } from "../auth/tokens";
import { authResponse } from "../auth/view";
import { db } from "../db/client";
import { authSessions, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { readValidated, SMALL_BODY_BYTES } from "../lib/body";
import { sha256Hex } from "../lib/crypto";
import { cleanText, initialDisplayName, safeAvatarUrl, truncate } from "../lib/text";
import { uuidv7 } from "../lib/uuid";

/** Signed-in devices kept per account; signing in on one more drops the least recently created session. */
const MAX_SESSIONS_PER_USER = 20;
/** A revoked session row is kept this long (audit of reuse) before the next sign-in sweeps it. */
const REVOKED_SESSION_KEEP_DAYS = 30;

const NOT_CONFIGURED = "Sign-in is not available on this server yet.";

/** /v1/auth/*. `google` and `refresh` are public (see PUBLIC_ROUTES in auth/gate.ts); `logout` needs a token. */
export function authRoutes(deps: AppDeps) {
  const r = new Hono<AppEnv>();

  r.post("/google", async (c) => {
    const now = deps.now();
    const clientIds = parseClientIds(c.env.GOOGLE_CLIENT_IDS);
    if (clientIds.length === 0 || !jwtSecretConfigured(c.env.JWT_SECRET)) {
      return apiError(c, 503, "auth_not_configured", NOT_CONFIGURED);
    }
    const body = await readValidated(c, GoogleAuthRequest, SMALL_BODY_BYTES);

    const verdict = await verifyGoogleIdToken(body.idToken, clientIds, deps);
    if (!verdict.ok) {
      return verdict.code === "invalid_token"
        ? apiError(c, 401, "invalid_token", "The Google sign-in token was not accepted.")
        : apiError(c, 503, verdict.code, "Sign-in is temporarily unavailable. Try again in a moment.");
    }
    const { identity } = verdict;

    const d = db(c.env);
    const nowIso = now.toISOString();
    const displayName = initialDisplayName(identity.name, identity.email);
    const avatarUrl = safeAvatarUrl(identity.picture);

    // One statement: create the account on first sign-in, refresh email and avatar on later ones, and keep a
    // display name the user edited. Matching is by Google `sub` only (never by email), and being one statement it
    // cannot create two accounts when two first sign-ins race.
    const [user] = await d
      .insert(users)
      .values({
        id: uuidv7(now.getTime()),
        googleSub: identity.sub,
        email: identity.email,
        displayName,
        avatarUrl,
        createdAt: nowIso,
      })
      .onConflictDoUpdate({
        target: users.googleSub,
        set: {
          email: identity.email,
          avatarUrl,
          displayName: sql`CASE WHEN ${users.displayNameCustom} = 1 THEN ${users.displayName} ELSE ${displayName} END`,
        },
      })
      .returning();
    if (!user) throw new Error("user upsert returned no row");

    const refresh = await newRefreshToken(now);
    const sessionId = uuidv7(now.getTime());
    const revokedCutoff = new Date(now.getTime() - REVOKED_SESSION_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
    await d.batch([
      d.insert(authSessions).values({
        id: sessionId,
        userId: user.id,
        refreshHash: refresh.hash,
        deviceLabel: body.deviceLabel ? truncate(cleanText(body.deviceLabel), 64) || null : null,
        createdAt: nowIso,
        expiresAt: refresh.expiresAt.toISOString(),
      }),
      // Keep the table bounded: drop this user's expired sessions, long-revoked ones and everything but the newest
      // MAX - 1 others. The session just created is never touched (even if clocks make its created_at tie with older
      // ones), so the account ends with at most MAX sessions.
      d.delete(authSessions).where(
        and(
          eq(authSessions.userId, user.id),
          sql`${authSessions.id} <> ${sessionId}`,
          or(
            sql`${authSessions.expiresAt} < ${nowIso}`,
            sql`${authSessions.revokedAt} < ${revokedCutoff}`,
            sql`${authSessions.id} NOT IN (SELECT id FROM auth_sessions WHERE user_id = ${user.id} AND id <> ${sessionId} ORDER BY created_at DESC, id DESC LIMIT ${MAX_SESSIONS_PER_USER - 1})`,
          ),
        ),
      ),
    ]);

    const access = await signAccessToken(c.env.JWT_SECRET, { userId: user.id, sessionId }, now);
    return c.json(authResponse(access, refresh.token, user));
  });

  r.post("/refresh", async (c) => {
    const now = deps.now();
    if (!jwtSecretConfigured(c.env.JWT_SECRET)) return apiError(c, 503, "auth_not_configured", NOT_CONFIGURED);
    const body = await readValidated(c, RefreshRequest, SMALL_BODY_BYTES);

    const d = db(c.env);
    const nowIso = now.toISOString();
    const presented = await sha256Hex(body.refreshToken);

    const [found] = await d
      .select({ session: authSessions, user: users })
      .from(authSessions)
      .innerJoin(users, eq(users.id, authSessions.userId))
      .where(or(eq(authSessions.refreshHash, presented), eq(authSessions.prevRefreshHash, presented)))
      .limit(1);
    if (!found) return apiError(c, 401, "invalid_refresh", "Sign in again.");
    const { session, user } = found;

    const revoke = () =>
      d
        .update(authSessions)
        .set({ revokedAt: nowIso })
        .where(and(eq(authSessions.id, session.id), isNull(authSessions.revokedAt)));
    const reused = async () => {
      await revoke();
      return apiError(c, 401, "refresh_reused", "This sign-in was used twice and has been closed. Sign in again.");
    };

    // The token that was current before the last rotation: whoever holds it either replays an old copy or lost the
    // race to the rightful client. Either way the session cannot be trusted any more.
    if (session.refreshHash !== presented) return reused();
    if (session.revokedAt !== null || session.expiresAt <= nowIso) return apiError(c, 401, "invalid_refresh", "Sign in again.");

    // Rotate with a compare-and-set on the old hash, so two concurrent refreshes with the same token cannot both succeed.
    const next = await newRefreshToken(now);
    const rotated = await d
      .update(authSessions)
      .set({
        refreshHash: next.hash,
        prevRefreshHash: presented,
        rotatedAt: nowIso,
        expiresAt: next.expiresAt.toISOString(),
      })
      .where(
        and(eq(authSessions.id, session.id), eq(authSessions.refreshHash, presented), isNull(authSessions.revokedAt)),
      )
      .returning({ id: authSessions.id });
    if (rotated.length !== 1) return reused();

    const access = await signAccessToken(c.env.JWT_SECRET, { userId: user.id, sessionId: session.id }, now);
    return c.json(authResponse(access, next.token, user));
  });

  r.post("/logout", async (c) => {
    await db(c.env)
      .update(authSessions)
      .set({ revokedAt: deps.now().toISOString() })
      .where(
        and(
          eq(authSessions.id, c.get("sessionId")),
          eq(authSessions.userId, c.get("userId")),
          isNull(authSessions.revokedAt),
        ),
      );
    return c.body(null, 204);
  });

  return r;
}
