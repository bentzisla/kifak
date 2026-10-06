import { and, eq, gt, isNull } from "drizzle-orm";
import type { Context, MiddlewareHandler } from "hono";
import { db } from "../db/client";
import { authSessions } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import type { RateLimiter } from "../lib/rateLimit";
import { jwtSecretConfigured, verifyAccessToken } from "./tokens";

/**
 * The routes under /v1 that can be called without an access token, as "METHOD /full/path", with their per-IP limit
 * per minute (null = none). EVERYTHING ELSE under /v1, including paths that do not exist yet, needs a valid token:
 * a route added later is authenticated by default and has to be listed here on purpose to be public.
 */
const PUBLIC_ROUTES = new Map<string, number | null>([
  ["GET /v1/health", null],
  ["HEAD /v1/health", null],
  ["POST /v1/auth/google", 10],
  // The browser's form post from Google Identity Services (the web app's sign-in); guarded by its own CSRF check.
  ["POST /v1/auth/google/web-callback", 10],
  ["POST /v1/auth/refresh", 30],
]);

/** Requests per minute per signed-in user, across every authenticated route. */
export const USER_LIMIT_PER_MINUTE = 60;
const WINDOW_MS = 60_000;

const unauthorized = (c: Context<AppEnv>) => {
  c.header("WWW-Authenticate", "Bearer");
  return apiError(c, 401, "unauthorized", "Sign in again.");
};

const rateLimited = (c: Context<AppEnv>, retryAfterSeconds: number) => {
  c.header("Retry-After", String(retryAfterSeconds));
  return apiError(c, 429, "rate_limited", "Too many requests. Try again in a moment.");
};

/**
 * The single gate in front of /v1: rate limit, then (for non-public routes) authenticate. After it passes,
 * `c.get("userId")` and `c.get("sessionId")` come from the verified token and the live auth session, never from the request body.
 *
 * Order for authenticated routes: verify the token signature (no D1), rate-limit by the user id it names (so a
 * flood of requests with one stolen or revoked token never reaches D1), then check the session row (one D1 read).
 */
export function authGate(deps: Pick<AppDeps, "now">, limiter: RateLimiter): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const nowMs = deps.now().getTime();
    const route = `${c.req.method} ${c.req.path}`;

    if (PUBLIC_ROUTES.has(route)) {
      const limit = PUBLIC_ROUTES.get(route);
      if (limit != null) {
        // Cloudflare always sets CF-Connecting-IP; X-Forwarded-For is client-controlled and is not read.
        const ip = c.req.header("cf-connecting-ip") ?? "unknown";
        const verdict = limiter.hit(`ip:${route}:${ip}`, limit, WINDOW_MS, nowMs);
        if (!verdict.ok) return rateLimited(c, verdict.retryAfterSeconds);
      }
      return next();
    }

    const secret = c.env.JWT_SECRET;
    if (!jwtSecretConfigured(secret)) {
      return apiError(c, 503, "auth_not_configured", "Sign-in is not available on this server yet.");
    }
    const bearer = /^Bearer ([A-Za-z0-9._~+/-]+=*)$/i.exec(c.req.header("authorization") ?? "");
    if (!bearer?.[1]) return unauthorized(c);
    const claims = await verifyAccessToken(secret, bearer[1], new Date(nowMs));
    if (!claims) return unauthorized(c);

    const verdict = limiter.hit(`user:${claims.userId}`, USER_LIMIT_PER_MINUTE, WINDOW_MS, nowMs);
    if (!verdict.ok) return rateLimited(c, verdict.retryAfterSeconds);

    const [session] = await db(c.env)
      .select({ id: authSessions.id })
      .from(authSessions)
      .where(
        and(
          eq(authSessions.id, claims.sessionId),
          eq(authSessions.userId, claims.userId),
          isNull(authSessions.revokedAt),
          gt(authSessions.expiresAt, new Date(nowMs).toISOString()),
        ),
      )
      .limit(1);
    if (!session) return unauthorized(c);

    c.set("userId", claims.userId);
    c.set("sessionId", claims.sessionId);
    return next();
  };
}
