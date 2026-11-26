import { Hono } from "hono";
import { requestId } from "hono/request-id";
import { defaultDeps, type AppDeps } from "./deps";
import type { AppEnv } from "./env";
import { onError } from "./http";
import { accountRoutes } from "./routes/account";
import { appReleaseRoutes, downloadRoutes } from "./routes/appRelease";
import { clientErrorRoutes } from "./routes/clientErrors";
import { invitePageRoutes } from "./routes/invitePage";
import { legalRoutes } from "./routes/legal";
import { usageRoutes } from "./routes/usage";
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
  // The same for the anonymous usage batch (ADR 0029): it must not be linkable to an account, so no token is ever read.
  app.route("/v1/usage", usageRoutes(deps));
  // Public too: the Android update channel (no sign-in, no D1), read by every installed app.
  app.route("/v1/app", appReleaseRoutes());
  app.route("/download", downloadRoutes());
  app.route("/v1", createV1(deps));
  app.route("/account", accountRoutes());
  app.route("/i", invitePageRoutes(deps));
  // The privacy policy and terms of use (/privacy, /terms): Play and the Google consent screen link them.
  app.route("/", legalRoutes());

  // Not the API: the web app, content packs and placeholder page. With `run_worker_first` in wrangler.jsonc
  // only /v1, /i, /account, /download, /privacy and /terms reach this Worker, so this serves the asset layer for those that are not code yet.
  app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

  app.onError(onError);
  return app;
}
