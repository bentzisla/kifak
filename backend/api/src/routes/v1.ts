import { SYNC_SCHEMA_VERSION } from "@app/sync-protocol";
import { Hono } from "hono";
import { authGate } from "../auth/gate";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { createRateLimiter } from "../lib/rateLimit";
import { authRoutes } from "./auth";
import { friendsRoutes } from "./friends";
import { inviteRoutes } from "./invites";
import { meRoutes } from "./me";
import { nudgeRoutes } from "./nudges";
import { problemReportRoutes } from "./problemReports";
import { reportRoutes } from "./reports";
import { syncRoutes } from "./sync";
import { userRoutes } from "./users";

/**
 * Everything under /v1. Mount new routers above the catch-all at the bottom. The auth gate runs first and
 * authenticates every path that is not listed as public in auth/gate.ts, so a new route is private by default.
 */
export function createV1(deps: AppDeps) {
  const v1 = new Hono<AppEnv>();
  // Per isolate and best effort (see lib/rateLimit.ts); created here so each app instance, and each test, has its own counters.
  const limiter = createRateLimiter();

  // Personal data and tokens must never sit in a shared cache. A route that is public (e.g. the content
  // manifest) overrides this by setting its own Cache-Control.
  v1.use("*", async (c, next) => {
    c.header("Cache-Control", "no-store");
    c.header("X-Content-Type-Options", "nosniff");
    await next();
  });

  v1.use("*", authGate(deps, limiter));

  // Deliberately touches no binding: uptime checks must not spend D1 free-tier reads.
  v1.get("/health", (c) => c.json({ ok: true, schemaVersion: SYNC_SCHEMA_VERSION }));

  v1.route("/auth", authRoutes(deps));
  v1.route("/me", meRoutes(deps));
  v1.route("/sync", syncRoutes(deps, limiter));

  // Friends (ADR 0007 §6). Authenticated like everything else; the caller's identity is only ever the token's.
  v1.route("/", friendsRoutes(deps)); // /follows, /following, /followers, /blocks
  v1.route("/users", userRoutes(deps, limiter));
  v1.route("/invites", inviteRoutes(deps, limiter));
  v1.route("/reports", reportRoutes(deps, limiter));
  v1.route("/nudges", nudgeRoutes(deps)); // ADR 0010
  v1.route("/problem-reports", problemReportRoutes(deps, limiter)); // ADR 0011

  v1.all("*", (c) => apiError(c, 404, "not_found", "No such endpoint."));
  return v1;
}
