import { sql } from "drizzle-orm";
import type { Db } from "../db/client";
import { usedGoogleTokens } from "../db/schema";
import { sha256Hex } from "../lib/crypto";

/** Expired rows deleted by one sign-in: enough to keep up (a sign-in adds one row), small enough to cost a few writes. */
const PRUNE_PER_SIGN_IN = 50;

/** A token is remembered at most this long past now, whatever its `exp` says (Google's ID tokens last an hour). */
const MAX_REMEMBER_MS = 2 * 60 * 60 * 1000;

/**
 * Marks a verified Google ID token as used (audit B11). True the first time, false when the same token string was
 * already used, which the caller answers as `invalid_token`. Only the SHA-256 of the string is stored, until the token's
 * own `exp` (an expired token fails verification anyway). One D1 batch: first the bounded delete of expired rows, then
 * `INSERT ... ON CONFLICT DO NOTHING RETURNING`, so two simultaneous uses of one token cannot both win.
 */
export async function consumeGoogleToken(d: Db, idToken: string, expSeconds: number, now: Date): Promise<boolean> {
  const hash = await sha256Hex(idToken);
  const nowIso = now.toISOString();
  const expiresAt = new Date(Math.min(expSeconds * 1000, now.getTime() + MAX_REMEMBER_MS)).toISOString();
  const [, inserted] = await d.batch([
    d.delete(usedGoogleTokens).where(
      sql`${usedGoogleTokens.tokenHash} IN (SELECT token_hash FROM used_google_tokens WHERE expires_at < ${nowIso} LIMIT ${PRUNE_PER_SIGN_IN})`,
    ),
    d.insert(usedGoogleTokens).values({ tokenHash: hash, expiresAt }).onConflictDoNothing().returning({ hash: usedGoogleTokens.tokenHash }),
  ]);
  return inserted.length === 1;
}
