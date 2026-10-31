import { AndroidRelease, APK_FILE_PATTERN } from "@app/sync-protocol";
import { Hono } from "hono";
import type { AppEnv } from "../env";
import { apiError } from "../http";

/** The descriptor's key in the `APP_RELEASES` bucket; the APKs sit next to it as `android/kifak-<version>.apk`. */
export const ANDROID_LATEST_KEY = "android/latest.json";
const APK_TYPE = "application/vnd.android.package-archive";

/**
 * The Android app's own update channel (Kifak is not in a store). Public, no sign-in, no D1: mounted in app.ts before the
 * /v1 router and its auth gate. `tools/phone-build/phone-build.ps1` uploads the APK and `latest.json` to R2 after a build
 * of origin/main; the app reads `latest` and opens the APK's URL in the browser, which downloads it for Android's installer.
 *
 * - GET /v1/app/android/latest              the AndroidRelease descriptor, or 404 `no_release`
 * - GET /v1/app/android/kifak-<version>.apk the APK, streamed from R2 (immutable: a version is never rebuilt)
 */
export function appReleaseRoutes() {
  const r = new Hono<AppEnv>();

  r.get("/android/latest", async (c) => {
    c.header("Cache-Control", "public, max-age=300");
    const release = await readLatest(c.env.APP_RELEASES);
    if (!release) return apiError(c, 404, "no_release", "No Android release has been published.");
    return c.json(release);
  });

  r.on(["GET", "HEAD"], "/android/:file", async (c) => {
    const file = c.req.param("file");
    if (!APK_FILE_PATTERN.test(file)) return apiError(c, 404, "not_found", "Not found.");
    const key = `android/${file}`;
    const head = c.req.method === "HEAD";
    const obj = head ? await c.env.APP_RELEASES.head(key) : await c.env.APP_RELEASES.get(key);
    if (!obj) return apiError(c, 404, "not_found", "Not found.");
    const headers = new Headers({
      "Content-Type": APK_TYPE,
      "Content-Length": String(obj.size),
      "Content-Disposition": `attachment; filename="${file}"`,
      "Cache-Control": "public, max-age=31536000, immutable",
      "X-Content-Type-Options": "nosniff",
    });
    return new Response(head || !("body" in obj) ? null : (obj as R2ObjectBody).body, { headers });
  });

  return r;
}

/** GET /download: a short link to share with a new learner; it always points at the newest APK. */
export function downloadRoutes() {
  const r = new Hono<AppEnv>();
  r.get("/", async (c) => {
    c.header("Cache-Control", "no-store");
    const release = await readLatest(c.env.APP_RELEASES);
    if (!release) return c.text("עדיין אין גרסה להורדה.", 404);
    return c.redirect(release.apk, 302);
  });
  return r;
}

/** The published descriptor, or null when there is none or it does not parse (then nobody is offered a broken update). */
export async function readLatest(bucket: R2Bucket): Promise<AndroidRelease | null> {
  const obj = await bucket.get(ANDROID_LATEST_KEY);
  if (!obj) return null;
  try {
    const parsed = AndroidRelease.safeParse(await obj.json());
    if (parsed.success) return parsed.data;
  } catch {
    // not JSON
  }
  console.error(JSON.stringify({ type: "bad_android_release" }));
  return null;
}
