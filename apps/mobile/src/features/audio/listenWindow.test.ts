import { describe, expect, it } from 'vitest';

import {
  LISTEN_TIMING,
  RECOGNIZER_LEVELS,
  RECORDER_LEVELS,
  feedLevel,
  listenStop,
  markProgress,
  markSpeechStart,
  newTracker,
  openWindow,
  type LevelScale,
  type ListenWindow,
} from './listenWindow';

const t0 = 1_000_000;

describe('listen window', () => {
  it('waits 8 s for a first word, then stops as no-speech', () => {
    const w = openWindow(t0);
    expect(listenStop(w, t0 + 3000)).toBeNull();
    expect(listenStop(w, t0 + 7999)).toBeNull();
    expect(listenStop(w, t0 + 8000)).toBe('no-speech');
  });

  it('a sign of speech late in the wait gives the words 4 s more to come', () => {
    const w = markSpeechStart(openWindow(t0), t0 + 7000);
    expect(listenStop(w, t0 + 10_999)).toBeNull();
    expect(listenStop(w, t0 + 11_000)).toBe('no-speech');
  });

  it('an early false start (noise) does not cut the time to think', () => {
    const w = markSpeechStart(openWindow(t0), t0 + 300);
    expect(listenStop(w, t0 + 7000)).toBeNull();
    expect(listenStop(w, t0 + 8000)).toBe('no-speech');
  });

  it('interim text that stops changing ends listening 1.8 s after its last change', () => {
    let w = openWindow(t0);
    // The recognizer's text changes while the learner speaks...
    for (let t = t0 + 2000; t <= t0 + 4000; t += 400) w = markProgress(w, t);
    // ...then the same interim text keeps coming back (no change: no progress), and the level stays high (ignored).
    expect(listenStop(w, t0 + 4000 + 1799)).toBeNull();
    expect(listenStop(w, t0 + 4000 + LISTEN_TIMING.silenceMs)).toBe('silence');
  });

  it('a pause shorter than 1.8 s mid-sentence keeps listening', () => {
    let w = markProgress(openWindow(t0), t0 + 6000);
    expect(listenStop(w, t0 + 7700)).toBeNull();
    w = markProgress(w, t0 + 7700);
    expect(listenStop(w, t0 + 9000)).toBeNull();
    expect(listenStop(w, t0 + 9500)).toBe('silence');
  });

  it('a speech start after progress never keeps the window open', () => {
    let w = markProgress(openWindow(t0), t0 + 1000);
    w = markSpeechStart(w, t0 + 2500);
    expect(listenStop(w, t0 + 2800)).toBe('silence');
  });

  it('never listens longer than the maximum, even while text keeps changing', () => {
    let w: ListenWindow = openWindow(t0);
    for (let t = t0; t <= t0 + 16_000; t += 500) w = markProgress(w, t);
    expect(listenStop(w, t0 + 14_999)).toBeNull();
    expect(listenStop(w, t0 + 15_000)).toBe('max');
  });

  it('progress never moves back in time', () => {
    const w = markProgress(markProgress(openWindow(t0), t0 + 5000), t0 + 4000);
    expect(w.progressAt).toBe(t0 + 5000);
  });

  it('without a known level only the maximum applies', () => {
    const w = openWindow(t0);
    expect(listenStop(w, t0 + 9000, LISTEN_TIMING, false)).toBeNull();
    expect(listenStop(w, t0 + 15_000, LISTEN_TIMING, false)).toBe('max');
  });
});

/** Feeds levels every `stepMs` from t0; returns the per-sample results. */
function feed(scale: LevelScale, levels: number[], stepMs = 100) {
  let tr = newTracker(t0);
  return levels.map((l, i) => {
    const r = feedLevel(scale, tr, l, t0 + i * stepMs);
    tr = r.tracker;
    return r;
  });
}

describe('level tracker', () => {
  it('measures the room first, then a word starts speech and is loud', () => {
    const r = feed(RECOGNIZER_LEVELS, [-2, -2, -1.5, -2, 7, 8, 8]);
    expect(r.slice(0, 4).every((x) => !x.loud && !x.started)).toBe(true);
    expect(r[4]!.started).toBe(true);
    expect(r[5]!.loud && r[6]!.loud).toBe(true);
  });

  it('after speech, a drop back toward the room is not loud', () => {
    const r = feed(RECOGNIZER_LEVELS, [-2, -2, -2, -2, 8, 8, 8, -1, -2, -2]);
    expect(r.at(-1)!.loud).toBe(false);
  });

  it('noise that never drops: no speech start when it was there from the start', () => {
    const r = feed(RECOGNIZER_LEVELS, Array(40).fill(4));
    expect(r.some((x) => x.started || x.loud)).toBe(false);
  });

  it('noise far below the voice is not loud once the learner spoke', () => {
    // Quiet room, the learner speaks at -15 dBFS, then a fan at -32 dBFS stays on.
    const r = feed(RECORDER_LEVELS, [-60, -60, -60, ...Array(8).fill(-15), ...Array(20).fill(-32)], 200);
    expect(r[3]!.started).toBe(true);
    expect(r.slice(-10).every((x) => !x.loud)).toBe(true);
  });

  it('noise as loud as the voice stays loud (the maximum or a tap ends it)', () => {
    const r = feed(RECORDER_LEVELS, [-60, -60, -15, ...Array(20).fill(-17)], 200);
    expect(r.at(-1)!.loud).toBe(true);
  });

  it('the meter is 0 in the room and grows with the voice, at most 1', () => {
    const r = feed(RECOGNIZER_LEVELS, [-2, -2, -2, -2, -1.5, 4, 10, 10, 10]);
    expect(r[4]!.meter).toBe(0);
    expect(r[5]!.meter).toBeGreaterThan(0);
    expect(r.at(-1)!.meter).toBeGreaterThan(r[5]!.meter);
    expect(r.at(-1)!.meter).toBeLessThanOrEqual(1);
  });

  it('ignores a level that is not a number', () => {
    const r = feed(RECOGNIZER_LEVELS, [Number.NaN, -2, -2, -2, -2, 8]);
    expect(r[0]!.loud).toBe(false);
    expect(r.at(-1)!.started).toBe(true);
  });
});
