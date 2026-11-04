import { ApiError } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "../src/lib/crypto";
import { CLIENT_ID, client, clock, googleToken, OTHER_CLIENT_ID, T0, testEnv } from "./helpers";

// Audit B11: a Google ID token signs in once, and `azp` (when present) must be one of our client ids.

beforeEach(async () => {
  clock.ms = T0;
  await env.DB.prepare("DELETE FROM used_google_tokens").run(); // the database is shared by the tests of a file
});

const code = (c: { json: <T>() => T }) => ApiError.parse(c.json()).error.code;
const rows = async () =>
  (await env.DB.prepare("SELECT token_hash, expires_at FROM used_google_tokens ORDER BY expires_at").all<{ token_hash: string; expires_at: string }>()).results;
const nowSec = () => Math.floor(T0 / 1000);

describe("a Google ID token signs in once", () => {
  it("accepts the first use and refuses the second use of the same token, from the app and from the web callback", async () => {
    const c = client();
    const idToken = await googleToken();
    const first = await c.send("POST", "/v1/auth/google", { idToken });
    expect(first.status).toBe(200);
    const second = await c.send("POST", "/v1/auth/google", { idToken });
    expect(second.status).toBe(401);
    expect(code(second)).toBe("invalid_token");
    expect(second.text).not.toContain("accessToken");

    // The web callback shares the check: a token already used by the app is refused there too (a form post with the CSRF cookie).
    const web = await googleToken();
    const form = new URLSearchParams({ credential: web, g_csrf_token: "csrf" });
    const post = () =>
      c.call("/v1/auth/google/web-callback", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded", cookie: "g_csrf_token=csrf" }, body: form.toString() });
    const ok = await post();
    expect(ok.status).toBe(200);
    expect(ok.text).toContain('id="auth-handoff"');
    const replay = await post();
    expect(replay.text).not.toContain('id="auth-handoff"');
    expect(replay.text).not.toContain("accessToken");
  });

  it("lets the same account sign in again with a new token", async () => {
    const c = client();
    const a = await c.signIn();
    const again = await c.signInAgain(a);
    expect(again.user.id).toBe(a.user.id);
  });

  it("stores only the SHA-256 of the token, until the token's own exp", async () => {
    const c = client();
    const idToken = await googleToken({ exp: nowSec() + 1800 });
    expect((await c.send("POST", "/v1/auth/google", { idToken })).status).toBe(200);
    const stored = await rows();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toEqual({ token_hash: await sha256Hex(idToken), expires_at: new Date((nowSec() + 1800) * 1000).toISOString() });
    expect(JSON.stringify(stored)).not.toContain(idToken.slice(10, 40));
  });

  it("does not remember a token that failed verification, nor one whose email is unverified, so a bad try burns nothing", async () => {
    const c = client();
    const before = (await rows()).length;
    for (const idToken of [await googleToken({}, { signWith: "attacker" }), await googleToken({ email_verified: false }), await googleToken({ aud: "other.apps.googleusercontent.com" })]) {
      expect((await c.send("POST", "/v1/auth/google", { idToken })).status).toBe(401);
    }
    expect(await rows()).toHaveLength(before);
  });

  it("lets exactly one of two simultaneous uses of one token win", async () => {
    const c = client();
    const idToken = await googleToken();
    const results = await Promise.all([c.send("POST", "/v1/auth/google", { idToken }), c.send("POST", "/v1/auth/google", { idToken })]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 401]);
  });

  it("deletes expired rows on the next sign-in, and keeps the live ones", async () => {
    const c = client();
    const old = [await googleToken({ exp: nowSec() + 600 }), await googleToken({ exp: nowSec() + 1200 })];
    for (const t of old) expect((await c.send("POST", "/v1/auth/google", { idToken: t })).status).toBe(200);
    const live = await googleToken({ exp: nowSec() + 7200 }); // long after the others expire
    expect((await c.send("POST", "/v1/auth/google", { idToken: live })).status).toBe(200);
    expect(await rows()).toHaveLength(3);

    clock.ms = T0 + 30 * 60 * 1000; // half an hour on: the first two are past their exp, the third is not
    const next = await googleToken({}, { nowMs: clock.ms });
    expect((await c.send("POST", "/v1/auth/google", { idToken: next })).status).toBe(200);
    const left = (await rows()).map((r) => r.token_hash);
    expect(left).toHaveLength(2);
    expect(left).toContain(await sha256Hex(live));
    expect(left).toContain(await sha256Hex(next));
    // An expired token is refused by verification before the table is even asked.
    expect(code(await c.send("POST", "/v1/auth/google", { idToken: old[0] }))).toBe("invalid_token");
  });

  it("remembers a token no longer than two hours, whatever its exp claims", async () => {
    const c = client();
    expect((await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ exp: nowSec() + 10 * 3600 }) })).status).toBe(200);
    expect((await rows())[0]!.expires_at).toBe(new Date(T0 + 2 * 3600 * 1000).toISOString());
  });
});

