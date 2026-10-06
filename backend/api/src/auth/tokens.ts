import { errors, jwtVerify, SignJWT } from "jose";
import { randomToken, sha256Hex } from "../lib/crypto";

export const ACCESS_TOKEN_TTL_SECONDS = 60 * 60; // 1 hour
export const REFRESH_TOKEN_TTL_DAYS = 180;

/** A shorter secret is not an HMAC key worth having; the Worker answers 503 instead of signing with it. */
export const MIN_JWT_SECRET_LENGTH = 32;

export const jwtSecretConfigured = (secret: string | undefined): secret is string =>
  typeof secret === "string" && secret.length >= MIN_JWT_SECRET_LENGTH;

const key = (secret: string) => new TextEncoder().encode(secret);

export type AccessClaims = { userId: string; sessionId: string };

/** Access token: HS256 JWT with `sub` (user id), `sid` (auth session id), `iat` and `exp` = iat + 1 hour. */
export async function signAccessToken(secret: string, claims: AccessClaims, now: Date): Promise<{ token: string; expiresAt: Date }> {
  const iat = Math.floor(now.getTime() / 1000);
  const exp = iat + ACCESS_TOKEN_TTL_SECONDS;
  const token = await new SignJWT({ sid: claims.sessionId })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setSubject(claims.userId)
    .setIssuedAt(iat)
    .setExpirationTime(exp)
    .sign(key(secret));
  return { token, expiresAt: new Date(exp * 1000) };
}

/**
 * The claims of a valid access token, or null for anything else (bad signature, wrong algorithm, expired,
 * missing claims). The algorithm is pinned to HS256 so a token cannot pick its own (`none`, or an RSA key
 * confused for an HMAC secret), and `exp` is required so a token without one never expires.
 */
export async function verifyAccessToken(secret: string, token: string, now: Date): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key(secret), {
      algorithms: ["HS256"],
      currentDate: now,
      requiredClaims: ["sub", "exp", "iat"],
    });
    const sid = payload["sid"];
    if (typeof payload.sub !== "string" || !payload.sub || typeof sid !== "string" || !sid) return null;
    return { userId: payload.sub, sessionId: sid };
  } catch (err) {
    if (err instanceof errors.JOSEError) return null;
    throw err;
  }
}

export type RefreshToken = { token: string; hash: string; expiresAt: Date };

/** 32 random bytes as base64url. Only `hash` (SHA-256, hex) is ever stored; the token itself goes to the client once. */
export async function newRefreshToken(now: Date): Promise<RefreshToken> {
  const token = randomToken(32);
  return {
    token,
    hash: await sha256Hex(token),
    expiresAt: new Date(now.getTime() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000),
  };
}
