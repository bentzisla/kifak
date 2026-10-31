import { androidApkPath, type AndroidRelease } from "@app/sync-protocol";
import { SELF } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ANDROID_LATEST_KEY } from "../src/routes/appRelease";

const get = (path: string, init?: RequestInit) => SELF.fetch(`https://api.test${path}`, { redirect: "manual", ...init });

const apkBytes = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 1, 2, 3, 4]);
const release: AndroidRelease = {
  version: "1.9.90",
  versionCode: 10990,
  apk: androidApkPath("1.9.90"),
  sizeBytes: apkBytes.length,
  sha256: "b".repeat(64),
  publishedAt: "2026-10-31T12:00:00.000Z",
};

async function publish(descriptor: unknown = release) {
  await env.APP_RELEASES.put("android/kifak-1.9.90.apk", apkBytes);
  await env.APP_RELEASES.put(ANDROID_LATEST_KEY, typeof descriptor === "string" ? descriptor : JSON.stringify(descriptor));
}

afterEach(async () => {
  await env.APP_RELEASES.delete([ANDROID_LATEST_KEY, "android/kifak-1.9.90.apk"]);
  vi.restoreAllMocks();
});

describe("GET /v1/app/android/latest", () => {
  it("is 404 no_release before anything is published, without a sign-in", async () => {
    const res = await get("/v1/app/android/latest");
    expect(res.status).toBe(404);
    expect(((await res.json()) as { error: { code: string } }).error.code).toBe("no_release");
  });

  it("returns the published descriptor, cached for 5 minutes", async () => {
    await publish();
    const res = await get("/v1/app/android/latest");
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("public, max-age=300");
    expect(await res.json()).toEqual(release);
  });

  it("offers nothing when the descriptor is broken or inconsistent", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    await publish("{not json");
    expect((await get("/v1/app/android/latest")).status).toBe(404);
    await publish({ ...release, versionCode: 1 });
    expect((await get("/v1/app/android/latest")).status).toBe(404);
  });
});

describe("GET /v1/app/android/<apk>", () => {
  it("streams the APK as an immutable download", async () => {
    await publish();
    const res = await get(release.apk);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/vnd.android.package-archive");
    expect(res.headers.get("content-disposition")).toBe('attachment; filename="kifak-1.9.90.apk"');
    expect(res.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await res.arrayBuffer())).toEqual(apkBytes);
  });

  it("answers HEAD with the size and no body", async () => {
    await publish();
    const res = await get(release.apk, { method: "HEAD" });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-length")).toBe(String(apkBytes.length));
  });

  it("serves nothing but kifak-<version>.apk", async () => {
    await publish();
    expect((await get("/v1/app/android/latest.json")).status).toBe(404);
    expect((await get("/v1/app/android/kifak-1.9.91.apk")).status).toBe(404);
    expect((await get("/v1/app/android/..%2Flatest.json")).status).toBe(404);
  });
});

describe("GET /download", () => {
  it("redirects to the newest APK, or says there is none", async () => {
    expect((await get("/download")).status).toBe(404);
    await publish();
    const res = await get("/download");
    expect(res.status).toBe(302);
    expect(res.headers.get("location")).toBe(release.apk);
  });
});
