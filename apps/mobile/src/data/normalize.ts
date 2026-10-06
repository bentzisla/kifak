/** Small pure helpers that make values safe to store and to put into a sync event. */

/** `iso` in the one format every local timestamp has (`toISOString`), so a text MIN/MAX/ORDER BY is chronological. Throws on garbage. */
export function canonicalIso(iso: string): string {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) throw new RangeError(`not a timestamp: ${iso}`);
  return new Date(t).toISOString();
}

/** Accuracy as stored: 0..1, and 0 for NaN. */
export function clamp01(n: number): number {
  return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
}
