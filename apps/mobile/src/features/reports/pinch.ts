/*
 * The four-finger pinch-in that opens a screen report (ADR 0011 §3). A pure detector: it is fed the fingers that are on
 * the screen after every touch event and says, once per gesture, "this was a pinch". It never sees or decides anything
 * about the touches themselves; how frames are collected (observing only) is in `ReportHost.tsx`.
 *
 * The rule: exactly four fingers down at the same time, and the mean distance of the fingers from their centroid falls to
 * 60% or less of its largest value within the last 1.5 s. Fewer or more fingers, or a different set of fingers, starts
 * over; a gesture fires once and is armed again only after the number of fingers has changed.
 *
 * On a screen that scrolls, Android's native ScrollView takes the touch stream away from JS after a few dp of movement and
 * React Native sends a touch CANCEL, so the spread never gets to fall. `cancel()` covers that: four fingers that were down
 * (and not yet counted as a pinch) when the stream was taken away are the pinch, because nobody scrolls with four fingers.
 */
/** `id`: the touch identifier (a string on some platforms, a number on others). */
export type PinchPoint = { id: number | string; x: number; y: number };
/** `at`: a clock in milliseconds that only has to be consistent across frames (the touch event's timestamp). */
export type PinchFrame = { at: number; points: readonly PinchPoint[] };

export type PinchOptions = {
  /** Fingers that make the gesture. */
  fingers?: number;
  /** The spread must fall to this fraction of its recent maximum. */
  ratio?: number;
  /** ...within this many milliseconds. */
  windowMs?: number;
  /** Fingers closer together than this (mean distance from the centroid, in dp) are not a pinch to open anything. */
  minStartSpread?: number;
};

/** Mean distance of the points from their centroid. */
export function meanSpread(points: readonly PinchPoint[]): number {
  if (points.length === 0) return 0;
  let cx = 0;
  let cy = 0;
  for (const p of points) {
    cx += p.x;
    cy += p.y;
  }
  cx /= points.length;
  cy /= points.length;
  let sum = 0;
  for (const p of points) sum += Math.hypot(p.x - cx, p.y - cy);
  return sum / points.length;
}

export function createPinchDetector(options: PinchOptions = {}) {
  const fingers = options.fingers ?? 4;
  const ratio = options.ratio ?? 0.6;
  const windowMs = options.windowMs ?? 1500;
  const minStartSpread = options.minStartSpread ?? 40;

  let samples: { at: number; spread: number }[] = [];
  let ids = '';
  let fired = false;
  /** When the current set of four fingers first appeared (the clock of the frames). */
  let phaseStart = 0;

  function reset(): void {
    samples = [];
    ids = '';
    fired = false;
  }

  /** True exactly when this frame completes a pinch. */
  function update(frame: PinchFrame): boolean {
    if (frame.points.length !== fingers) {
      if (ids !== '' || samples.length > 0 || fired) reset();
      return false;
    }
    const key = frame.points
      .map((p) => p.id)
      .sort()
      .join(',');
    if (key !== ids) {
      reset(); // the fourth finger just landed, or one was replaced: this frame is the start
      ids = key;
      phaseStart = frame.at;
    }
    const last = samples[samples.length - 1];
    if (last !== undefined && frame.at < last.at) {
      samples = []; // the clock went backwards: do not trust older samples
      phaseStart = frame.at;
    }
    const spread = meanSpread(frame.points);
    samples.push({ at: frame.at, spread });
    const oldest = frame.at - windowMs;
    while (samples.length > 1 && samples[0]!.at < oldest) samples.shift();
    if (fired) return false;
    let largest = 0;
    for (const s of samples) if (s.spread > largest) largest = s.spread;
    if (largest >= minStartSpread && spread <= largest * ratio + 1e-9) {
      fired = true;
      return true;
    }
    return false;
  }

  /**
   * The native side took the touch stream away (a touch CANCEL). True exactly when the last frame had the four fingers, the
   * four-finger phase began at most `windowMs` ago and this gesture has not fired yet. Always leaves the detector reset.
   * A finger lifting is not a cancel and goes through `update`/`reset`, so it never fires.
   */
  function cancel(at: number): boolean {
    const completes = ids !== '' && !fired && at - phaseStart <= windowMs;
    reset();
    return completes;
  }

  return { update, reset, cancel };
}
