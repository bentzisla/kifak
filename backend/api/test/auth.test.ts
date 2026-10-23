import { ApiError, AuthResponse, MeResponse } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { decodeJwt, jwtVerify, SignJWT } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/lib/crypto";
import { REFRESH_GRACE_MS } from "../src/routes/auth";
import { CLIENT_ID, clock, client, countRows, DAY_MS, googleToken, makeApp, OTHER_CLIENT_ID, sessionEvent, T0, testEnv, unique } from "./helpers";

beforeEach(() => {
  clock.ms = T0;
});

const secretKey = () => new TextEncoder().encode(env.JWT_SECRET);
const apiError = (c: { json: <T>() => T }) => ApiError.parse(c.json());
const sessionRow = (sid: string) => env.DB.prepare("SELECT * FROM auth_sessions WHERE id = ?").bind(sid).first<Record<string, any>>();
const userBySub = (sub: string) => env.DB.prepare("SELECT * FROM users WHERE google_sub = ?").bind(sub).first<Record<string, any>>();

/** An access token signed with the real secret, for tests that need a token the server did not mint. */
async function forgeAccess(claims: { sub?: string; sid?: string; iat?: number; exp?: number | null }, secret = env.JWT_SECRET) {
  const iat = claims.iat ?? Math.floor(T0 / 1000);
  const jwt = new SignJWT(claims.sid === undefined ? {} : { sid: claims.sid }).setProtectedHeader({ alg: "HS256" }).setIssuedAt(iat);
  if (claims.sub !== undefined) jwt.setSubject(claims.sub);
  if (claims.exp !== null) jwt.setExpirationTime(claims.exp ?? iat + 3600);
  return jwt.sign(new TextEncoder().encode(secret));
}

