import type { Exercise, LexiconItem } from '@app/content-schema';
import { describe, expect, it } from 'vitest';

import { introExample } from './introExample';

const qahwe = { id: 'w.qahwe', kind: 'word', text: { ar: 'قهوة', heTranslit: 'אַהְוֶה' }, he: ['קפה'], reviewStatus: 'draft' } as unknown as LexiconItem;
const tile = (ar: string, he: string): Exercise => ({ kind: 'tile_build', promptHe: he, answer: { ar, heTranslit: 'x' }, distractors: [] }) as unknown as Exercise;

describe('introExample', () => {
  it('picks the shortest sentence that uses the item, with its meaning and where the item sits', () => {
    const ex = introExample([tile('بدّي قهوة لو سمحت', 'אני רוצה קפה בבקשה'), tile('بدّي قهوة', 'אני רוצה קפה'), tile('قهوة', 'קפה')], qahwe, 'm');
    expect(ex?.text.ar).toBe('بدّي قهوة');
    expect(ex?.he).toBe('אני רוצה קפה');
    expect(ex && 'بدّي قهوة'.slice(...ex.mark)).toBe('قهوة');
  });

  it('reads tile_build_he too, resolves gender markup, and finds nothing without a sentence', () => {
    const he = { kind: 'tile_build_he', prompt: { ar: 'قهوة كتير', heTranslit: 'x' }, answerHe: '{רוצה|רוצה} הרבה קפה', distractorsHe: [] } as unknown as Exercise;
    expect(introExample([he], qahwe, 'f')?.he).toBe('רוצה הרבה קפה');
    expect(introExample([tile('شاي', 'תה')], qahwe, 'm')).toBeUndefined();
  });
});
