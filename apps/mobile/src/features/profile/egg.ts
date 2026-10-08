/** Pure helpers of the hidden proverb card (seven quick taps on the version line). */

export const EGG_TAPS = 7;
export const EGG_WINDOW_MS = 5_000;
/** The counts at which the phone gives a small hint that something is about to happen. */
export const EGG_HINT_COUNTS: readonly number[] = [5, 6];

export type TapState = { count: number; lastAt: number | null };
export type TapResult = TapState & { triggered: boolean };

export const initialTapState: TapState = { count: 0, lastAt: null };

/** Registers a tap at `now` (ms). A gap of more than five seconds since the previous tap starts a new run; the seventh tap triggers and resets. */
export function registerTap(state: TapState, now: number): TapResult {
  const fresh = state.lastAt === null || now - state.lastAt > EGG_WINDOW_MS;
  const count = (fresh ? 0 : state.count) + 1;
  if (count >= EGG_TAPS) return { count: 0, lastAt: null, triggered: true };
  return { count, lastAt: now, triggered: false };
}

/** Which proverb the n-th discovery (0-based) shows; wraps around the list. */
export function nextProverbIndex(discoveries: number, total: number): number {
  if (total <= 0) return 0;
  const n = Number.isFinite(discoveries) && discoveries > 0 ? Math.floor(discoveries) : 0;
  return n % total;
}
