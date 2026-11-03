import { describe, expect, it } from 'vitest';
import course from '../../../../generated/content/course.json';
// @ts-expect-error the tool is untyped JavaScript
import * as tool from '../../../../tools/translit/index.mjs';
import { arabicToHebrew, autoTranslit } from './translit';

const toolTranslit = (tool as { arabicToHebrew: (ar: string, opts?: { vocalized?: string }) => string }).arabicToHebrew;

/** Every `{ar, arVocalized?}` in the course, lexicon and lessons. */
function arTexts(): { ar: string; arVocalized?: string }[] {
  const out: { ar: string; arVocalized?: string }[] = [];
  const walk = (o: unknown): void => {
    if (!o || typeof o !== 'object') return;
    if (Array.isArray(o)) return o.forEach(walk);
    const r = o as Record<string, unknown>;
    if (typeof r.ar === 'string') out.push({ ar: r.ar, ...(typeof r.arVocalized === 'string' ? { arVocalized: r.arVocalized } : {}) });
    Object.values(r).forEach(walk);
  };
  walk(course);
  return out;
}

describe('core arabicToHebrew is the tool, ported', () => {
  it('gives the same output as tools/translit on every Arabic string of the course', () => {
    const texts = arTexts();
    expect(texts.length).toBeGreaterThan(1000);
    const diffs = texts.filter((t) => {
      const opts = t.arVocalized ? { vocalized: t.arVocalized } : {};
      return arabicToHebrew(t.ar, opts) !== toolTranslit(t.ar, opts) || arabicToHebrew(t.ar) !== toolTranslit(t.ar);
    });
    expect(diffs.slice(0, 5)).toEqual([]);
  });
});

describe('autoTranslit', () => {
  it('uses final letters at the end of a word', () => {
    expect(autoTranslit('شكرا')).toBe('שכרן');
    expect(autoTranslit('سلام')).toBe('סלַאם');
    expect(autoTranslit('أرض')).toBe('ארצ׳');
  });
  it('keeps the dialect defaults and the vowels of the vocalized spelling', () => {
    expect(autoTranslit('قلب')).toBe('אלבּ');
    expect(autoTranslit('الحمد', 'الحَمْد')).toBe('אִלְחַמְד');
  });
  it('writes the fused phrase as one word', () => {
    expect(autoTranslit('الحمد لله')).toBe('אלחמדללה');
  });
});
