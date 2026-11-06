import { describe, expect, it } from 'vitest';

import { dropTarget, moveTo } from './tileOrder';

describe('moveTo', () => {
  it('moves an item forward and back, the others shift', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
    expect(moveTo(['a', 'b', 'c', 'd'], 3, 1)).toEqual(['a', 'd', 'b', 'c']);
  });
  it('returns the same array when nothing moves', () => {
    const l = ['a', 'b'];
    expect(moveTo(l, 1, 1)).toBe(l);
    expect(moveTo(l, 0, 5)).toBe(l);
  });
});

describe('dropTarget', () => {
  // Two tiles on line 1 (y 0-50), one on line 2 (y 60-110).
  const rects = [
    { x: 200, y: 0, width: 80, height: 50 },
    { x: 100, y: 0, width: 80, height: 50 },
    { x: 200, y: 60, width: 80, height: 50 },
  ];
  it('picks the tile under the point', () => {
    expect(dropTarget(rects, 120, 20)).toBe(1);
    expect(dropTarget(rects, 230, 90)).toBe(2);
  });
  it('picks the nearest tile on the same line when the point is between tiles', () => {
    expect(dropTarget(rects, 30, 25)).toBe(1);
    expect(dropTarget(rects, 60, 80)).toBe(2);
  });
  it('is undefined before any tile is measured', () => {
    expect(dropTarget([undefined], 0, 0)).toBeUndefined();
  });
});
