import { GoogleAuthRequest, RefreshRequest, type AuthResponse } from "@app/sync-protocol";
import { and, eq, isNull, or, sql } from "drizzle-orm";
import type { Context } from "hono";
import { Hono } from "hono";
import { getCookie } from "hono/cookie";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { parseClientIds, verifyGoogleIdToken } from "../auth/google";
import { consumeGoogleToken } from "../auth/usedTokens";
import { jwtSecretConfigured, newRefreshToken, signAccessToken } from "../auth/tokens";
import { REVOKED_SESSION_KEEP_DAYS } from "../auth/sweep";
import { authResponse } from "../auth/view";
import { db } from "../db/client";
import { authSessions, signInAlerts, users } from "../db/schema";
import type { AppDeps } from "../deps";
import type { AppEnv } from "../env";
import { apiError } from "../http";
import { readBodyText, readValidated, SMALL_BODY_BYTES } from "../lib/body";
import { sha256Hex } from "../lib/crypto";
import { cleanText, initialDisplayName, safeAvatarUrl, truncate } from "../lib/text";
import { uuidv7 } from "../lib/uuid";

/** Signed-in devices kept per account; signing in on one more drops the least recently created session. */
const MAX_SESSIONS_PER_USER = 20;

/** How long after a refresh rotation the previous refresh token is still accepted (once per retry, re-issuing a token) before it counts as reuse. */
export const REFRESH_GRACE_MS = 30_000;

const NOT_CONFIGURED ="Sign-in is not available on this server yet.";

type SignInOutcome =
  | { ok: true; auth: AuthResponse }
  | { ok: false; status: 401 | 503; code: string; message: string };

/**
 * Counts a sign-in our configuration refused in `sign_in_alerts` (migration 0012), where `reports alerts` and the
 * triage-reports skill find it. Best effort: a failed write (say, the migration not applied yet) is logged and never changes
 * the answer the learner gets.
 */
async function recordSignInAlert(c: Context<AppEnv>, key: string, now: Date): Promise<void> {
  const nowIso = now.toISOString();
  try {
    await db(c.env)
      .insert(signInAlerts)
      .values({ key: key.slice(0, 300), firstAt: nowIso, lastAt: nowIso, count: 1 })
      .onConflictDoUpdate({ target: signInAlerts.key, set: { lastAt: nowIso, count: sql`${signInAlerts.count} + 1` } });
  } catch (e) {
    console.error(JSON.stringify({ type: "sign_in_alert_not_recorded", error: e instanceof Error ? e.message.slice(0, 200) : "unknown" }));
  }
}

/**
 * Verifies a Google ID token and opens an auth session for its account (creating the account on first sign-in).
 * Shared by `POST /google` (the app sends the token as JSON) and `POST /google/web-callback` (the browser posts it as
 * a form), so both check the token exactly the same way. The caller has already checked the server is configured.
 */
