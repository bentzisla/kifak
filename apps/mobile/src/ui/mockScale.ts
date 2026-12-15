/**
 * The 2026-11 mockups draw a phone screen 284 pt wide; a phone is about 390 pt. Every size taken from the mockup goes
 * through `mk` so a screen keeps the mockup's proportions (Ben, 2026-11-05: "exactly like the design"). Copying the
 * mockup's numbers 1:1 made every screen about a third smaller than what was approved.
 */
export const MOCK_SCALE = 390 / 284;

export function mk(px: number): number {
  return grid(px * MOCK_SCALE);
}

/** The mockup's `--p-bg2` (a filled chip, a speech bubble, an empty tile slot): sunken grey by day, the raised surface by night. */
export function mockBg2(colors: { bgSunken: string; surface: string }, scheme: 'light' | 'dark'): string {
  return scheme === 'dark' ? colors.surface : colors.bgSunken;
}

// --- Polish prototype (2026-12-14): every size from the mockup snaps to one scale instead of ×1.37 leftovers. ---
const RAW = (px: number) => px * MOCK_SCALE;
function nearest(v: number, steps: readonly number[]): number {
  let best = steps[0]!;
  for (const s of steps) if (Math.abs(s - v) < Math.abs(best - v) || (Math.abs(s - v) === Math.abs(best - v) && s > best)) best = s;
  return best;
}
/** Spacing and sizes: whole pixels below 6, the 4 dp grid from there. */
function grid(v: number): number {
  const a = Math.abs(v);
  const r = a < 6 ? Math.round(a) : Math.round(a / 4) * 4;
  return v < 0 ? -r : r;
}
/** The eight Hebrew text sizes (plus display numbers and Arabic sizes above them). */
export const FONT_STEPS = [12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 56, 64, 72] as const;
export function mkFont(px: number): number { return nearest(RAW(px), FONT_STEPS); }
/** Line heights on the 4 dp grid. */
export function mkLine(px: number): number { return Math.max(16, Math.round(RAW(px) / 4) * 4); }
/** Five radii, as Duolingo has: 4, 8, 12, 16, 24 (and full pills). */
export const RADIUS_STEPS = [2, 4, 8, 12, 16, 24, 32] as const;
export function mkRadius(px: number): number { return nearest(RAW(px), RADIUS_STEPS); }
