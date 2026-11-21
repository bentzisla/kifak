import { ApiError } from "@app/sync-protocol";
import { env } from "cloudflare:workers";
import { beforeEach, describe, expect, it } from "vitest";
import { azpAllowed, projectNumberOf } from "../src/auth/google";
import { sha256Hex } from "../src/lib/crypto";
import { CLIENT_ID, client, clock, googleToken, OTHER_CLIENT_ID, T0 } from "./helpers";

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

  // A genuine token for our audience from an app client we do not list is our configuration problem (a client id missing
  // from GOOGLE_CLIENT_IDS, 2026-11-04): its own code, so the app says so and reports it. A malformed azp is only invalid.
  it("refuses an unlisted azp as unknown_client and one that is not a string as invalid_token, and burns nothing", async () => {
    const c = client();
    const before = (await rows()).length;
    for (const [azp, expected] of [
      ["attacker.apps.googleusercontent.com", "unknown_client"],
      ["", "unknown_client"],
      [42, "invalid_token"],
      [[CLIENT_ID], "invalid_token"],
    ] as const) {
      const res = await c.send("POST", "/v1/auth/google", { idToken: await googleToken({ azp }) });
      expect(res.status, JSON.stringify(azp)).toBe(401);
      expect(code(res), JSON.stringify(azp)).toBe(expected);
    }
    expect(await rows()).toHaveLength(before);
  });
});

// 2026-11-14: Google Play signs the store build with its own key, which needs its own Android client. Any client of the
// configured ids' Cloud project is accepted, so adding that client in the Console is enough (no Worker deploy).
describe("azpAllowed", () => {
  const WEB = "787077342280-pq9es8d66dh57e4bpr6vp076jv3h9qqk.apps.googleusercontent.com";
  const PLAY = "787077342280-newplaykey0123456789abcdefghij.apps.googleusercontent.com";

  it("reads the project number of a client id", () => {
    expect(projectNumberOf(WEB)).toBe("787077342280");
    expect(projectNumberOf("test-web.apps.googleusercontent.com")).toBeNull();
    expect(projectNumberOf("787077342280-x.apps.googleusercontent.com.evil.com")).toBeNull();
  });

  it("accepts a listed id and any other client of a listed id's project", () => {
    expect(azpAllowed(WEB, [WEB])).toBe(true);
    expect(azpAllowed(PLAY, [WEB])).toBe(true);
  });

  it("refuses a client of another project, a malformed id, and anything when nothing listed has a project number", () => {
    expect(azpAllowed("111111111111-abc.apps.googleusercontent.com", [WEB])).toBe(false);
    expect(azpAllowed("787077342280-abc.apps.googleusercontent.com.evil", [WEB])).toBe(false);
    expect(azpAllowed("787077342280", [WEB])).toBe(false);
    expect(azpAllowed("", [WEB])).toBe(false);
    expect(azpAllowed(PLAY, ["test-web.apps.googleusercontent.com"])).toBe(false);
  });
});