async function signInWithGoogle(
  c: Context<AppEnv>,
  deps: AppDeps,
  idToken: string,
  deviceLabel: string | undefined,
): Promise<SignInOutcome> {
  const now = deps.now();
  const verdict = await verifyGoogleIdToken(idToken, parseClientIds(c.env.GOOGLE_CLIENT_IDS), deps);
  if (!verdict.ok) {
    // Which check refused a sign-in (no token, claim value or account data, except an unknown azp client id): without it a
    // 401 on the phone cannot be told apart from a replayed token (2026-11-03, Android sign-in).
    console.warn(JSON.stringify({ type: "google_sign_in_refused", code: verdict.code, why: verdict.why ?? null }));
    if (verdict.code === "auth_client_unknown") {
      await recordSignInAlert(c, `${verdict.code} ${verdict.why ?? ""}`.trim(), now);
      return { ok: false, status: 503, code: verdict.code, message: "Sign-in is temporarily unavailable. Try again in a moment." };
    }
    if (verdict.code === "invalid_token") return { ok: false, status: 401, code: "invalid_token", message: "The Google sign-in token was not accepted." };
    if (verdict.code === "email_not_verified") {
      return { ok: false, status: 401, code: "email_not_verified", message: "The email of this Google account is not verified." };
    }
    return { ok: false, status: 503, code: verdict.code, message: "Sign-in is temporarily unavailable. Try again in a moment." };
  }
  const { identity } = verdict;

  const d = db(c.env);
  // A Google ID token signs in once (audit B11): a second use of the same token, even a valid one, is refused like any bad token.
  // After every other check, so only a genuine token is remembered, and before the account is touched. A sign-in whose answer
  // was lost needs a new token; the app asks Google again on each tap.
  if (!(await consumeGoogleToken(d, idToken, identity.expiresAtSec, now))) {
    console.warn(JSON.stringify({ type: "google_sign_in_refused", code: "invalid_token", why: "replay" }));
    return { ok: false, status: 401, code: "invalid_token", message: "The Google sign-in token was not accepted." };
  }
  const nowIso = now.toISOString();
  const displayName = initialDisplayName(identity.givenName, identity.name);
  const avatarUrl = safeAvatarUrl(identity.picture);

  // One statement: create the account on first sign-in, refresh email and avatar on later ones, and keep a
  // display name the user edited. Matching is by Google `sub` only (never by email), and being one statement it
  // cannot create two accounts when two first sign-ins race.
  //
  // A new account is private (follow requests need the owner's approval) and has a random (v4) id: a time-ordered
  // v7 id would show when the account was made. An existing account keeps its visibility and its id, and a name
  // that is not the user's own still follows Google, but never turns into an empty one.
  const [user] = await d
    .insert(users)
    .values({
      id: crypto.randomUUID(),
      googleSub: identity.sub,
      email: identity.email,
      displayName,
      avatarUrl,
      visibility: "private",
      createdAt: nowIso,
    })
    .onConflictDoUpdate({
      target: users.googleSub,
      set: {
        email: identity.email,
        avatarUrl,
        displayName: sql`CASE WHEN ${users.displayNameCustom} = 1 OR ${displayName} = '' THEN ${users.displayName} ELSE ${displayName} END`,
      },
    })
    .returning();
  if (!user) throw new Error("user upsert returned no row");

  const refresh = await newRefreshToken(now);
  const sessionId = uuidv7(now.getTime());
  const revokedCutoff = new Date(now.getTime() - REVOKED_SESSION_KEEP_DAYS * 24 * 60 * 60 * 1000).toISOString();
  await d.batch([
    d.insert(authSessions).values({
      id: sessionId,
      userId: user.id,
      refreshHash: refresh.hash,
      deviceLabel: deviceLabel ? truncate(cleanText(deviceLabel), 64) || null : null,
      createdAt: nowIso,
      expiresAt: refresh.expiresAt.toISOString(),
    }),
    // Keep the table bounded: drop this user's expired sessions, long-revoked ones and everything but the newest
    // MAX - 1 others. The session just created is never touched (even if clocks make its created_at tie with older
    // ones), so the account ends with at most MAX sessions.
    d.delete(authSessions).where(
      and(
        eq(authSessions.userId, user.id),
        sql`${authSessions.id} <> ${sessionId}`,
        or(
          sql`${authSessions.expiresAt} < ${nowIso}`,
          sql`${authSessions.revokedAt} < ${revokedCutoff}`,
          sql`${authSessions.id} NOT IN (SELECT id FROM auth_sessions WHERE user_id = ${user.id} AND id <> ${sessionId} ORDER BY created_at DESC, id DESC LIMIT ${MAX_SESSIONS_PER_USER - 1})`,
        ),
      ),
    ),
  ]);

  const access = await signAccessToken(c.env.JWT_SECRET, { userId: user.id, sessionId }, now);
  return { ok: true, auth: authResponse(access, refresh.token, user) };
}

// --- The page the Google Identity Services redirect lands on (POST /v1/auth/google/web-callback) -----------------------

/**
 * The only script on the success page. It copies the sign-in result (a JSON data block, which is not executed) into
 * sessionStorage of this origin, where the web app picks it up and deletes it on start, then moves on to the app. A
 * fixed string: its SHA-256 goes into the page's Content-Security-Policy, so nothing else can run on that page.
 */
const HANDOFF_SCRIPT =
  '(function(){var ok=false;try{sessionStorage.setItem("auth.handoff",document.getElementById("auth-handoff").textContent);ok=true}catch(e){}location.replace(ok?"/account?signedIn=1":"/account?signInError=1")})()';

let handoffScriptHash: Promise<string> | undefined;
/** `'sha256-<base64>'` of HANDOFF_SCRIPT, computed once per isolate. */
function handoffScriptSource(): Promise<string> {
  handoffScriptHash ??= crypto.subtle.digest("SHA-256", new TextEncoder().encode(HANDOFF_SCRIPT)).then((digest) => {
    return `'sha256-${btoa(String.fromCharCode(...new Uint8Array(digest)))}'`;
  });
  return handoffScriptHash;
}

