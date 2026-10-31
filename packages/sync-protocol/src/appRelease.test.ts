import { describe, expect, it } from "vitest";
import { AndroidRelease, androidApkPath, APK_FILE_PATTERN, apkFileName, versionCodeOf } from "./index";

const release = {
  version: "1.9.90",
  versionCode: 10990,
  apk: "/v1/app/android/kifak-1.9.90.apk",
  sizeBytes: 104_857_600,
  sha256: "a".repeat(64),
  publishedAt: "2026-10-31T12:00:00.000Z",
};

describe("versionCodeOf", () => {
  it("is major*10000 + minor*100 + patch (docs/release.md)", () => {
    expect(versionCodeOf("1.9.5")).toBe(10905);
    expect(versionCodeOf("1.9.89")).toBe(10989);
    expect(versionCodeOf("2.0.0")).toBe(20000);
  });
  it("refuses what does not fit", () => {
    expect(versionCodeOf("1.9.100")).toBeNull();
    expect(versionCodeOf("1.9")).toBeNull();
    expect(versionCodeOf("1.9.x")).toBeNull();
  });
});

describe("AndroidRelease", () => {
  it("accepts a consistent release", () => {
    expect(AndroidRelease.safeParse(release).success).toBe(true);
    expect(androidApkPath("1.9.90")).toBe(release.apk);
    expect(APK_FILE_PATTERN.test(apkFileName("1.9.90"))).toBe(true);
  });
  it("refuses a versionCode or apk path that does not match the version, and unknown fields", () => {
    expect(AndroidRelease.safeParse({ ...release, versionCode: 10991 }).success).toBe(false);
    expect(AndroidRelease.safeParse({ ...release, apk: "/v1/app/android/kifak-1.9.89.apk" }).success).toBe(false);
    expect(AndroidRelease.safeParse({ ...release, apk: "https://evil.example/x.apk" }).success).toBe(false);
    expect(AndroidRelease.safeParse({ ...release, extra: 1 }).success).toBe(false);
  });
  it("refuses file names that could leave the folder", () => {
    expect(APK_FILE_PATTERN.test("../latest.json")).toBe(false);
    expect(APK_FILE_PATTERN.test("kifak-1.9.90.apk/..")).toBe(false);
  });
});
