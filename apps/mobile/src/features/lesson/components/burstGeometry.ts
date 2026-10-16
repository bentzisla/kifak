/**
 * Where the confetti stars of `StreakBurst` are at a given moment. They fan out sideways along the title row and rise or
 * fall by at most `BURST_MAX_RISE` points, so the burst stays inside the feedback sheet's header and never flies over the
 * answer card or the "למה?" explanation below it (the first version scattered stars 44 points in every direction).
 */
export const BURST_PARTICLES = 6;
export const BURST_SPREAD = 44;
export const BURST_MAX_RISE = 9;

export function particleOffset(index: number, progress: number): { x: number; y: number } {
  'worklet'; // called from `useAnimatedStyle` on the UI thread
  const side = index % 2 === 0 ? 1 : -1;
  const lane = Math.floor(index / 2) % 3; // 0, 1, 2 -> up, level, down
  const reach = 0.65 + 0.175 * lane;
  return {
    x: side * BURST_SPREAD * reach * progress,
    y: (lane - 1) * BURST_MAX_RISE * progress,
  };
}
