import { describe, expect, it } from 'vitest';

import { groupWords, unitNumber } from './group';

const rows = [
  { id: 'a', he: 'תודה', ar: 'شكرا', unitId: 'u02', order: 5 },
  { id: 'b', he: 'שלום', ar: 'مرحبا', unitId: 'u01', order: 0 },
  { id: 'c', he: 'אהלן', ar: 'اهلا', unitId: 'u01', order: 1 },
  { id: 'd', he: 'בוקר', ar: 'صباح', unitId: undefined, order: 9 },
];

describe('groupWords', () => {
  it('by unit: sections follow the path, rows follow the lesson order', () => {
    const sections = groupWords(rows, 'unit');
    expect(sections.map((s) => s.unitId)).toEqual(['u01', 'u02', undefined]);
    expect(sections[0]!.rows.map((r) => r.id)).toEqual(['b', 'c']);
    expect(sections[1]!.rows.map((r) => r.id)).toEqual(['a']);
  });
  it('a-b: one flat section sorted by Hebrew', () => {
    const sections = groupWords(rows, 'abc');
    expect(sections).toHaveLength(1);
    expect(sections[0]!.unitId).toBeUndefined();
    expect(sections[0]!.rows.map((r) => r.id)).toEqual(['c', 'd', 'b', 'a']);
  });
  it('a-b sorts by Arabic when the Arabic side is first', () => {
    const sorted = groupWords(rows, 'abc', true)[0]!.rows.map((r) => r.ar);
    expect(sorted).toEqual([...sorted].sort((x, y) => x.localeCompare(y, 'ar')));
  });
  it('no rows give no sections', () => {
    expect(groupWords([], 'unit')).toEqual([]);
    expect(groupWords([], 'abc')).toEqual([]);
  });
});

describe('unitNumber', () => {
  it('reads the number out of the unit id', () => {
    expect(unitNumber('u07')).toBe(7);
    expect(unitNumber('u12')).toBe(12);
    expect(unitNumber('x')).toBeUndefined();
  });
});