describe("POST /v1/auth/google", () => {
  it("creates the account and answers with tokens", async () => {
    const c = client();
    const idToken = await googleToken({ name: "Dana Levi", picture: "https://lh3.googleusercontent.com/a/dana" });
    const claims = decodeJwt(idToken);
    const res = await c.send("POST", "/v1/auth/google", { idToken, deviceLabel: "Pixel 8" });
    expect(res.status).toBe(200);
    const auth = AuthResponse.parse(res.json());

    expect(auth.user).toMatchObject({ displayName: "Dana Levi", handle: null, avatarUrl: "https://lh3.googleusercontent.com/a/dana", createdAt: new Date(T0).toISOString() });
    // A random (v4) id: a time-ordered v7 id would say when the account was made. The auth session id is still a v7.
    expect(auth.user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    // The email never travels back in the auth response.
    expect(res.text).not.toContain(String(claims["email"]));
    expect(auth.user).not.toHaveProperty("email");

    // Access token: HS256, sub = user id, sid = the session, one hour.
    const { payload, protectedHeader } = await jwtVerify(auth.accessToken, secretKey(), { currentDate: new Date(T0) });
    expect(protectedHeader.alg).toBe("HS256");
    expect(payload.sub).toBe(auth.user.id);
    expect(payload.exp! - payload.iat!).toBe(3600);
    expect(auth.accessTokenExpiresAt).toBe(new Date(T0 + 3600_000).toISOString());

    // Refresh token: 32 random bytes as base64url, and only its SHA-256 is stored.
    expect(auth.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    const row = await sessionRow(payload["sid"] as string);
    expect(row).toMatchObject({
      user_id: auth.user.id,
      refresh_hash: await sha256Hex(auth.refreshToken),
      prev_refresh_hash: null,
      revoked_at: null,
      device_label: "Pixel 8",
      expires_at: new Date(T0 + 180 * DAY_MS).toISOString(),
    });
    expect(JSON.stringify(row)).not.toContain(auth.refreshToken);

    const user = await userBySub(claims.sub!);
    expect(user).toMatchObject({ id: auth.user.id, email: claims["email"], display_name_custom: 0 });
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("signs the same Google account into the same user, with a new session, and refreshes email and avatar", async () => {
    const c = client();
    const first = await c.signIn({ email: "old@example.com", picture: "https://lh3.googleusercontent.com/a/old" });
    const sub = decodeJwt(first.idToken).sub!;
    const again = await c.send("POST", "/v1/auth/google", {
      idToken: await googleToken({ sub, email: "new@example.com", picture: "https://lh3.googleusercontent.com/a/new", name: "Renamed On Google" }),
    });
    const second = AuthResponse.parse(again.json());
    expect(second.user.id).toBe(first.user.id);
    expect(second.user.avatarUrl).toBe("https://lh3.googleusercontent.com/a/new");
    expect(second.user.displayName).toBe("Renamed On Google"); // not edited by the user, so it follows Google
    expect(await userBySub(sub)).toMatchObject({ email: "new@example.com" });
    expect(await countRows("auth_sessions", first.user.id)).toBe(2);
    expect(second.refreshToken).not.toBe(first.refreshToken);
  });

  it("keeps a display name the user edited", async () => {
    const c = client();
    const first = await c.signIn({ name: "From Google" });
    const patched = await c.send("PATCH", "/v1/me", { displayName: "My Own Name" }, first.bearer);
    expect(patched.status).toBe(200);
    const sub = decodeJwt(first.idToken).sub!;
    const again = AuthResponse.parse((await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ sub, name: "Google Changed It" }) })).json());
    expect(again.user.displayName).toBe("My Own Name");
  });

  it("builds a safe display name and avatar from what Google sends", async () => {
    const c = client();
    const long = (await c.signIn({ name: "ש".repeat(60) })).user.displayName;
    expect(long).toBe("ש".repeat(40));
    expect((await c.signIn({ name: "  \u202Eevil\u0007  name " })).user.displayName).toBe("evil name");
    // No name at all is an empty name (the app shows its own word for it), never the email's local part.
    const noName = await c.signIn({ name: undefined, email: "dana.levi@example.com" });
    expect(noName.user.displayName).toBe("");
    expect(JSON.stringify(noName.user)).not.toContain("dana.levi");
    expect((await c.signIn({ name: "   ", email: "x@example.com" })).user.displayName).toBe("");
    // Only https avatars are kept; anything else would reach other users' clients through the friends view.
    expect((await c.signIn({ picture: "http://insecure.example.com/a.png" })).user.avatarUrl).toBeNull();
    expect((await c.signIn({ picture: "javascript:alert(1)" })).user.avatarUrl).toBeNull();
    expect((await c.signIn({ picture: "https://user:pw@example.com/a.png" })).user.avatarUrl).toBeNull();
    expect((await c.signIn({ picture: undefined })).user.avatarUrl).toBeNull();
    // An emoji at the cut must not leave half a surrogate pair.
    expect((await c.signIn({ name: `${"a".repeat(39)}😀` })).user.displayName).toBe("a".repeat(39));
  });

  it("names a new account by the Google given_name, then name, and never by the email (F9)", async () => {
    const c = client();
    // given_name wins over the full name: a friend needs a first name, not a surname.
    expect((await c.signIn({ given_name: "Dana", family_name: "Levi", name: "Dana Levi" })).user.displayName).toBe("Dana");
    expect((await c.signIn({ given_name: "דנה", name: "דנה לוי" })).user.displayName).toBe("דנה");
    // Without given_name, the full name; without either, nothing.
    expect((await c.signIn({ name: "Dana Levi" })).user.displayName).toBe("Dana Levi");
    expect((await c.signIn({ given_name: undefined, name: undefined, email: "dana.levi@example.com" })).user.displayName).toBe("");
    // A claim with nothing readable in it is skipped for the next one.
    expect((await c.signIn({ given_name: "\u200B\u200E 😀", name: "Dana Levi" })).user.displayName).toBe("Dana Levi");
    expect((await c.signIn({ given_name: 7, name: ["x"] })).user.displayName).toBe("");
    // The same cleaning as everywhere: format characters out, bounded length.
    expect((await c.signIn({ given_name: "Da\u200Bna\u202E" })).user.displayName).toBe("Dana");
    expect((await c.signIn({ given_name: "x".repeat(90) })).user.displayName).toBe("x".repeat(40));
  });

  it("starts every new account private, and keeps the choice of an existing one", async () => {
    const c = client();
    const a = await c.signIn();
    expect(await env.DB.prepare("SELECT visibility FROM users WHERE id = ?").bind(a.user.id).first()).toEqual({ visibility: "private" });
    await c.send("PATCH", "/v1/me", { visibility: "followers" }, a.bearer);
    await c.signInAgain(a);
    expect(await env.DB.prepare("SELECT visibility FROM users WHERE id = ?").bind(a.user.id).first()).toEqual({ visibility: "followers" });
  });

  it("keeps the stored name when a later sign-in brings no readable name", async () => {
    const c = client();
    const first = await c.signIn({ given_name: "Dana" });
    const sub = decodeJwt(first.idToken).sub!;
    const again = AuthResponse.parse((await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ sub, name: undefined, given_name: undefined }) })).json());
    expect(again.user.displayName).toBe("Dana"); // never overwritten with an empty name
    const renamed = AuthResponse.parse((await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ sub, given_name: "Dani" }) })).json());
    expect(renamed.user.displayName).toBe("Dani"); // a name that is not the user's own still follows Google
  });

  const unsignedToken = () => {
    const b64 = (o: object) => btoa(JSON.stringify(o)).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
    const now = Math.floor(T0 / 1000);
    return `${b64({ alg: "none", typ: "JWT" })}.${b64({ iss: "accounts.google.com", aud: CLIENT_ID, sub: unique("sub"), email: "a@example.com", email_verified: true, iat: now, exp: now + 3600 })}.`;
  };
  const nowSec = () => Math.floor(T0 / 1000);
  const rejected: [string, () => Promise<string>][] = [
    ["wrong audience", () => googleToken({ aud: "someone-else.apps.googleusercontent.com" })],
    ["audience list without one of ours", () => googleToken({ aud: ["a.apps.googleusercontent.com", "b.apps.googleusercontent.com"] })],
    ["wrong issuer", () => googleToken({ iss: "https://evil.example.com" })],
    ["look-alike issuer", () => googleToken({ iss: "https://accounts.google.com.evil.example" })],
    ["missing issuer", () => googleToken({ iss: undefined })],
    ["expired", () => googleToken({ exp: nowSec() - 1 })],
    ["no expiry at all", () => googleToken({ exp: undefined })],
    ["no email", () => googleToken({ email: undefined })],
    ["no subject", () => googleToken({ sub: undefined })],
    ["signed with a key that is not Google's", () => googleToken({}, { signWith: "attacker" })],
    ["unknown key id", () => googleToken({}, { kid: "not-in-the-jwks" })],
    ["alg none", async () => unsignedToken()],
    ["not a JWT", async () => "not-a-jwt"],
    ["empty parts", async () => ".."],
  ];
  it.each(rejected)("rejects a token with %s", async (_name, make) => {
    const c = client();
    const idToken = await make();
    const sub = (() => {
      try {
        return decodeJwt(idToken).sub;
      } catch {
        return undefined;
      }
    })();
    const res = await c.send("POST", "/v1/auth/google", { idToken });
    expect(res.status).toBe(401);
    expect(apiError(res).error.code).toBe("invalid_token");
    expect(res.headers.get("set-cookie")).toBeNull();
    if (sub) expect(await userBySub(sub)).toBeNull(); // nothing was created
  });

  // A genuine token of ours whose email is not verified (strictly `true` counts) gets its own code, so the app can say
  // what to fix; it still signs nobody in and creates nothing.
  const unverified: [string, () => Promise<string>][] = [
    ["unverified email", () => googleToken({ email_verified: false })],
    ["email_verified as a string", () => googleToken({ email_verified: "true" })],
    ["email_verified missing", () => googleToken({ email_verified: undefined })],
  ];
  it.each(unverified)("refuses a token with %s as email_not_verified", async (_name, make) => {
    const c = client();
    const idToken = await make();
    const res = await c.send("POST", "/v1/auth/google", { idToken });
    expect(res.status).toBe(401);
    expect(apiError(res).error.code).toBe("email_not_verified");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(await userBySub(decodeJwt(idToken).sub!)).toBeNull();
  });

  it("checks where a token comes from before its email: a forged unverified token is only invalid", async () => {
    const c = client();
    for (const idToken of [
      await googleToken({ email_verified: false }, { signWith: "attacker" }),
      await googleToken({ email_verified: false, aud: "someone-else.apps.googleusercontent.com" }),
      await googleToken({ email_verified: false, exp: nowSec() - 1 }),
    ]) {
      const res = await c.send("POST", "/v1/auth/google", { idToken });
      expect(apiError(res).error.code).toBe("invalid_token");
    }
  });

  it("does not echo anything from a rejected token", async () => {
    const c = client();
    const idToken = await googleToken({ email_verified: false, email: "secret.person@example.com", name: "Secret Person" });
    const res = await c.send("POST", "/v1/auth/google", { idToken });
    expect(res.status).toBe(401);
    for (const leak of ["secret.person", "Secret Person", idToken.slice(20, 60)]) expect(res.text).not.toContain(leak);
  });

  it("accepts either spelling of the issuer and any configured client id", async () => {
    const c = client();
    for (const overrides of [{ iss: "accounts.google.com" }, { iss: "https://accounts.google.com" }, { aud: OTHER_CLIENT_ID }, { aud: ["unrelated", CLIENT_ID] }]) {
      const res = await c.send("POST", "/v1/auth/google", { idToken: await googleToken(overrides) });
      expect(res.status, JSON.stringify(overrides)).toBe(200);
    }
  });

  it("answers 503 for every token while no client id is configured", async () => {
    for (const ids of ["", " , ,"]) {
      const c = client(makeApp(), testEnv({ GOOGLE_CLIENT_IDS: ids }));
      const idToken = await googleToken();
      const res = await c.send("POST", "/v1/auth/google", { idToken });
      expect(res.status).toBe(503);
      expect(apiError(res).error.code).toBe("auth_not_configured");
      expect(await userBySub(decodeJwt(idToken).sub!)).toBeNull();
    }
  });

  it("answers 503 without a usable JWT secret, and creates nothing", async () => {
    for (const JWT_SECRET of [undefined, "", "too-short-secret"]) {
      const c = client(makeApp(), testEnv({ JWT_SECRET }));
      const idToken = await googleToken();
      const res = await c.send("POST", "/v1/auth/google", { idToken });
      expect(res.status).toBe(503);
      expect(apiError(res).error.code).toBe("auth_not_configured");
      expect(await userBySub(decodeJwt(idToken).sub!)).toBeNull();
    }
  });

  it("answers 503 (not 401) when Google's keys cannot be fetched", async () => {
    const c = client(
      makeApp({
        googleJwks: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    );
    const res = await c.send("POST", "/v1/auth/google", { idToken: await googleToken() });
    expect(res.status).toBe(503);
    expect(apiError(res).error.code).toBe("auth_unavailable");
  });

  it("validates the body and bounds its size", async () => {
    const c = client();
    expect((await c.send("POST", "/v1/auth/google", {})).status).toBe(400);
    expect((await c.send("POST", "/v1/auth/google", { idToken: "" })).status).toBe(400);
    expect((await c.send("POST", "/v1/auth/google", { idToken: "x".repeat(8193) })).status).toBe(400);
    expect((await c.call("/v1/auth/google", { method: "POST", body: "{not json" })).status).toBe(400);
    const big = await c.call("/v1/auth/google", { method: "POST", body: JSON.stringify({ idToken: "x".repeat(20_000) }) });
    expect(big.status).toBe(413);
    expect(apiError(big).error.code).toBe("payload_too_large");
    const declared = await c.call("/v1/auth/google", { method: "POST", body: "{}", headers: { "content-length": "999999" } });
    expect(declared.status).toBe(413);
  });
});