/** JSON that is safe inside a `<script type="application/json">` block: no `</script>`, no comment openers, no line separators. */
const jsonForHtml = (value: unknown): string =>
  JSON.stringify(value)
    .replaceAll("<", "\\u003c")
    .replaceAll(">", "\\u003e")
    .replaceAll("&", "\\u0026")
    .replaceAll("\u2028", "\\u2028")
    .replaceAll("\u2029", "\\u2029");

const PAGE_HEAD =
  '<!doctype html>\n<html lang="he" dir="rtl">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<meta name="robots" content="noindex">\n<meta name="referrer" content="no-referrer">';

/** Headers of both pages: nothing here may be cached, framed, sniffed or leak a referrer (the URL carries nothing, but be strict). */
const pageHeaders = (csp: string) => ({
  "Cache-Control": "no-store",
  "Content-Security-Policy": csp,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
});

const BASE_CSP = "default-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";

/** 200: hands the tokens to the web app. The tokens are in the body (a data block) only: never in a header or a URL. */
async function handoffPage(c: Context<AppEnv>, auth: AuthResponse) {
  const html = `${PAGE_HEAD}
<title>מתחברים…</title>
</head>
<body>
<p>מתחברים…</p>
<script type="application/json" id="auth-handoff">${jsonForHtml(auth)}</script>
<script>${HANDOFF_SCRIPT}</script>
<noscript><p><a href="/account?signInError=1">להמשך באפליקציה</a></p></noscript>
</body>
</html>
`;
  return c.html(html, 200, pageHeaders(`${BASE_CSP}; script-src ${await handoffScriptSource()}`));
}

/**
 * A failure page: no script, nothing from the request in it, and a way back to the app. `unverified`: the Google
 * account's email is not verified, which the account screen explains (`signInError=unverified`); every other failure
 * is the generic `signInError=1`.
 */
function signInFailedPage(c: Context<AppEnv>, status: ContentfulStatusCode, opts: { unverified?: boolean } = {}) {
  const back = `/account?signInError=${opts.unverified ? "unverified" : "1"}`;
  const html = `${PAGE_HEAD}
<meta http-equiv="refresh" content="3;url=${back}">
<title>ההתחברות לא הושלמה</title>
</head>
<body>
<p>ההתחברות לא הושלמה. <a href="${back}">חזרה לאפליקציה</a></p>
<p dir="ltr" lang="en">Sign-in did not complete. <a href="${back}">Back to the app</a></p>
</body>
</html>
`;
  return c.html(html, status, pageHeaders(BASE_CSP));
}

/** Constant-time equality for two strings (the CSRF cookie against the form field). */
function sameString(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a);
  const y = new TextEncoder().encode(b);
  let diff = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** /v1/auth/*. `google`, `google/web-callback` and `refresh` are public (see PUBLIC_ROUTES in auth/gate.ts); `logout` needs a token. */
