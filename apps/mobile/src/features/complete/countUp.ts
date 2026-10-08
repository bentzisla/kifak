/** How long the XP number takes to count up on Lesson Complete. */
export const COUNT_UP_MS = 600;

/**
 * The number shown `elapsedMs` into a count from 0 to `target`: eased out (fast first, settling at the end), whole
 * numbers only, never above `target`. At or past `durationMs` it is exactly `target`.
 */
export function countUpValue(target: number, elapsedMs: number, durationMs: number = COUNT_UP_MS): number {
  if (!(target > 0)) return 0;
  if (!(durationMs > 0) || elapsedMs >= durationMs) return target;
  if (elapsedMs <= 0) return 0;
  const t = elapsedMs / durationMs;
  const eased = 1 - Math.pow(1 - t, 3);
  return Math.min(target, Math.floor(target * eased));
}
