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

// F3: security headers on everything the asset layer serves. The CSP is deliberately only frame-ancestors, base-uri and
// object-src: script-src and connect-src for the Expo export and Google Identity Services are a later, careful step.
describe("security headers on static assets", () => {
  const EXPECTED = {
    "x-frame-options": "DENY",
    "x-content-type-options": "nosniff",
    "referrer-policy": "strict-origin-when-cross-origin",
    "content-security-policy": "frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
  };

  it.each([
    ["the web app shell", "/"],
    ["an exported page", "/index.html"],
    ["a deep link answered by the SPA fallback", "/lesson/u01.l1"],
    ["a path that exists nowhere (the SPA fallback too)", "/no/such/file.png"],
    ["the content manifest", "/content/manifest.json"],
    ["a hashed unit pack", "/content/units/u01.0123456789abcdef.json"],
    ["a hashed audio bundle", "/content/audio/u01.fedcba9876543210.bin"],
    ["the hashed lexicon pack", "/content/lexicon.00112233445566ff.json"],
  ])("sends all four on %s", async (_name, path) => {
    const res = await get(path);
    for (const [name, value] of Object.entries(EXPECTED)) expect(res.headers.get(name), `${path} ${name}`).toBe(value);
  });

  it("does not turn the CSP into a script or connect policy: nothing but frame-ancestors, base-uri and object-src", async () => {
    const csp = (await get("/")).headers.get("content-security-policy") ?? "";
    expect(csp.split(";").map((d) => d.trim().split(" ")[0]).sort()).toEqual(["base-uri", "frame-ancestors", "object-src"]);
    for (const directive of ["default-src", "script-src", "connect-src", "style-src", "img-src", "frame-src"]) expect(csp).not.toContain(directive);
  });

  it("adds them next to the cache rules without joining or replacing anything", async () => {
    // One value each, never `a, b`: the rules share no header name.
    const manifest = await get("/content/manifest.json");
    expect(manifest.headers.get("cache-control")).toBe("public, max-age=300");
    expect((await get("/content/units/u01.0123456789abcdef.json")).headers.get("cache-control")).toBe(IMMUTABLE);
    expect((await get("/")).headers.get("cache-control")).toBe("no-cache");
  });

  // `_headers` is applied by the asset layer to the responses it serves. The Worker's own responses (`run_worker_first`:
  // /v1, /i, /account) do not pass through it: they keep exactly what their code sets, with nothing added or joined.
  it("leaves the Worker's own responses alone: /i and /account keep their stricter CSPs, /v1 gets none", async () => {
    const invite = await get("/i/ABCDEFGHJK");
    expect(invite.status).toBe(200);
    expect(invite.headers.get("content-security-policy")).toBe(
      "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
    );
    expect(invite.headers.get("referrer-policy")).toBe("no-referrer");
    expect(invite.headers.get("x-frame-options")).toBeNull();

    const account = await get("/account/delete");
    expect(account.status).toBe(200);
    expect(account.headers.get("content-security-policy")).toBe("default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'");
    expect(account.headers.get("referrer-policy")).toBe("no-referrer");
    expect(account.headers.get("x-frame-options")).toBeNull();

    const api = await get("/v1/health");
    expect(api.headers.get("content-security-policy")).toBeNull();
    expect(api.headers.get("x-frame-options")).toBeNull();
    expect(api.headers.get("referrer-policy")).toBeNull();
    expect(api.headers.get("x-content-type-options")).toBe("nosniff"); // the router's own, a single value
  });
});