describe("azp", () => {
  it("accepts a token with no azp claim", async () => {
    const c = client();
    expect((await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ azp: undefined }) })).status).toBe(200);
  });

  it("accepts an azp that is a configured client id, the aud's or another one of ours", async () => {
    const c = client();
    for (const azp of [CLIENT_ID, OTHER_CLIENT_ID]) {
      expect((await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ azp }) })).status, azp).toBe(200);
    }
  });

  it("refuses a foreign azp (and one that is not a string) as invalid_token, and burns nothing", async () => {
    const c = client();
    const before = (await rows()).length;
    for (const azp of ["attacker.apps.googleusercontent.com", "", 42, [CLIENT_ID]]) {
      const res = await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ azp }) });
      expect(res.status, JSON.stringify(azp)).toBe(401);
      expect(code(res)).toBe("invalid_token");
    }
    expect(await rows()).toHaveLength(before);
  });
});

describe("a client id of our own Google project that is not configured (auth_client_unknown)", () => {
  const WEB = "787077342280-webclient.apps.googleusercontent.com";
  const ANDROID = "787077342280-androidone.apps.googleusercontent.com";
  const MISSING = "787077342280-androidtwo.apps.googleusercontent.com";
  const ours = () => client(undefined, testEnv({ GOOGLE_CLIENT_IDS: `${WEB},${ANDROID}` }));
  const alerts = async () =>
    (await env.DB.prepare("SELECT key, count FROM sign_in_alerts ORDER BY key").all<{ key: string; count: number }>()).results;

  beforeEach(async () => {
    await env.DB.prepare("DELETE FROM sign_in_alerts").run();
  });

  it("answers 503 for an unlisted azp of our project, records it once per id with a count, and burns nothing", async () => {
    const c = ours();
    for (let i = 0; i < 2; i++) {
      const res = await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ aud: WEB, azp: MISSING }) });
      expect(res.status).toBe(503);
      expect(code(res)).toBe("auth_client_unknown");
    }
    expect(await alerts()).toEqual([{ key: `auth_client_unknown azp ${MISSING}`, count: 2 }]);
    expect(await rows()).toHaveLength(0);
  });

  it("answers 503 for an unlisted aud of our project, but not when the token is expired", async () => {
    const c = ours();
    const res = await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ aud: MISSING, azp: undefined }) });
    expect(res.status).toBe(503);
    expect(code(res)).toBe("auth_client_unknown");
    const old = await googleToken({ aud: MISSING, azp: undefined }, { nowMs: T0 - 2 * 3600_000 });
    expect((await c.send("POST", "/v1/auth/google", { idToken: old })).status).toBe(401);
    expect(await alerts()).toEqual([{ key: `auth_client_unknown aud ${MISSING}`, count: 1 }]);
  });

  it("keeps a client of another project, or a token not signed by Google, an invalid_token with no alert", async () => {
    const c = ours();
    const foreign = "999-other.apps.googleusercontent.com";
    for (const idToken of [
      await googleToken({ aud: WEB, azp: foreign }),
      await googleToken({ aud: foreign, azp: undefined }),
      await googleToken({ aud: WEB, azp: MISSING }, { signWith: "attacker" }),
    ]) {
      const res = await c.send("POST", "/v1/auth/google", { idToken });
      expect(res.status).toBe(401);
      expect(code(res)).toBe("invalid_token");
    }
    expect(await alerts()).toEqual([]);
  });
});
