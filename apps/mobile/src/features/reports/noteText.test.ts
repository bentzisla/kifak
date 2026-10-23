import { describe, expect, it } from 'vitest';

import { appendToNote, copyableText } from './noteText';

describe('appendToNote', () => {
  it('quotes the text into an empty note', () => {
    expect(appendToNote('', 'שלום עולם')).toBe('"שלום עולם"');
  });

  it('puts the text on a new line after what the learner already wrote', () => {
    expect(appendToNote('יש טעות \n', 'שלום')).toBe('יש טעות\n"שלום"');
  });

  it('cuts the text to what still fits the limit, never past it', () => {
    const out = appendToNote('abc', 'x'.repeat(500), 100);
    expect(out.length).toBeLessThanOrEqual(100);
    expect(out.startsWith('abc\n"')).toBe(true);
    expect(out.endsWith('…"')).toBe(true);
  });

  it('leaves the note alone when almost nothing fits or the text is empty', () => {
    expect(appendToNote('x'.repeat(95), 'שלום', 100)).toBe('x'.repeat(95));
    expect(appendToNote('abc', '   ')).toBe('abc');
  });
});

describe('copyableText', () => {
  it('is a tip title and body as one plain line', () => {
    expect(copyableText({ tip: { titleHe: 'כותרת {b:חשובה}', bodyHe: 'שורה א\n- שורה ב' } })).toBe('כותרת חשובה - שורה א שורה ב');
  });

  it('is the prompt of an exercise with the Arabic markup removed', () => {
    expect(copyableText({ prompt: 'איך אומרים {ar:شُكْرًا}?' })).toBe('איך אומרים شُكْرًا?');
  });

  it('is empty without facts', () => {
    expect(copyableText(undefined)).toBe('');
  });
});
