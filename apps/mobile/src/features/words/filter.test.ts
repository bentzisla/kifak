import { describe, expect, it } from 'vitest';

import { filterWords, stripArabicMarks } from './filter';

const rows = [
  { id: 'w.1', he: 'שלום', ar: 'مَرْحَبًا', heTranslit: 'מַרְחַבָּא' },
  { id: 'w.2', he: 'תודה', ar: 'شُكْرًا', heTranslit: 'שוּכְּרַן' },
  { id: 'w.3', he: 'בוקר טוב', ar: 'صباح الخير', heTranslit: 'צַבָּאח אלח׳יר' },
];

describe('stripArabicMarks', () => {
  it('removes harakat, the dagger alef and tatweel', () => {
    expect(stripArabicMarks('مَرْحَبًا')).toBe('مرحبا');
    expect(stripArabicMarks('اللهٰ')).toBe('الله');
  });
});

describe('filterWords', () => {
  it('returns everything for an empty or blank query', () => {
    expect(filterWords(rows, '')).toEqual(rows);
    expect(filterWords(rows, '   ')).toEqual(rows);
  });
  it('matches Hebrew', () => {
    expect(filterWords(rows, 'תוד').map((r) => r.id)).toEqual(['w.2']);
  });
  it('matches Arabic without the harakat, whichever side has them', () => {
    expect(filterWords(rows, 'مرحبا').map((r) => r.id)).toEqual(['w.1']);
    expect(filterWords(rows, 'شكر').map((r) => r.id)).toEqual(['w.2']);
    expect(filterWords(rows, 'شُكْر').map((r) => r.id)).toEqual(['w.2']);
  });
  it('matches the transliteration ignoring niqqud', () => {
    expect(filterWords(rows, 'מרחבא').map((r) => r.id)).toEqual(['w.1']);
    expect(filterWords(rows, 'צבאח').map((r) => r.id)).toEqual(['w.3']);
  });
  it('treats the geresh and the ASCII apostrophe as the same mark', () => {
    expect(filterWords(rows, "אלח'יר").map((r) => r.id)).toEqual(['w.3']);
    expect(filterWords(rows, 'אלח׳יר').map((r) => r.id)).toEqual(['w.3']);
  });
  it('returns [] when nothing matches', () => {
    expect(filterWords(rows, 'xyz')).toEqual([]);
  });
});
