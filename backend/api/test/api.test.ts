import { ApiError, SYNC_SCHEMA_VERSION } from "@app/sync-protocol";
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { client } from "./helpers";

// SELF runs the deployed wiring: `createApp()` with the real wrangler.jsonc bindings (no Google client ids configured).
const get = (path: string, init?: RequestInit) => SELF.fetch(`https://api.test${path}`, init);

describe("GET /v1/health", () => {
  it("reports ok and the sync schema version", async () => {
    const res = await get("/v1/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ ok: true, schemaVersion: SYNC_SCHEMA_VERSION });
  });

  it("is never cached and carries a request id", async () => {
    const res = await get("/v1/health");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(res.headers.get("x-content-type-options")).toBe("nosniff");
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });

  it("echoes a sane incoming request id", async () => {
    const res = await get("/v1/health", { headers: { "x-request-id": "abc-123" } });
    expect(res.headers.get("x-request-id")).toBe("abc-123");
  });
});

describe("unknown /v1 routes", () => {
  it("need a token like every other route, so they cannot be used to map the API", async () => {
    const res = await get("/v1/x");
    expect(res.status).toBe(401);
    expect(ApiError.parse(await res.json()).error.code).toBe("unauthorized");
    const post = await get("/v1/auth/nope/deeper", { method: "POST", body: "{}" });
    expect(post.status).toBe(401);
  });

  it("answer a JSON 404 in the ApiError shape once signed in", async () => {
    const c = client();
    const a = await c.signIn();
    const res = await c.call("/v1/x", { bearer: a.bearer });
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(ApiError.parse(res.json()).error.code).toBe("not_found");
    const nested = await c.call("/v1/auth/nope/deeper", { method: "POST", body: "{}", bearer: a.bearer });
    expect(nested.status).toBe(404);
    expect(ApiError.safeParse(nested.json()).success).toBe(true);
  });
});

describe("the deployed wiring", () => {
  it("refuses a malformed Google ID token on sign-in with the repo's config", async () => {
    const res = await get("/v1/auth/google", { method: "POST", body: JSON.stringify({ idToken: "a.b.c" }) });
    expect([401, 503]).toContain(res.status); // 503 only while the repo's config has no Google client id or secret
    expect(ApiError.safeParse(await res.json()).success).toBe(true);
  });

  it("refuses the private routes with a bad token", async () => {
    for (const path of ["/v1/me", "/v1/sync"]) {
      const res = await get(path, { method: path === "/v1/sync" ? "POST" : "GET", headers: { authorization: "Bearer a.b.c" } });
      expect(res.status, path).toBe(401);
    }
  });

  it("serves the account deletion page from the Worker", async () => {
    const res = await get("/account/delete");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");
    expect(await res.text()).toContain("מחיקת חשבון");
  });

  it("serves the privacy policy and the terms of use from the Worker, in Hebrew and English, with no [CHECK] left", async () => {
    for (const [path, he, en] of [["/privacy", "מדיניות פרטיות", "Privacy policy"], ["/terms", "תנאי שימוש", "Terms of use"]] as const) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      expect(res.headers.get("content-type"), path).toContain("text/html");
      const html = await res.text();
      expect(html, path).toContain(he);
      expect(html, path).toContain(en);
      expect(html, path).toContain("kifak.app@gmail.com");
      expect(html, path).not.toMatch(/\[CHECK|\[\[DATE/);
    }
  });

  it("the privacy policy says what the anonymous usage data is, how long it is kept and how to turn it off (ADR 0029 §4)", async () => {
    const html = await (await get("/privacy")).text();
    for (const text of ["נתוני שימוש אנונימיים", "שיפור הקורס: שליחת נתוני שימוש אנונימיים", "180 יום", "Anonymous usage data", "180 days", "not linked to your account"]) {
      expect(html, text).toContain(text);
    }
    // The old promise is gone: it would be false now.
    expect(html).not.toContain("אין מעקב.");
    expect(html).not.toContain("or track you");
  });

  // The app's own screens live under /account too (/account and /account/remove). The Worker runs first for /account/*,
  // so a reload of one of them must be handed to the web app, and only /account/delete is the Worker's own page: the app's
  // deletion screen is /account/remove for that reason (security review F17).
  it("hands the app's own /account screens to the web app and keeps /account/delete as its own page", async () => {
    for (const path of ["/account/remove", "/account"]) {
      const res = await get(path);
      expect(res.status, path).toBe(200);
      const html = await res.text();
      expect(html, path).toContain("<html");
      expect(html, path).not.toContain("מחיקת חשבון"); // not the deletion page
      expect(res.headers.get("content-security-policy"), path).not.toBe("default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
    }
    expect(await (await get("/account/delete")).text()).toContain("מחיקת חשבון");
  });
});

describe("everything else", () => {
  it("is served by the static assets (placeholder page)", async () => {
    const res = await get("/");
    expect(res.status).toBe(200);
    const html = await res.text();
    expect(html).toContain('lang="he"');
    expect(html).toContain('dir="rtl"');
  });

  it("falls back to the SPA shell for an unknown web route", async () => {
    const res = await get("/some/client/route");
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("<html");
  });
});
