import { Hono } from "hono";
import { requestId } from "hono/request-id";
import { defaultDeps, type AppDeps } from "./deps";
import type { AppEnv } from "./env";
import { onError } from "./http";
import { accountRoutes } from "./routes/account";
import { clientErrorRoutes } from "./routes/clientErrors";
import { invitePageRoutes } from "./routes/invitePage";
import { createV1 } from "./routes/v1";

/**
 * Builds the Worker's Hono app. The deployed Worker calls it with no arguments; tests pass their own `AppDeps`
 * (a local Google key set, a fixed clock) instead of patching anything global.
 */
export function createApp(overrides: Partial<AppDeps> = {}) {
  const deps: AppDeps = { ...defaultDeps(), ...overrides };
  const app = new Hono<AppEnv>();

  // Sets the X-Request-Id response header (reuses a sane incoming one) so a user report can be matched to a log line.
  app.use("*", requestId());

  // Before /v1 on purpose: public (guests report too) and outside the auth gate, which never sees this request.
  app.route("/v1/client-errors", clientErrorRoutes(deps));
  app.route("/v1", createV1(deps));
  app.route("/account", accountRoutes());
  app.route("/i", invitePageRoutes(deps));

  // Not the API: the web app, content packs and placeholder page. With `run_worker_first` in wrangler.jsonc
  // only /v1, /i and /account reach this Worker, so this serves the asset layer for those that are not code yet.
  app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

  app.onError(onError);
  return app;
}