describe("POST /v1/auth/refresh", () => {
  it("rotates the refresh token and keeps the old hash as the previous one", async () => {
    const c = client();
    const a = await c.signIn();
    clock.ms = T0 + 10 * 60_000;
    const res = await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    expect(res.status).toBe(200);
    const b = AuthResponse.parse(res.json());
    expect(b.user.id).toBe(a.user.id);
    expect(b.refreshToken).not.toBe(a.refreshToken);
    expect(b.accessToken).not.toBe(a.accessToken);
    expect(b.accessTokenExpiresAt).toBe(new Date(clock.ms + 3600_000).toISOString());

    const sid = decodeJwt(b.accessToken)["sid"] as string;
    expect(sid).toBe(decodeJwt(a.accessToken)["sid"]);
    expect(await sessionRow(sid)).toMatchObject({
      refresh_hash: await sha256Hex(b.refreshToken),
      prev_refresh_hash: await sha256Hex(a.refreshToken),
      rotated_at: new Date(clock.ms).toISOString(),
      revoked_at: null,
      expires_at: new Date(clock.ms + 180 * DAY_MS).toISOString(),
    });
    expect((await c.send("GET", "/v1/me", undefined, b.accessToken)).status).toBe(200);
  });

  it("treats a replay of the previous token after the grace window as theft: the session is revoked, new tokens included", async () => {
    const c = client();
    const a = await c.signIn();
    const b = AuthResponse.parse((await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken })).json());

    clock.ms += REFRESH_GRACE_MS + 1;
    const replay = await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    expect(replay.status).toBe(401);
    expect(apiError(replay).error.code).toBe("refresh_reused");

    const sid = decodeJwt(a.accessToken)["sid"] as string;
    expect((await sessionRow(sid))?.["revoked_at"]).toBe(new Date(T0 + REFRESH_GRACE_MS + 1).toISOString());
    const legit = await c.send("POST", "/v1/auth/refresh", { refreshToken: b.refreshToken });
    expect(legit.status).toBe(401);
    expect(apiError(legit).error.code).toBe("invalid_refresh");
    expect((await c.send("GET", "/v1/me", undefined, b.accessToken)).status).toBe(401);
    expect((await c.send("GET", "/v1/me", undefined, a.accessToken)).status).toBe(401);
  });

  it("revokes only the replayed session, not the user's other devices", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    await c.send("POST", "/v1/auth/refresh", { refreshToken: phone.refreshToken });
    clock.ms += REFRESH_GRACE_MS + 1;
    await c.send("POST", "/v1/auth/refresh", { refreshToken: phone.refreshToken }); // replay
    expect((await c.send("GET", "/v1/me", undefined, web.bearer)).status).toBe(200);
  });

  it("answers a retry of the previous token within the grace window with a fresh token (a lost response must not sign the learner out)", async () => {
    const c = client();
    const a = await c.signIn();
    // The refresh succeeded on the server, but the response never reached the device, which still holds `a`.
    const lost = await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    expect(lost.status).toBe(200);

    clock.ms += 5_000;
    const retry = await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    expect(retry.status).toBe(200);
    const b = AuthResponse.parse(retry.json());
    expect(b.refreshToken).not.toBe(a.refreshToken);
    expect((await c.send("GET", "/v1/me", undefined, b.accessToken)).status).toBe(200);
    const sid = decodeJwt(a.accessToken)["sid"] as string;
    expect((await sessionRow(sid))?.["revoked_at"]).toBeNull();

    // A second lost response inside the same window is answered too (the window ends 30 s after the real rotation, not after the retry).
    clock.ms += 20_000;
    const again = AuthResponse.parse((await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken })).json());
    expect(again.refreshToken).not.toBe(b.refreshToken);

    // The newest token is the live one and keeps rotating normally.
    const next = await c.send("POST", "/v1/auth/refresh", { refreshToken: again.refreshToken });
    expect(next.status).toBe(200);
    expect((await sessionRow(sid))?.["revoked_at"]).toBeNull();
  });

  it("ends the grace window 30 seconds after the rotation, even if a retry came in between", async () => {
    const c = client();
    const a = await c.signIn();
    await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    clock.ms += REFRESH_GRACE_MS - 1_000;
    expect((await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken })).status).toBe(200);
    clock.ms += 2_000;
    const late = await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    expect(late.status).toBe(401);
    expect(apiError(late).error.code).toBe("refresh_reused");
    const sid = decodeJwt(a.accessToken)["sid"] as string;
    expect((await sessionRow(sid))?.["revoked_at"]).not.toBeNull();
  });

  it("does not give a revoked session a grace token", async () => {
    const c = client();
    const a = await c.signIn();
    await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    const sid = decodeJwt(a.accessToken)["sid"] as string;
    await env.DB.prepare("UPDATE auth_sessions SET revoked_at = ? WHERE id = ?").bind(new Date(clock.ms).toISOString(), sid).run();
    expect((await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken })).status).toBe(401);
  });

  it("lets exactly one of two simultaneous refreshes with the same token succeed", async () => {
    const c = client();
    const a = await c.signIn();
    const [x, y] = await Promise.all([
      c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken }),
      c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken }),
    ]);
    expect([x.status, y.status].sort()).toEqual([200, 401]);
    const loser = x.status === 401 ? x : y;
    expect(apiError(loser).error.code).toBe("refresh_reused");
  });

  it("refuses unknown, malformed and expired refresh tokens", async () => {
    const c = client();
    const a = await c.signIn();
    for (const refreshToken of ["nope", "x".repeat(43), a.refreshToken.toUpperCase()]) {
      const res = await c.send("POST", "/v1/auth/refresh", { refreshToken });
      expect(res.status).toBe(401);
      expect(apiError(res).error.code).toBe("invalid_refresh");
    }
    expect((await c.send("POST", "/v1/auth/refresh", {})).status).toBe(400);
    expect((await c.send("POST", "/v1/auth/refresh", { refreshToken: "x".repeat(513) })).status).toBe(400);

    clock.ms = T0 + 181 * DAY_MS;
    const expired = await c.send("POST", "/v1/auth/refresh", { refreshToken: a.refreshToken });
    expect(expired.status).toBe(401);
    expect(apiError(expired).error.code).toBe("invalid_refresh");
  });
});

