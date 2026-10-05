import type { Context } from "hono";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import type { RateLimiter } from "../lib/rateLimit";
import type { FollowResult } from "./follow";

/**
 * One body for "no such person", whether the id is malformed, unknown, deleted or blocked in either direction: the
 * caller must not be able to tell those apart (that would show who blocked them, or which ids exist).
 */
export const notFound = (c: Context<AppEnv>) => apiError(c, 404, "not_found", "Not found.");

/** The error response of a refused follow. `selfCode` differs between following by id and accepting an invite. */
export function followRefused(c: Context<AppEnv>, error: Extract<FollowResult, { ok: false }>["error"], selfCode: string) {
  switch (error) {
    case "self":
      return apiError(c, 400, selfCode, "You cannot follow yourself.");
    case "handle_required":
      return apiError(c, 409, "handle_required", "Choose a handle before following people.");
    case "limit":
      return apiError(c, 409, "following_limit", "You follow as many people as the app allows.");
    default:
      return notFound(c);
  }
}

/** A per-user (or per-IP) budget on top of the gate's general one; answers 429 with Retry-After when it is used up. */
export function overBudget(c: Context<AppEnv>, limiter: RateLimiter, key: string, limit: number, windowMs: number, nowMs: number) {
  const verdict = limiter.hit(key, limit, windowMs, nowMs);
  if (verdict.ok) return null;
  c.header("Retry-After", String(verdict.retryAfterSeconds));
  return apiError(c, 429, "rate_limited", "Too many requests. Try again in a moment.");
}
