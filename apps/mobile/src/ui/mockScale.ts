/**
 * The 2026-11 mockups draw a phone screen 284 pt wide; a phone is about 390 pt. Every size taken from the mockup goes
 * through `mk` so a screen keeps the mockup's proportions (Ben, 2026-11-05: "exactly like the design"). Copying the
 * mockup's numbers 1:1 made every screen about a third smaller than what was approved.
 */
export const MOCK_SCALE = 390 / 284;

export function mk(px: number): number {
  return Math.round(px * MOCK_SCALE * 2) / 2;
}