describe("access tokens and the auth gate", () => {
  it("rejects requests without a valid bearer token", async () => {
    const c = client();
    const a = await c.signIn();
    const missing = await c.call("/v1/me");
    expect(missing.status).toBe(401);
    expect(apiError(missing).error.code).toBe("unauthorized");
    expect(missing.headers.get("www-authenticate")).toBe("Bearer");
    for (const authorization of ["Basic dXNlcjpwYXNz", "Bearer", "Bearer ", `Bearer ${a.accessToken} extra`, "Bearer not-a-token", `${a.accessToken}`]) {
      const res = await c.call("/v1/me", { headers: { authorization } });
      expect(res.status, authorization).toBe(401);
    }
    expect((await c.call("/v1/me", { headers: { authorization: `bearer ${a.accessToken}` } })).status).toBe(200); // the scheme is case-insensitive
  });

  it("rejects tokens signed with another secret, with alg none, without exp, and expired ones", async () => {
    const c = client();
    const a = await c.signIn();
    const sub = a.user.id;
    const sid = decodeJwt(a.accessToken)["sid"] as string;

    const otherSecret = await forgeAccess({ sub, sid }, "another-secret-another-secret-another-secret");
    const noExp = await forgeAccess({ sub, sid, exp: null });
    const expired = await forgeAccess({ sub, sid, iat: Math.floor(T0 / 1000) - 7200, exp: Math.floor(T0 / 1000) - 3600 });
    const noSid = await forgeAccess({ sub });
    const noSub = await forgeAccess({ sid });
    const b64 = (o: object) => btoa(JSON.stringify(o)).replaceAll("=", "").replaceAll("+", "-").replaceAll("/", "_");
    const none = `${b64({ alg: "none" })}.${b64({ sub, sid, iat: Math.floor(T0 / 1000), exp: Math.floor(T0 / 1000) + 3600 })}.`;
    const tampered = `${a.accessToken.slice(0, -4)}AAAA`;
    for (const [name, token] of Object.entries({ otherSecret, noExp, expired, noSid, noSub, none, tampered })) {
      const res = await c.call("/v1/me", { bearer: token });
      expect(res.status, name).toBe(401);
    }
    expect((await c.call("/v1/me", { bearer: a.accessToken })).status).toBe(200);
  });

  it("expires an access token after one hour", async () => {
    const c = client();
    const a = await c.signIn();
    clock.ms = T0 + 3600_000 - 1000;
    expect((await c.call("/v1/me", { bearer: a.accessToken })).status).toBe(200);
    clock.ms = T0 + 3600_000 + 1000;
    expect((await c.call("/v1/me", { bearer: a.accessToken })).status).toBe(401);
  });

  it("checks the session behind the token: unknown, someone else's, revoked and expired ones are refused", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    const sidA = decodeJwt(a.accessToken)["sid"] as string;
    const sidB = decodeJwt(b.accessToken)["sid"] as string;

    expect((await c.call("/v1/me", { bearer: await forgeAccess({ sub: a.user.id, sid: "no-such-session" }) })).status).toBe(401);
    // A genuine session id of another user paired with this user's id (a token the server never issued).
    expect((await c.call("/v1/me", { bearer: await forgeAccess({ sub: a.user.id, sid: sidB }) })).status).toBe(401);
    expect((await c.call("/v1/me", { bearer: await forgeAccess({ sub: b.user.id, sid: sidA }) })).status).toBe(401);

    await env.DB.prepare("UPDATE auth_sessions SET expires_at = ? WHERE id = ?").bind(new Date(T0 - 1000).toISOString(), sidA).run();
    expect((await c.call("/v1/me", { bearer: a.accessToken })).status).toBe(401);
    expect((await c.call("/v1/me", { bearer: b.accessToken })).status).toBe(200);
  });

  it("closes the session on logout, for the access and the refresh token alike", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    expect((await c.send("POST", "/v1/auth/logout", undefined, undefined)).status).toBe(401);

    const out = await c.send("POST", "/v1/auth/logout", undefined, phone.bearer);
    expect(out.status).toBe(204);
    expect(out.text).toBe("");
    expect((await c.call("/v1/me", { bearer: phone.bearer })).status).toBe(401);
    const refresh = await c.send("POST", "/v1/auth/refresh", { refreshToken: phone.refreshToken });
    expect(refresh.status).toBe(401);
    expect(apiError(refresh).error.code).toBe("invalid_refresh");
    expect((await c.call("/v1/me", { bearer: web.bearer })).status).toBe(200); // the other device stays signed in
    expect((await c.send("POST", "/v1/auth/logout", undefined, phone.bearer)).status).toBe(401); // no second logout with a dead token
  });

  it("keeps at most 20 sessions per account and sweeps expired ones on sign-in", async () => {
    const c = client();
    const first = await c.signIn();
    for (let i = 0; i < 21; i++) await c.signInAgain(first);
    expect(await countRows("auth_sessions", first.user.id)).toBe(20);
    clock.ms = T0 + 200 * DAY_MS; // every older session has expired by now
    await c.signInAgain(first);
    expect(await countRows("auth_sessions", first.user.id)).toBe(1);
  });

  it("protects every /v1 route by default: only health, the sign-in routes and the error reports are public", async () => {
    const app = makeApp();
    const c = client(app);
    // POST /v1/client-errors is public on purpose (guests report too) and covered by test/clientErrors.test.ts.
    const publicRoutes = new Set(["GET /v1/health", "POST /v1/auth/google", "POST /v1/auth/google/web-callback", "POST /v1/auth/refresh", "POST /v1/client-errors"]);
    const routes = app.routes.filter((r) => r.path.startsWith("/v1/") && r.method !== "ALL");
    expect(routes.map((r) => `${r.method} ${r.path}`)).toEqual(expect.arrayContaining(["POST /v1/auth/logout", "GET /v1/me", "PATCH /v1/me", "DELETE /v1/me", "POST /v1/sync"]));
    for (const r of routes) {
      const key = `${r.method} ${r.path}`;
      if (publicRoutes.has(key)) continue;
      const res = await c.call(r.path, { method: r.method });
      expect(res.status, key).toBe(401);
    }
    // Unknown paths are not a way to probe either: 401 without a token, 404 with one.
    expect((await c.call("/v1/x")).status).toBe(401);
    const a = await c.signIn();
    expect((await c.call("/v1/x", { bearer: a.bearer })).status).toBe(404);
  });
});

