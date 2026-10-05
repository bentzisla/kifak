import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

// `pnpm test` first runs `scripts/assemble-public.mjs --fixture`: the placeholder page plus the tiny packs in
// scripts/fixtures/packs, with the generated `_headers` file. These tests check what a client gets from them.
const get = (path: string, init?: RequestInit) => SELF.fetch(`https://api.test${path}`, init);

const IMMUTABLE = "public, max-age=31536000, immutable";

describe("content packs under /content", () => {
  it("serves the manifest for 5 minutes", async () => {
    const res = await get("/content/manifest.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    const manifest = (await res.json()) as { units: Record<string, { file: string; audio: { file: string } }> };
    expect(manifest.units.u01?.file).toBe("units/u01.0123456789abcdef.json");
  });

  it("serves a hashed unit pack as immutable", async () => {
    const res = await get("/content/units/u01.0123456789abcdef.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(res.headers.get("cache-control")).toBe(IMMUTABLE);
  });

  it("serves a hashed audio bundle as immutable", async () => {
    const res = await get("/content/audio/u01.fedcba9876543210.bin");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(IMMUTABLE);
    expect(new TextDecoder().decode(await res.arrayBuffer())).toBe("FIXTURE\n");
  });

  it("serves the hashed lexicon pack as immutable", async () => {
    const res = await get("/content/lexicon.00112233445566ff.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe(IMMUTABLE);
  });
});

describe("web app shell", () => {
  it("is never served stale from a cache without revalidation", async () => {
    const res = await get("/");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-cache");
  });

  it("does not publish the generated _headers file", async () => {
    const res = await get("/_headers");
    expect(await res.text()).not.toContain("Cache-Control");
  });

  it("keeps /v1 on the Worker, never on the SPA fallback", async () => {
    const res = await get("/v1/health");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
  });
});
