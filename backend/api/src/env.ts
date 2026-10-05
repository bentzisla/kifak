/** Worker bindings. The only file besides db/client.ts that knows about Cloudflare types. */
export type Env = {
  DB: D1Database;
  /** Static assets: the web app, content packs, the placeholder page. */
  ASSETS: Fetcher;
  /** Comma-separated Google OAuth client ids accepted as the ID token audience (wrangler.jsonc vars). */
  GOOGLE_CLIENT_IDS: string;
  /** Public origin of this Worker, used for invite links (wrangler.jsonc vars). */
  APP_ORIGIN: string;
  /** Signs access tokens. A secret: `wrangler secret put JWT_SECRET`, never in the repo. */
  JWT_SECRET: string;
};

/** Hono generics: bindings plus what middleware puts on the request context. */
export type AppEnv = {
  Bindings: Env;
  Variables: { requestId: string };
};
