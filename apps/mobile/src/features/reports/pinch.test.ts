import { describe, expect, it } from 'vitest';

import { createPinchDetector, meanSpread, type PinchFrame } from './pinch';

/** Four fingers at the corners of a square of half-side `r` around (cx, cy). */
const four = (at: number, r: number, cx = 200, cy = 400, ids = [1, 2, 3, 4]): PinchFrame => ({
  at,
  points: [
    { id: ids[0]!, x: cx - r, y: cy - r },
    { id: ids[1]!, x: cx + r, y: cy - r },
    { id: ids[2]!, x: cx - r, y: cy + r },
    { id: ids[3]!, x: cx + r, y: cy + r },
  ],
});

describe('meanSpread', () => {
  it('is the mean distance of the points from their centroid', () => {
    expect(meanSpread([{ id: 1, x: 0, y: 0 }, { id: 2, x: 10, y: 0 }])).toBe(5);
    expect(meanSpread(four(0, 100).points)).toBeCloseTo(Math.hypot(100, 100));
  });
});

describe('createPinchDetector', () => {
  it('fires when four fingers close to 60% of their spread within 1.5 s', () => {
    const d = createPinchDetector();
    expect(d.update(four(0, 100))).toBe(false);
    expect(d.update(four(300, 80))).toBe(false);
    expect(d.update(four(600, 59))).toBe(true);
  });

  it('fires exactly at 60%', () => {
    const d = createPinchDetector();
    d.update(four(0, 100));
    expect(d.update(four(500, 61))).toBe(false);
    expect(d.update(four(600, 60))).toBe(true);
  });

  it('fires once per gesture, even while the fingers keep closing', () => {
    const d = createPinchDetector();
    d.update(four(0, 100));
    expect(d.update(four(400, 50))).toBe(true);
    expect(d.update(four(450, 40))).toBe(false);
    expect(d.update(four(500, 20))).toBe(false);
  });

  it('can fire again after the number of fingers has changed', () => {
    const d = createPinchDetector();
    d.update(four(0, 100));
    expect(d.update(four(400, 50))).toBe(true);
    d.update({ at: 500, points: four(500, 50).points.slice(0, 3) });
    expect(d.update(four(600, 100))).toBe(false);
    expect(d.update(four(900, 50))).toBe(true);
  });

  it('does not fire for a slow pinch (more than 1.5 s)', () => {
    const d = createPinchDetector();
    let fired = false;
    for (let t = 0; t <= 6000; t += 100) fired = d.update(four(t, 100 - (t / 6000) * 60)) || fired; // 100 -> 40 over 6 s
    expect(fired).toBe(false);
  });

  it('does not fire for fingers moving apart or staying still', () => {
    const d = createPinchDetector();
    expect(d.update(four(0, 50))).toBe(false);
    expect(d.update(four(400, 100))).toBe(false);
    expect(d.update(four(800, 100))).toBe(false);
  });

  it('only counts exactly four fingers', () => {
    const three = (at: number, r: number): PinchFrame => ({ at, points: four(at, r).points.slice(0, 3) });
    const five = (at: number, r: number): PinchFrame => ({ at, points: [...four(at, r).points, { id: 5, x: 200, y: 400 }] });
    const d = createPinchDetector();
    d.update(three(0, 100));
    expect(d.update(three(300, 30))).toBe(false);
    d.update(five(400, 100));
    expect(d.update(five(700, 30))).toBe(false);
    const one = createPinchDetector();
    expect(one.update({ at: 0, points: [{ id: 1, x: 0, y: 0 }] })).toBe(false);
  });

  it('starts over when the fourth finger lands late (the spread is taken from the four)', () => {
    const d = createPinchDetector();
    d.update({ at: 0, points: four(0, 100).points.slice(0, 3) });
    d.update(four(100, 100)); // the fourth lands
    expect(d.update(four(300, 55))).toBe(true);
  });

  it('starts over when a finger is replaced by another one', () => {
    const d = createPinchDetector();
    d.update(four(0, 100));
    expect(d.update(four(300, 55, 200, 400, [1, 2, 3, 9]))).toBe(false); // different pointer set: a new start at 55
  });

  it('ignores a tiny hand: fingers closer than the minimum starting spread', () => {
    const d = createPinchDetector();
    d.update(four(0, 10));
    expect(d.update(four(300, 3))).toBe(false);
  });

  it('works wherever on the screen the fingers are', () => {
    const d = createPinchDetector();
    d.update(four(0, 120, 50, 90));
    expect(d.update(four(400, 60, 60, 100))).toBe(true);
  });

  it('reset forgets the gesture', () => {
    const d = createPinchDetector();
    d.update(four(0, 100));
    d.reset();
    expect(d.update(four(300, 55))).toBe(false);
  });

  it('accepts frames with a clock that goes backwards without firing or throwing', () => {
    const d = createPinchDetector();
    d.update(four(1000, 100));
    expect(() => d.update(four(500, 100))).not.toThrow();
  });

  it('a pinch within the window still counts when the gesture began long before', () => {
    const d = createPinchDetector();
    d.update(four(0, 100));
    for (let t = 200; t <= 5000; t += 200) d.update(four(t, 100)); // holding still
    expect(d.update(four(5400, 50))).toBe(true);
  });
  describe('cancel (the native side took the touch stream while four fingers were down)', () => {
    const three = (at: number, r: number): PinchFrame => ({ at, points: four(at, r).points.slice(0, 3) });
    const five = (at: number, r: number): PinchFrame => ({ at, points: [...four(at, r).points, { id: 5, x: 200, y: 400 }] });

    it('fires once when four fingers are down and the stream is cancelled within the window', () => {
      const d = createPinchDetector();
      d.update(four(0, 100));
      d.update(four(100, 98));
      expect(d.cancel(300)).toBe(true);
      expect(d.cancel(310)).toBe(false);
    });

    it('fires for a cancel right after the fourth finger landed, with no move frame', () => {
      const d = createPinchDetector();
      d.update(four(5000, 100));
      expect(d.cancel(5001)).toBe(true);
    });

    it('does not fire with three fingers, five fingers, or none', () => {
      const a = createPinchDetector();
      a.update(three(0, 100));
      expect(a.cancel(200)).toBe(false);
      const b = createPinchDetector();
      b.update(five(0, 100));
      expect(b.cancel(200)).toBe(false);
      expect(createPinchDetector().cancel(200)).toBe(false);
    });

    it('does not fire when a finger lifted first (the last frame had three)', () => {
      const d = createPinchDetector();
      d.update(four(0, 100));
      d.update(three(100, 100));
      expect(d.cancel(200)).toBe(false);
    });

    it('does not fire when the four-finger phase is older than the window', () => {
      const d = createPinchDetector();
      d.update(four(0, 100));
      d.update(four(1000, 100));
      expect(d.cancel(1501)).toBe(false);
      const e = createPinchDetector();
      e.update(four(0, 100));
      expect(e.cancel(1500)).toBe(true);
    });

    it('counts the window from when the fourth finger landed, not from the first finger', () => {
      const d = createPinchDetector();
      d.update(three(0, 100));
      d.update(four(1400, 100));
      expect(d.cancel(2500)).toBe(true);
    });

    it('does not fire again after the pinch already fired', () => {
      const d = createPinchDetector();
      d.update(four(0, 100));
      expect(d.update(four(400, 50))).toBe(true);
      expect(d.cancel(500)).toBe(false);
    });

    it('resets the detector: nothing carries over to the next gesture', () => {
      const d = createPinchDetector();
      d.update(four(0, 100));
      expect(d.cancel(100)).toBe(true);
      expect(d.cancel(150)).toBe(false);
      expect(d.update(four(300, 55))).toBe(false); // a new start at 55, not a pinch from the old 100
      expect(d.update(four(400, 100))).toBe(false);
      expect(d.cancel(500)).toBe(true); // a new four-finger gesture can be cancelled into a pinch again
    });
  });
});
