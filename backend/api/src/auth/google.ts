import { errors, jwtVerify } from "jose";
import type { AppDeps } from "../deps";

export type GoogleIdentity = {
  /** The token's `exp` (seconds): how long the token is remembered as used. */
  expiresAtSec: number;
  /** Google's stable account id; the only key accounts are matched on (never the email). */
  sub: string;
  email: string;
  /** The `given_name` claim as sent (cleaned and bounded by the caller): the first choice for a new account's display name. */
  givenName: unknown;
  /** The `name` claim as sent (cleaned and bounded by the caller). */
  name: unknown;
  /** The `picture` claim as sent (validated by the caller). */
  picture: unknown;
};

export type GoogleVerdict =
  | { ok: true; identity: GoogleIdentity }
  | {
      ok: false;
      status: 401 | 503;
      code: "invalid_token" | "unknown_client" | "email_not_verified" | "auth_not_configured" | "auth_unavailable";
      /** Which check refused it, for the Worker's log only (never sent to the client): a jose error code and claim, or a name. */
      why?: string;
    };

/** An OAuth client id of a Google Cloud project: `<project number>-<random>.apps.googleusercontent.com`. */
const GOOGLE_CLIENT_ID = /^(\d+)-[a-z0-9]+\.apps\.googleusercontent\.com$/;

/** The Google Cloud project number of an OAuth client id, or null when it is not shaped like one. */
export function projectNumberOf(clientId: string): string | null {
  return GOOGLE_CLIENT_ID.exec(clientId)?.[1] ?? null;
}

/**
 * Whether a token's `azp` (the client it was issued to) is ours: one of the configured ids, or another OAuth client of
 * the same Google Cloud project as one of them. The second case is every Android client (one per signing key: the
 * release key, the debug key, Google Play's app signing key), so a new signing key needs only its client in the Cloud
 * Console, not a Worker deploy (2026-11-14: Play testers could not sign in). It is safe because the audience check has
 * already passed: Google issues a token for our Web client id only to clients of the Web client's own project.
 */
export function azpAllowed(azp: string, clientIds: readonly string[]): boolean {
  if (clientIds.includes(azp)) return true;
  const project = projectNumberOf(azp);
  return project !== null && clientIds.some((id) => projectNumberOf(id) === project);
}

/** Google's two documented spellings of the issuer. */
const GOOGLE_ISSUERS = ["accounts.google.com", "https://accounts.google.com"];

/** jose errors that mean "could not get Google's keys" (timeout, non-200, unparseable key set), not "bad token". */
const KEY_FETCH_PROBLEMS = new Set(["ERR_JWKS_TIMEOUT", "ERR_JOSE_GENERIC", "ERR_JWKS_INVALID"]);

/** The configured OAuth client ids (Android, iOS, Web). An empty list means sign-in is not configured. */
export function parseClientIds(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Verifies a Google OpenID Connect ID token (ADR 0007 §1): signature against Google's keys (RS256 only), `iss`,
 * `aud` is one of our client ids, `azp` (when present) is one of our clients (`azpAllowed`), `exp` is present and in the future, and
 * the email is verified. That a token is used only once is decided by the caller (`consumeGoogleToken`), after this passes.
 *
 * `code` of a failure is deliberately coarse: a token that fails any check of where it comes from (signature, issuer,
 * audience, expiry, subject) is only "invalid". One exception: a genuine token of ours whose email Google has not
 * verified is `email_not_verified`, so the app can tell the learner what to fix; it is decided only after every other
 * check passed, so it says nothing about a forged token. Nothing from the token (claims, email, name) is ever put in
 * an error or a log line.
 */
export async function verifyGoogleIdToken(
  idToken: string,
  clientIds: readonly string[],
  deps: Pick<AppDeps, "googleJwks" | "now">,
): Promise<GoogleVerdict> {
  if (clientIds.length === 0) return { ok: false, status: 503, code: "auth_not_configured" };
  try {
    const { payload } = await jwtVerify(idToken, deps.googleJwks, {
      algorithms: ["RS256"],
      issuer: GOOGLE_ISSUERS,
      audience: [...clientIds],
      currentDate: deps.now(),
      requiredClaims: ["sub", "exp", "iss", "aud"],
    });
    if (typeof payload.sub !== "string" || !payload.sub || payload.sub.length > 255) return invalid("sub");
    // Strictly boolean true: an unverified address must never create or sign in to an account.
    if (payload["email_verified"] !== true) return { ok: false, status: 401, code: "email_not_verified" };
    const email = payload["email"];
    if (typeof email !== "string" || !email || email.length > 320) return invalid("email");
    // `azp` (the client the token was issued to) is optional in Google's tokens; when present it must be one of ours.
    const azp = payload["azp"];
    // The azp is an OAuth client id (public, never a secret): naming it in the log says which client to add.
    // A genuine Google token (signature, issuer, expiry checked) for OUR audience, issued to an app client we do not list,
    // is our configuration problem, not the learner's: `unknown_client`, so the app can say so and report it (2026-11-04:
    // every Android sign-in was refused for 10 days because one Android client was missing from GOOGLE_CLIENT_IDS).
    if (azp !== undefined && typeof azp !== "string") return invalid("azp not a string");
    if (azp !== undefined && !azpAllowed(azp, clientIds)) return unknownClient(`azp ${azp.slice(0, 120)}`);
    return { ok: true, identity: { expiresAtSec: payload.exp!, sub: payload.sub, email, givenName: payload["given_name"], name: payload["name"], picture: payload["picture"] } };
  } catch (err) {
    // A token problem is the client's (401). Google's key endpoint being unreachable or answering badly is ours (503).
    const tokenProblem = err instanceof errors.JOSEError && !KEY_FETCH_PROBLEMS.has(err.code);
    if (!tokenProblem) return { ok: false, status: 503, code: "auth_unavailable" };
    let claim = "";
    if (err instanceof errors.JWTClaimValidationFailed || err instanceof errors.JWTExpired) {
      claim = ` ${err.claim} ${err.reason}`;
      // aud and iss are public values (OAuth client ids, Google's issuer): naming them says which id to configure.
      if (err.claim === "aud" || err.claim === "iss") claim += ` ${JSON.stringify(err.payload[err.claim] ?? null).slice(0, 300)}`;
    }
    return invalid(`${(err as errors.JOSEError).code}${claim}`);
  }
}

const invalid = (why: string): GoogleVerdict => ({ ok: false, status: 401, code: "invalid_token", why });
const unknownClient = (why: string): GoogleVerdict => ({ ok: false, status: 401, code: "unknown_client", why });
