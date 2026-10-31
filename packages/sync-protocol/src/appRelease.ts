import { z } from "zod";
import { IsoTimestamp } from "./primitives";

/*
 * The newest Android build the app can update to (GET /v1/app/android/latest). Kifak is not in a store: the APK is
 * built on Ben's PC (tools/phone-build) and, for a build of origin/main, uploaded with this descriptor to the Worker's
 * R2 bucket (`APP_RELEASES`, key `android/latest.json`). The app compares `versionCode` with its own and, when the
 * server's is higher, offers to download the APK from `apk`.
 */

/** major*10000 + minor*100 + patch (docs/release.md step 1); phone-build.ps1 writes the same number into build.gradle. */
export function versionCodeOf(version: string): number | null {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(version.trim());
  if (!m) return null;
  const [major, minor, patch] = [Number(m[1]), Number(m[2]), Number(m[3])];
  if (minor > 99 || patch > 99) return null;
  return major * 10000 + minor * 100 + patch;
}

/** The APK file name inside the bucket's `android/` folder and the URL path that serves it. */
export const APK_FILE_PATTERN = /^kifak-\d{1,3}\.\d{1,2}\.\d{1,2}\.apk$/;
export const apkFileName = (version: string) => `kifak-${version}.apk`;
export const ANDROID_LATEST_PATH = "/v1/app/android/latest";
export const androidApkPath = (version: string) => `/v1/app/android/${apkFileName(version)}`;

export const AndroidRelease = z
  .strictObject({
    version: z.string().regex(/^\d{1,3}\.\d{1,2}\.\d{1,2}$/),
    versionCode: z.number().int().positive(),
    /** The APK's path on the Worker's origin (`androidApkPath(version)`). */
    apk: z.string().regex(/^\/v1\/app\/android\/kifak-\d{1,3}\.\d{1,2}\.\d{1,2}\.apk$/),
    sizeBytes: z.number().int().positive(),
    /** Hex SHA-256 of the APK, for anyone who wants to check a download. */
    sha256: z.string().regex(/^[0-9a-f]{64}$/),
    publishedAt: IsoTimestamp,
  })
  .refine((r) => versionCodeOf(r.version) === r.versionCode, { message: "versionCode does not match version" })
  .refine((r) => r.apk === androidApkPath(r.version), { message: "apk does not match version" });
export type AndroidRelease = z.infer<typeof AndroidRelease>;
