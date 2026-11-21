// How large the reading drill's word can be drawn and still stay on one line (ListenSelect's SplitWord).

// Measured in Noto Naskh Arabic 500: a letter alone averages 0.67 em (ص and س about 1.1 em), an en space is 0.5 em, and
// a joined word about 0.45 em a letter. The estimates are generous, so the word never wraps.
/** About how wide, in ems, a joined word of `n` letters is. */
export const joinedEms = (n: number) => 0.6 * n + 0.4;
/** The same for its letters apart, an en space between two. */
export const apartEms = (n: number) => 0.8 * n + 0.5 * Math.max(0, n - 1) + 0.4;
/** The font size that fits `ems` into `width` (0 before the first layout: the full size), never above `max`. */
export function fitSize(max: number, width: number, ems: number): number {
  if (width <= 0 || ems <= 0) return max;
  return Math.max(16, Math.min(max, Math.floor(width / ems)));
}
