// How large the reading drill's word can be drawn and still stay on one line (ListenSelect's SplitWord).

// Measured in Noto Sans Arabic 500 (HarfBuzz, 2026-12-19): a letter alone averages 0.76 em (س 1.26, ص 1.34), an en
// space is 0.5 em, and a joined word 0.4-0.66 em a letter. The estimates are generous, so the word never wraps.
/** About how wide, in ems, a joined word of `n` letters is. */
export const joinedEms = (n: number) => 0.7 * n + 0.4;
/** The same for its letters apart, an en space between two. */
export const apartEms = (n: number) => 0.9 * n + 0.5 * Math.max(0, n - 1) + 0.4;
/** The font size that fits `ems` into `width` (0 before the first layout: the full size), never above `max`. */
export function fitSize(max: number, width: number, ems: number): number {
  if (width <= 0 || ems <= 0) return max;
  return Math.max(16, Math.min(max, Math.floor(width / ems)));
}
