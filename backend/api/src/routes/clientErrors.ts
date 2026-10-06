import { ClientErrorReport, MAX_CLIENT_ERROR_BODY_BYTES, scrubClientError } from "@app/sync-protocol";
import { Hono } from "hono";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { readValidated } from "../lib/body";
import { createRateLimiter } from "../lib/rateLimit";

/** Reports one isolate accepts per minute, from everyone together. Beyond it the answer is 429 and nothing is logged. */
export const CLIENT_ERRORS_PER_MINUTE = 30;
const WINDOW_MS = 60_000;

/**
 * POST /v1/client-errors: an error report from the app, written to Workers Logs and nowhere else.
 *
 * - No sign-in: guests report too. An Authorization header is neither read nor decoded nor logged; the request header
 *   never reaches this code, because the route is mounted in app.ts BEFORE the /v1 router and its auth gate.
 * - No D1 access at all, and no other binding. The only output is one `console.error` line.
 * - The body is bounded (8 KB), validated by the strict `ClientErrorReport` schema (so there is no field for a user id,
 *   device id, email or name), and scrubbed again here with the same rules the app used (a modified or older client
 *   is not trusted). Only the request id and the report are logged: no headers, no IP, no URL.
 * - A limiter per isolate (in memory, shared by all callers, best effort like lib/rateLimit.ts) stops a looping client
 *   from filling the logs: Workers Logs has a daily event quota of its own. It runs before the body is read.
 */
export function clientErrorRoutes(deps: Pick<AppDeps, "now">) {
  const r = new Hono<AppEnv>();
  // One limiter per app instance, and the deployed Worker has one app per isolate (src/index.ts); tests get their own.
  const limiter = createRateLimiter(1);

  r.post("/", async (c) => {
    // Outside the /v1 router, so the headers it sets for every /v1 answer are set here too.
    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");

    const verdict = limiter.hit("client-errors", CLIENT_ERRORS_PER_MINUTE, WINDOW_MS, deps.now().getTime());
    if (!verdict.ok) {
      c.header("Retry-After", String(verdict.retryAfterSeconds));
      return apiError(c, 429, "rate_limited", "Too many reports. Try again later.");
    }

    const report = scrubClientError(await readValidated(c, ClientErrorReport, MAX_CLIENT_ERROR_BODY_BYTES));
    console.error(JSON.stringify({ type: "client_error", ...report, requestId: c.get("requestId") }));
    return c.body(null, 204);
  });

  return r;
}
