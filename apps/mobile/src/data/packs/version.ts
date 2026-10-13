/*
 * App versions, as the pack manifest's `minAppVersion` (the app version the packs were built with) and the running
 * app's `expo.version`. Pure, so it is tested with vitest.
 */

/** The numeric dotted parts of a version ("1.8.0" -> [1, 8, 0]); `undefined` when it is empty or malformed. */
function parts(version: string | undefined): number[] | undefined {
  if (typeof version !== 'string' || !/^\d+(\.\d+)*$/.test(version.trim())) return undefined;
  return version.trim().split('.').map(Number);
}

/**
 * Negative when `a` is older than `b`, positive when newer, 0 when equal (missing parts count as 0: "1.8" = "1.8.0").
 * An empty or malformed version counts as the oldest possible (two of them are equal).
 */
export function compareVersions(a: string | undefined, b: string | undefined): number {
  const pa = parts(a);
  const pb = parts(b);
  if (!pa || !pb) return pa ? 1 : pb ? -1 : 0;
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * Were packs built with `packsVersion` made for an OLDER app than `appVersion`? Then the bundle is newer and the
 * packs must not replace it. When the app's own version is unknown nothing is considered older.
 */
export function packsOlderThanApp(packsVersion: string | undefined, appVersion: string | undefined): boolean {
  if (appVersion === undefined || parts(appVersion) === undefined) return false;
  return compareVersions(packsVersion, appVersion) < 0;
}
