import { SYNC_SCHEMA_VERSION } from "@app/sync-protocol";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { apiError } from "../http";

/** Everything under /v1. Mount new routers (auth, sync, me, ...) above the catch-all at the bottom. */
export const v1 = new Hono<AppEnv>();

// Personal data and tokens must never sit in a shared cache. A route that is public (e.g. the content
// manifest) overrides this by setting its own Cache-Control.
v1.use("*", async (c, next) => {
  c.header("Cache-Control", "no-store");
  await next();
});

// Deliberately touches no binding: uptime checks must not spend D1 free-tier reads.
v1.get("/health", (c) => c.json({ ok: true, schemaVersion: SYNC_SCHEMA_VERSION }));

v1.all("*", (c) => apiError(c, 404, "not_found", "No such endpoint."));
