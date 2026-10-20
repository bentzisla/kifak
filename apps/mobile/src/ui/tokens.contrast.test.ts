import { describe, expect, it } from 'vitest';

import { dark, light } from './tokens';

/*
 * WCAG 2.2 AA over the colour pairs the app draws (docs/03 §2.4, docs/plans/2026-10-ui-redesign.md §4.1): text ≥ 4.5,
 * UI parts and large text ≥ 3. A token change that breaks a pair fails here instead of on someone's screen.
 */

function luminance(hex: string): number {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => {
    const v = parseInt(h.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

type Colors = typeof light | typeof dark;
type Key = keyof typeof light;

// [foreground, background, minimum]
const TEXT = 4.5;
const UI = 3;
const PAIRS: Array<[Key, Key, number]> = [
  ['text', 'bg', TEXT],
  ['text', 'surface', TEXT],
  ['text', 'surfaceRaised', TEXT],
  ['textSecondary', 'bg', TEXT],
  ['textSecondary', 'surface', TEXT],
  ['textSecondary', 'bgSunken', TEXT],
  ['textSecondary', 'primarySoft', TEXT],
  ['textTertiary', 'bg', TEXT],
  ['textTertiary', 'surface', TEXT],
  ['primary', 'bg', TEXT],
  ['primary', 'surface', TEXT],
  ['primary', 'primarySoft', TEXT],
  ['onPrimarySoft', 'primarySoft', TEXT],
  ['onPrimaryFill', 'primaryFill', TEXT],
  ['onPrimaryFillMuted', 'primaryFill', TEXT],
  ['onSuccessFill', 'successFill', TEXT],
  ['onSuccessSoft', 'successSoft', TEXT],
  ['onErrorFill', 'errorFill', TEXT],
  ['onErrorSoft', 'errorSoft', TEXT],
  ['error', 'surface', TEXT],
  ['onWarning', 'warning', TEXT],
  ['onWarningSoft', 'warningSoft', TEXT],
  ['warning', 'surface', TEXT],
  ['textInverse', 'secondary', TEXT],
  ['textInverse', 'success', TEXT],
  ['textInverse', 'error', TEXT],
  ['streakText', 'bg', TEXT],
  ['streakText', 'surface', TEXT],
  ['xpText', 'bg', TEXT],
  ['xpText', 'surface', TEXT],
  ['onXp', 'xp', TEXT],
  ['newWord', 'bg', TEXT],
  ['newWord', 'surface', TEXT],
  ['newWord', 'surfaceRaised', TEXT],
  ['newWord', 'bgSunken', TEXT],
  ['outline', 'bg', UI],
  ['outline', 'surface', UI],
  ['focusRing', 'bg', UI],
  ['focusRing', 'surface', UI],
  ['primaryFill', 'bg', UI],
];

describe.each([
  ['light', light],
  ['dark', dark],
] as Array<[string, Colors]>)('%s colour pairs', (_name, colors) => {
  it.each(PAIRS)('%s on %s ≥ %d', (fg, bg, min) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });
});

describe('contrast()', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});