describe("GET/PATCH/DELETE /v1/me", () => {
  it("returns the owner's profile, including the email and the privacy switches", async () => {
    const c = client();
    const a = await c.signIn({ email: "owner@example.com", name: "Owner" });
    const res = await c.call("/v1/me", { bearer: a.bearer });
    expect(res.status).toBe(200);
    const me = MeResponse.parse(res.json());
    expect(me.user).toEqual({
      id: a.user.id,
      displayName: "Owner",
      handle: null,
      avatarUrl: a.user.avatarUrl,
      createdAt: new Date(T0).toISOString(),
      email: "owner@example.com",
      visibility: "private", // a new account needs approval for followers until its owner opens it
      searchable: true,
    });
  });

  it("changes the display name only, trimmed and cleaned", async () => {
    const c = client();
    const a = await c.signIn({ name: "Before" });
    const res = await c.send("PATCH", "/v1/me", { displayName: "  Dana   Levi  " }, a.bearer);
    expect(res.status).toBe(200);
    expect(MeResponse.parse(res.json()).user.displayName).toBe("Dana Levi");
    expect(await env.DB.prepare("SELECT display_name, display_name_custom FROM users WHERE id = ?").bind(a.user.id).first()).toEqual({ display_name: "Dana Levi", display_name_custom: 1 });

    // Control characters and bidi overrides are dropped.
    const cleaned = await c.send("PATCH", "/v1/me", { displayName: "ab\u202Ecd\u0000" }, a.bearer);
    expect(MeResponse.parse(cleaned.json()).user.displayName).toBe("abcd");
  });

  it("refuses a bad name and ignores every other field", async () => {
    const c = client();
    const a = await c.signIn({ name: "Stable", email: "stable@example.com" });
    for (const displayName of ["", "   ", "x".repeat(41), 5, null, "\u0007\u202E"]) {
      expect((await c.send("PATCH", "/v1/me", { displayName }, a.bearer)).status, JSON.stringify(displayName)).toBe(400);
    }
    // A name with nothing readable once cleaned is `invalid_name` (F13); a malformed field is `bad_request`.
    expect((await c.send("PATCH", "/v1/me", { displayName: "\u0007\u202E" }, a.bearer)).json<any>().error.code).toBe("invalid_name");
    expect((await c.send("PATCH", "/v1/me", { displayName: "" }, a.bearer)).json<any>().error.code).toBe("bad_request");
    expect((await c.call("/v1/me", { method: "PATCH", body: "nope", bearer: a.bearer })).status).toBe(400);

    const before = await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(a.user.id).first();
    // The profile fields (handle, visibility, searchable) are real fields now, see friends.test.ts; the identity ones are still ignored.
    const res = await c.send("PATCH", "/v1/me", { id: "someone-else", email: "evil@example.com", googleSub: "x", appleSub: "y", displayNameCustom: false }, a.bearer);
    expect(res.status).toBe(200);
    expect(await env.DB.prepare("SELECT * FROM users WHERE id = ?").bind(a.user.id).first()).toEqual(before); // nothing was written
    expect(MeResponse.parse(res.json()).user).toMatchObject({ displayName: "Stable", email: "stable@example.com", handle: null, visibility: "private" });
  });

  it("strips format characters from a name, keeps ZWNJ and ZWJ, and needs a letter or digit (F13)", async () => {
    const c = client();
    const a = await c.signIn({ name: "Before" });
    const name = async (displayName: string) => c.send("PATCH", "/v1/me", { displayName }, a.bearer);
    const stored = async () => (await env.DB.prepare("SELECT display_name FROM users WHERE id = ?").bind(a.user.id).first<{ display_name: string }>())!.display_name;

    // Cf is removed: zero-width space, LRM, RLM, word joiner, soft hyphen, BOM, the Arabic letter mark, bidi isolates and overrides.
    for (const junk of ["\u200B", "\u200E", "\u200F", "\u2060", "\u00AD", "\uFEFF", "\u061C", "\u2066", "\u2069", "\u202A", "\u202E", "\u180E"]) {
      const res = await name(`Da${junk}na`);
      expect(res.status, `U+${junk.charCodeAt(0).toString(16)}`).toBe(200);
      expect(await stored(), `U+${junk.charCodeAt(0).toString(16)}`).toBe("Dana");
    }
    // ... except ZWNJ and ZWJ, which spell real words (Persian "می\u200Cخواهم", emoji and Indic joins).
    expect((await name("می\u200Cخواهم")).status).toBe(200);
    expect(await stored()).toBe("می\u200Cخواهم");
    expect((await name("a\u200Db")).status).toBe(200);
    expect(await stored()).toBe("a\u200Db");
    // Hebrew with niqqud and ordinary punctuation is fine.
    expect((await name("דָּנָה-לוי")).status).toBe(200);
    expect(await stored()).toBe("דָּנָה-לוי");

    // Nothing readable left: refused, and nothing is written.
    const before = await stored();
    for (const bad of ["\u200B\u200B", "\u200E\u200F", "😀", "😀😀 !!", "---", "\u200C", "\u200D\u200C", "…", "\u0300\u0301"]) {
      const res = await name(bad);
      expect(res.status, JSON.stringify(bad)).toBe(400);
      expect(res.json<any>().error.code, JSON.stringify(bad)).toBe("invalid_name");
    }
    expect(await stored()).toBe(before);
    // One letter or digit anywhere is enough, in any script.
    for (const ok of ["7", "😀 a", "😀 א", "😀 ٣", "!! ب"]) expect((await name(ok)).status, ok).toBe(200);
  });

  it("acts on the token's user and on nobody else", async () => {
    const c = client();
    const a = await c.signIn({ name: "A" });
    const b = await c.signIn({ name: "B" });
    await c.send("PATCH", "/v1/me", { displayName: "A changed", userId: b.user.id }, a.bearer);
    expect((await c.call("/v1/me", { bearer: b.bearer })).json<any>().user.displayName).toBe("B");
  });

  it("deletes every row of the account and ends every session", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    const bystander = await c.signIn();
    await c.syncOk(phone.bearer, { push: [sessionEvent({ localDay: "2026-10-13" }), sessionEvent({ localDay: "2026-10-14" })] });
    await c.syncOk(bystander.bearer, { push: [sessionEvent()] });
    await env.DB.prepare("INSERT INTO account_prefs (user_id, json, updated_at) VALUES (?, '{}', 'x')").bind(phone.user.id).run();
    for (const table of ["users", "events", "auth_sessions", "user_stats", "account_prefs"] as const) {
      expect(await countRows(table, phone.user.id), table).toBeGreaterThan(0);
    }

    const res = await c.send("DELETE", "/v1/me", undefined, phone.bearer);
    expect(res.status).toBe(204);
    expect(res.text).toBe("");
    for (const table of ["users", "events", "auth_sessions", "user_stats", "account_prefs"] as const) {
      expect(await countRows(table, phone.user.id), table).toBe(0);
    }
    // Every token of the account is dead at once, and the refresh tokens with them.
    expect((await c.call("/v1/me", { bearer: phone.bearer })).status).toBe(401);
    expect((await c.call("/v1/me", { bearer: web.bearer })).status).toBe(401);
    const refreshed = await c.send("POST", "/v1/auth/refresh", { refreshToken: web.refreshToken });
    expect(refreshed.status).toBe(401);
    expect(refreshed.json<any>().error.code).toBe("account_deleted");
    expect((await c.send("DELETE", "/v1/me", undefined, phone.bearer)).status).toBe(401);
    // Another account is untouched.
    expect(await countRows("events", bystander.user.id)).toBe(1);
    expect((await c.call("/v1/me", { bearer: bystander.bearer })).status).toBe(200);
    // The same Google account can sign up again, as a new user.
    const back = await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ sub: decodeJwt(phone.idToken).sub }) });
    expect(AuthResponse.parse(back.json()).user.id).not.toBe(phone.user.id);
  });

  it("answers account_deleted to every refresh token the account still had, and invalid_refresh once it would have expired", async () => {
    const c = client();
    const phone = await c.signIn();
    const web = await c.signInAgain(phone);
    // The web session rotated once: its old token (in the grace window) and its new one are both remembered.
    const rotated = (await c.send("POST", "/v1/auth/refresh", { refreshToken: web.refreshToken })).json<AuthResponse>();
    const ended = await c.signInAgain(phone);
    expect((await c.send("POST", "/v1/auth/logout", undefined, ended.bearer)).status).toBe(204);

    expect((await c.send("DELETE", "/v1/me", undefined, phone.bearer)).status).toBe(204);

    const codeOf = async (refreshToken: string) => (await c.send("POST", "/v1/auth/refresh", { refreshToken })).json<any>().error.code;
    expect(await codeOf(rotated.refreshToken)).toBe("account_deleted");
    expect(await codeOf(web.refreshToken)).toBe("account_deleted"); // the previous token, retried after a lost response
    expect(await codeOf(phone.refreshToken)).toBe("account_deleted");
    expect(await codeOf(rotated.refreshToken)).toBe("account_deleted"); // answered again: a retry is not "sign in again"
    // A session that was already signed out is not told anything new, and an unknown token stays invalid.
    expect(await codeOf(ended.refreshToken)).toBe("invalid_refresh");
    expect(await codeOf("never-issued-refresh-token-0123456789abcdef")).toBe("invalid_refresh");

    // Only hashes and expiry times are kept: nothing that names the account.
    const rows = await env.DB.prepare("SELECT * FROM deleted_refresh_tokens WHERE refresh_hash IN (?, ?, ?)")
      .bind(await sha256Hex(rotated.refreshToken), await sha256Hex(web.refreshToken), await sha256Hex(phone.refreshToken))
      .all<Record<string, string>>();
    expect(rows.results).toHaveLength(3);
    for (const row of rows.results) {
      expect(Object.keys(row).sort()).toEqual(["expires_at", "refresh_hash"]);
      expect(JSON.stringify(row)).not.toContain(phone.user.id);
    }

    // After the token would have expired anyway, it is just an invalid token again.
    clock.ms = T0 + 181 * DAY_MS;
    expect(await codeOf(rotated.refreshToken)).toBe("invalid_refresh");
  });

  it("tells a device that synced to a deleted account that it was deleted, and nobody who knows only the account id", async () => {
    const c = client();
    const old = await c.signIn();
    await c.sync(old.bearer, { deviceId: "phone-device-1", push: [sessionEvent()] });
    await c.sync(old.bearer, { deviceId: "web-device-2", push: [sessionEvent({ localDay: "2026-10-13" })] });
    const friend = await c.signIn();
    const ask = (bearer: string, userId: string, deviceId: string) => c.send("POST", "/v1/me/previous-account", { userId, deviceId }, bearer);

    // Before the deletion: not deleted, whatever is asked.
    expect((await ask(friend.bearer, old.user.id, "phone-device-1")).json()).toEqual({ deleted: false });

    expect((await c.send("DELETE", "/v1/me", undefined, old.bearer)).status).toBe(204);
    const fresh = await c.signIn(); // the same learner, signed in again as a new account
    for (const deviceId of ["phone-device-1", "web-device-2"]) {
      const res = await ask(fresh.bearer, old.user.id, deviceId);
      expect(res.status).toBe(200);
      expect(res.json()).toEqual({ deleted: true });
    }
    // A device id the account never synced from, or the account id with a guess, says nothing.
    expect((await ask(friend.bearer, old.user.id, "some-other-device")).json()).toEqual({ deleted: false });
    expect((await ask(friend.bearer, friend.user.id, "phone-device-1")).json()).toEqual({ deleted: false });
    // Only hashes and a time are kept.
    const row = await env.DB.prepare("SELECT * FROM deleted_devices WHERE pair_hash = ?").bind(await sha256Hex(`${old.user.id}:phone-device-1`)).first<Record<string, string>>();
    expect(Object.keys(row!).sort()).toEqual(["deleted_at", "pair_hash"]);
    expect(JSON.stringify(row)).not.toContain(old.user.id);
    // It needs a signed-in caller and a valid body.
    expect((await c.send("POST", "/v1/me/previous-account", { userId: old.user.id, deviceId: "phone-device-1" })).status).toBe(401);
    expect((await c.send("POST", "/v1/me/previous-account", { userId: old.user.id }, fresh.bearer)).status).toBe(400);
  });
});

