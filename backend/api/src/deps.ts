import { createRemoteJWKSet, type JWTVerifyGetKey } from "jose";

/**
 * What the app needs from the outside world, passed to `createApp` so tests can swap it (no module-level mutable
 * state, no test-only branch in production code). `defaultDeps()` is what the deployed Worker uses.
 */
export type AppDeps = {
  /** Resolves the key that signed a Google ID token. Production: Google's published JWKS. */
  googleJwks: JWTVerifyGetKey;
  /** The current time; injected so expiry, week boundaries and the "not in the future" checks are testable. */
  now: () => Date;
};

const GOOGLE_JWKS_URL = "https://www.googleapis.com/oauth2/v3/certs";

// One remote key set per isolate: jose caches the fetched keys (and refetches when a key id is unknown), so
// sign-in does not call Google on every request. Created lazily, so an unconfigured Worker never builds it.
let remoteGoogleJwks: JWTVerifyGetKey | undefined;

export function defaultDeps(): AppDeps {
  return {
    googleJwks: (header, token) => {
      remoteGoogleJwks ??= createRemoteJWKSet(new URL(GOOGLE_JWKS_URL));
      return remoteGoogleJwks(header, token);
    },
    now: () => new Date(),
  };
}