export function authRoutes(deps: AppDeps) {
  const r = new Hono<AppEnv>();

  r.post("/google", async (c) => {
    if (parseClientIds(c.env.GOOGLE_CLIENT_IDS).length === 0 || !jwtSecretConfigured(c.env.JWT_SECRET)) {
      return apiError(c, 503, "auth_not_configured", NOT_CONFIGURED);
    }
    const body = await readValidated(c, GoogleAuthRequest, SMALL_BODY_BYTES);
    const outcome = await signInWithGoogle(c, deps, body.idToken, body.deviceLabel);
    return outcome.ok ? c.json(outcome.auth) : apiError(c, outcome.status, outcome.code, outcome.message);
  });

  /**
   * The web app's sign-in (Google Identity Services with `ux_mode: "redirect"`; a popup is unreliable in an iOS
   * home-screen web app). GIS makes the browser POST a form (`credential` = the ID token, `g_csrf_token`) to this
   * URL. The answer is a page, not JSON, because it is a top-level navigation: the page hands the tokens to the web
   * app through sessionStorage (so they never appear in a URL) and moves on to /account.
   */
  r.post("/google/web-callback", async (c) => {
    if (parseClientIds(c.env.GOOGLE_CLIENT_IDS).length === 0 || !jwtSecretConfigured(c.env.JWT_SECRET)) {
      return signInFailedPage(c, 503);
    }
    if (!/^application\/x-www-form-urlencoded\b/i.test(c.req.header("content-type") ?? "")) return signInFailedPage(c, 400);
    const form = new URLSearchParams(await readBodyText(c.req.raw, SMALL_BODY_BYTES));

    // Double-submit CSRF check (Google's documented defence for this flow): the `g_csrf_token` cookie that GIS sets on
    // our origin must equal the form field. It comes before everything else, so a forged post costs no key fetch and
    // no D1 access, and signs nobody in as the attacker's account.
    const cookie = getCookie(c, "g_csrf_token");
    const field = form.get("g_csrf_token");
    if (!cookie || !field || !sameString(cookie, field)) return signInFailedPage(c, 400);

    const parsed = GoogleAuthRequest.safeParse({ idToken: form.get("credential") ?? "", deviceLabel: "web" });
    if (!parsed.success) return signInFailedPage(c, 400);

    const outcome = await signInWithGoogle(c, deps, parsed.data.idToken, parsed.data.deviceLabel);
    if (outcome.ok) return handoffPage(c, outcome.auth);
    return signInFailedPage(c, outcome.status, { unverified: outcome.code === "email_not_verified" });
  });

  r.post("/refresh", async (c) => {
    const now = deps.now();
    if (!jwtSecretConfigured(c.env.JWT_SECRET)) return apiError(c, 503, "auth_not_configured", NOT_CONFIGURED);
    const body = await readValidated(c, RefreshRequest, SMALL_BODY_BYTES);

    const d = db(c.env);
    const nowIso = now.toISOString();
    const presented = await sha256Hex(body.refreshToken);

    const [found] = await d
      .select({ session: authSessions, user: users })
      .from(authSessions)
      .innerJoin(users, eq(users.id, authSessions.userId))
      .where(or(eq(authSessions.refreshHash, presented), eq(authSessions.prevRefreshHash, presented)))
      .limit(1);
    if (!found) return apiError(c, 401, "invalid_refresh", "Sign in again.");
    const { session, user } = found;

    const revoke = () =>
      d
        .update(authSessions)
        .set({ revokedAt: nowIso })
        .where(and(eq(authSessions.id, session.id), isNull(authSessions.revokedAt)));
    const reused = async () => {
      await revoke();
      return apiError(c, 401, "refresh_reused", "This sign-in was used twice and has been closed. Sign in again.");
    };

    // The token that was current before the last rotation. Within REFRESH_GRACE_MS of that rotation this is almost always the
    // rightful client retrying after a response that never arrived (a dropped connection): it is given a fresh token
    // (below) instead of being signed out. Later, whoever holds it replays an old copy, or lost the race to the rightful
    // client: either way the session cannot be trusted any more.
    const previous = session.refreshHash !== presented;
    if (previous) {
      const rotatedMs = session.rotatedAt === null ? Number.NaN : Date.parse(session.rotatedAt);
      const inGrace =
        Number.isFinite(rotatedMs) && now.getTime() - rotatedMs <= REFRESH_GRACE_MS && session.revokedAt === null && session.expiresAt > nowIso;
      if (!inGrace) return reused();
    }
    if (session.revokedAt !== null || session.expiresAt <= nowIso) return apiError(c, 401, "invalid_refresh", "Sign in again.");

    // Rotate with a compare-and-set on the hash that is current now, so two concurrent refreshes with the same token cannot
    // both succeed. A retry inside the grace window keeps `prev_refresh_hash` and `rotated_at` as they were (the window
    // still ends REFRESH_GRACE_MS after the real rotation, and the same old token can retry again within it); only the
    // current hash changes, so the token the lost response carried is dead and the one answered now is the live one.
    const next = await newRefreshToken(now);
    const rotated = await d
      .update(authSessions)
      .set({
        refreshHash: next.hash,
        ...(previous ? {} : { prevRefreshHash: presented, rotatedAt: nowIso }),
        expiresAt: next.expiresAt.toISOString(),
      })
      .where(
        and(
          eq(authSessions.id, session.id),
          eq(authSessions.refreshHash, session.refreshHash),
          isNull(authSessions.revokedAt),
        ),
      )
      .returning({ id: authSessions.id });
    if (rotated.length !== 1) return reused();

    const access = await signAccessToken(c.env.JWT_SECRET, { userId: user.id, sessionId: session.id }, now);
    return c.json(authResponse(access, next.token, user));
  });

  r.post("/logout", async (c) => {
    await db(c.env)
      .update(authSessions)
      .set({ revokedAt: deps.now().toISOString() })
      .where(
        and(
          eq(authSessions.id, c.get("sessionId")),
          eq(authSessions.userId, c.get("userId")),
          isNull(authSessions.revokedAt),
        ),
      );
    return c.body(null, 204);
  });

  return r;
}
