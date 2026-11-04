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
      code: "invalid_token" | "email_not_verified" | "auth_not_configured" | "auth_unavailable" | "auth_client_unknown";
      /**
       * Which check refused it, for the Worker's log only (never sent to the client): a jose error code and claim, or a name.
       * For `auth_client_unknown`, "aud <client id>" or "azp <client id>": the id of our own project to add (also recorded in D1).
       */
      why?: string;
    };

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

/** The Google Cloud project number an OAuth client id starts with (`787077342280-abc….apps.googleusercontent.com`), or null. */
const projectOf = (clientId: string): string | null => /^(\d+)-[a-z0-9]+\.apps\.googleusercontent\.com$/.exec(clientId)?.[1] ?? null;

/**
 * A genuine Google token issued to a client of our own Google project that GOOGLE_CLIENT_IDS does not list: our
 * configuration is incomplete (an Android client per signing key, AUTH-SETUP.md), not the learner's token. Every sign-in on
 * that build fails until the id is added, so it is a server error (503), and the caller records it (2026-11-03: the phone's
 * tokens named a second Android client for ten days, unseen because sessions kept refreshing).
 */
function unknownOwnClient(candidate: unknown, clientIds: readonly string[]): string | null {
  if (typeof candidate !== "string") return null;
  const project = projectOf(candidate);
  return project !== null && clientIds.some((id) => projectOf(id) === project) ? candidate : null;
}

/**
 * Verifies a Google OpenID Connect ID token (ADR 0007 §1): signature against Google's keys (RS256 only), `iss`,
 * `aud` is one of our client ids, `azp` (when present) is one of our client ids, `exp` is present and in the future, and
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
    if (azp !== undefined && (typeof azp !== "string" || !clientIds.includes(azp))) {
      const own = unknownOwnClient(azp, clientIds);
      return own ? clientUnknown("azp", own) : invalid(`azp ${String(azp).slice(0, 120)}`);
    }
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
      // jose checks the signature before any claim, so this aud really came from Google. An aud of our own project is our
      // configuration's fault, unless the token is also expired or from another issuer.
      if (err.claim === "aud" && err instanceof errors.JWTClaimValidationFailed) {
        const own = unknownOwnClient(err.payload.aud, clientIds);
        if (own && GOOGLE_ISSUERS.includes(String(err.payload.iss)) && typeof err.payload.exp === "number" && err.payload.exp * 1000 > deps.now().getTime()) {
          return clientUnknown("aud", own);
        }
      }
    }
    return invalid(`${(err as errors.JOSEError).code}${claim}`);
  }
}

const invalid = (why: string): GoogleVerdict => ({ ok: false, status: 401, code: "invalid_token", why });
const clientUnknown = (claim: "aud" | "azp", client: string): GoogleVerdict => ({ ok: false, status: 503, code: "auth_client_unknown", why: `${claim} ${client}` });
