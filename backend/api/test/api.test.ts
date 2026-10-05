import { ApiError, SYNC_SCHEMA_VERSION } from "@app/sync-protocol";
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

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
    expect(res.headers.get("x-request-id")).toBeTruthy();
  });

  it("echoes a sane incoming request id", async () => {
    const res = await get("/v1/health", { headers: { "x-request-id": "abc-123" } });
    expect(res.headers.get("x-request-id")).toBe("abc-123");
  });
});

describe("unknown /v1 routes", () => {
  it("answers a JSON 404 in the ApiError shape", async () => {
    const res = await get("/v1/x");
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/json");
    const body = ApiError.parse(await res.json());
    expect(body.error.code).toBe("not_found");
  });

  it("does the same for other methods and nested paths", async () => {
    const res = await get("/v1/auth/nope/deeper", { method: "POST", body: "{}" });
    expect(res.status).toBe(404);
    expect(ApiError.safeParse(await res.json()).success).toBe(true);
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
