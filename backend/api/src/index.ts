import { Hono } from "hono";
import { requestId } from "hono/request-id";
import type { AppEnv } from "./env";
import { onError } from "./http";
import { v1 } from "./routes/v1";

const app = new Hono<AppEnv>();

// Sets the X-Request-Id response header (reuses a sane incoming one) so a user report can be matched to a log line.
app.use("*", requestId());

app.route("/v1", v1);

// Not the API: the web app, content packs and placeholder page. With `run_worker_first` in wrangler.jsonc
// only /v1, /i and /account reach this Worker, so this serves the asset layer for those that are not code yet.
app.all("*", (c) => c.env.ASSETS.fetch(c.req.raw));

app.onError(onError);

export default app;
