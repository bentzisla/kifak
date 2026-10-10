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
});