describe("GET /account/delete", () => {
  it("serves the public deletion instructions as Hebrew RTL HTML, no sign-in needed", async () => {
    const c = client();
    const res = await c.call("/account/delete");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(res.text).toContain('<html lang="he" dir="rtl">');
    for (const needle of ["מחיקת חשבון", "פרופיל", "חשבון", "המחיקה מיידית וקבועה", 'href="/"']) expect(res.text).toContain(needle);
    expect(res.text).toContain('lang="en"'); // a short English version for store reviewers
    expect(res.headers.get("content-security-policy")).toContain("default-src 'none'");
    expect(res.headers.get("set-cookie")).toBeNull();
    expect((await c.call("/account/delete", { method: "HEAD" })).status).toBe(200);
  });

  it("is the same static page for everyone (no request data in it)", async () => {
    const c = client();
    const a = await c.call("/account/delete?name=Mallory&x=%3Cscript%3E", { headers: { cookie: "session=abc", "user-agent": "<b>agent</b>" } });
    const b = await c.call("/account/delete");
    expect(a.text).toBe(b.text);
    expect(a.text).not.toContain("Mallory");
  });
});

describe("rate limits", () => {
  it("allows 10 sign-in attempts a minute per IP, then answers 429, then recovers", async () => {
    const c = client();
    const ip = "198.51.100.7";
    for (let i = 0; i < 10; i++) {
      expect((await c.send("POST", "/v1/auth/google", { idToken: "not-a-jwt" }, undefined, ip)).status).toBe(401);
    }
    const limited = await c.send("POST", "/v1/auth/google", { idToken: "not-a-jwt" }, undefined, ip);
    expect(limited.status).toBe(429);
    expect(apiError(limited).error.code).toBe("rate_limited");
    expect(Number(limited.headers.get("retry-after"))).toBeGreaterThanOrEqual(1);
    // Another address is not affected, and neither is a different route of the same address.
    expect((await c.send("POST", "/v1/auth/google", { idToken: "not-a-jwt" }, undefined, "198.51.100.8")).status).toBe(401);
    expect((await c.send("POST", "/v1/auth/refresh", { refreshToken: "nope" }, undefined, ip)).status).toBe(401);
    clock.ms = T0 + 61_000;
    expect((await c.send("POST", "/v1/auth/google", { idToken: "not-a-jwt" }, undefined, ip)).status).toBe(401);
  });

  it("limits refresh to 30 a minute per IP", async () => {
    const c = client();
    const ip = "198.51.100.9";
    for (let i = 0; i < 30; i++) expect((await c.send("POST", "/v1/auth/refresh", { refreshToken: "nope" }, undefined, ip)).status).toBe(401);
    expect((await c.send("POST", "/v1/auth/refresh", { refreshToken: "nope" }, undefined, ip)).status).toBe(429);
  });

  it("allows 60 requests a minute per signed-in user, whatever the IP", async () => {
    const c = client();
    const a = await c.signIn();
    const b = await c.signIn();
    for (let i = 0; i < 60; i++) expect((await c.call("/v1/me", { bearer: a.bearer })).status).toBe(200);
    const limited = await c.call("/v1/me", { bearer: a.bearer }); // a new IP each call: the key is the user
    expect(limited.status).toBe(429);
    expect(apiError(limited).error.code).toBe("rate_limited");
    expect(limited.headers.get("retry-after")).toBeTruthy();
    expect((await c.call("/v1/me", { bearer: b.bearer })).status).toBe(200);
    clock.ms = T0 + 61_000; // the window slid on (the access token is good for an hour)
    expect((await c.call("/v1/me", { bearer: a.bearer })).status).toBe(200);
  });

  it("does not rate-limit the health check", async () => {
    const c = client();
    for (let i = 0; i < 80; i++) expect((await c.call("/v1/health", { ip: "198.51.100.10" })).status).toBe(200);
  });
});
