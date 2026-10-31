/** Worker bindings. The only file besides db/client.ts that knows about Cloudflare types. */
export type Env = {
  DB: D1Database;
  /** Static assets: the web app, content packs, the placeholder page. */
  ASSETS: Fetcher;
  /** R2 bucket `kifak-releases`: the Android APKs and `android/latest.json` (routes/appRelease.ts, tools/phone-build). */
  APP_RELEASES: R2Bucket;
  /** Comma-separated Google OAuth client ids accepted as the ID token audience (wrangler.jsonc vars). Empty = sign-in off. */
  GOOGLE_CLIENT_IDS: string;
  /** Public origin of this Worker, used for invite links (wrangler.jsonc vars). */
  APP_ORIGIN: string;
  /** Signs access tokens (at least 32 characters). A secret: `wrangler secret put JWT_SECRET`, never in the repo. */
  JWT_SECRET: string;
};

/** Hono generics: bindings plus what middleware puts on the request context. */
export type AppEnv = {
  Bindings: Env;
  Variables: {
    requestId: string;
    /** Set by the auth gate on every route that is not public. ALWAYS the identity from the access token, never from a body. */
    userId: string;
    /** The auth session the access token belongs to. */
    sessionId: string;
  };
};
