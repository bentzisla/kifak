import type { HardItems } from '@app/core';
import { describe, expect, it } from 'vitest';

import { filterHardEntries, hardEntries } from './hard';
import type { WordRow } from './learned';

const row = (id: string, he: string, ar: string): WordRow => ({ id, he, ar, heTranslit: '', audio: { ar, heTranslit: '' }, unitId: 'u01', order: 0 });
const rows = [row('w.1', 'שלום', 'مرحبا'), row('w.2', 'תודה', 'شكرا'), row('w.3', 'בוקר', 'صباح'), row('w.4', 'ערב', 'مساء')];
const pair = (a: string, b: string) => ({ a, b, confusions: 3, lastAt: '2026-10-18T10:00:00.000Z' });

describe('hardEntries', () => {
  it('lists pairs first, one entry per pair, then the leeches', () => {
    const hard: HardItems = { leeches: ['w.2'], pairs: [pair('w.3', 'w.4')] };
    const entries = hardEntries(hard, rows);
    expect(entries.map((e) => e.key)).toEqual(['pair-w.3-w.4', 'leech-w.2']);
    expect(entries[0]).toMatchObject({ kind: 'pair', a: { id: 'w.3' }, b: { id: 'w.4' } });
  });
  it('drops an item the words list does not show, and a pair with a missing side', () => {
    const hard: HardItems = { leeches: ['g.x', 'w.1'], pairs: [pair('w.1', 'g.y'), pair('w.3', 'w.4')] };
    expect(hardEntries(hard, rows).map((e) => e.key)).toEqual(['pair-w.3-w.4', 'leech-w.1']);
  });
  it('is empty when nothing is hard', () => {
    expect(hardEntries({ leeches: [], pairs: [] }, rows)).toEqual([]);
  });
});

describe('filterHardEntries', () => {
  const entries = hardEntries({ leeches: ['w.2'], pairs: [pair('w.3', 'w.4')] }, rows);
  it('keeps everything for an empty query', () => {
    expect(filterHardEntries(entries, '')).toEqual(entries);
  });
  it('keeps a pair when either side matches', () => {
    expect(filterHardEntries(entries, 'ערב').map((e) => e.key)).toEqual(['pair-w.3-w.4']);
    expect(filterHardEntries(entries, 'בוקר').map((e) => e.key)).toEqual(['pair-w.3-w.4']);
    expect(filterHardEntries(entries, 'תוד').map((e) => e.key)).toEqual(['leech-w.2']);
  });
});
