import { describe, expect, it } from 'vitest';

import { accentForUnit, accents, dark, light, withAccent, type AccentName } from './tokens';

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
  ['onMark', 'mark', TEXT],
  // A reached speaking goal on the path (ADR 0036): the page's ink over the highlighter band under its lower half.
  ['text', 'markBand', TEXT],
  // The next speaking goal's card on the path and on Today (ADR 0036): a pale highlighter yellow.
  ['onMarkSoft', 'markSoft', TEXT],
  ['text', 'markSoft', TEXT],
  ['textSecondary', 'markSoft', TEXT],
];

describe.each([
  ['light', light],
  ['dark', dark],
] as Array<[string, Colors]>)('%s colour pairs', (_name, colors) => {
  it.each(PAIRS)('%s on %s ≥ %d', (fg, bg, min) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });
});

// Every unit accent must hold every pair in both schemes (a unit colour is laid over the whole screen).
describe.each(
  (Object.keys(accents) as AccentName[]).flatMap((a) => [
    [`${a} light`, withAccent(light, a, 'light')],
    [`${a} dark`, withAccent(dark, a, 'dark')],
  ]) as Array<[string, Colors]>,
)('accent %s', (_name, colors) => {
  it.each(PAIRS)('%s on %s ≥ %d', (fg, bg, min) => {
    expect(contrast(colors[fg], colors[bg])).toBeGreaterThanOrEqual(min);
  });
});

describe('accentForUnit()', () => {
  it('gives reading units ink and rotates the course units', () => {
    expect(accentForUnit('r01')).toBe('ink');
    expect(accentForUnit('u00')).toBe('lapis');
    expect(accentForUnit('u01')).toBe('sea');
    expect(accentForUnit('u02')).toBe('plum');
    expect(accentForUnit('u03')).toBe('olive');
    expect(accentForUnit('u04')).toBe('lapis');
    expect(accentForUnit(undefined)).toBe('lapis');
    expect(accentForUnit('weird')).toBe('lapis');
    expect(accentForUnit('u03.l2')).toBe('olive');
    expect(accentForUnit('checkpoint.u02')).toBe('plum');
    expect(accentForUnit('unittest.u01')).toBe('sea');
    expect(accentForUnit('r02.l1')).toBe('ink');
    expect(accentForUnit('review.2026-11-05')).toBe('lapis');
  });
});

describe('contrast()', () => {
  it('matches the WCAG reference values', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
    expect(contrast('#777777', '#FFFFFF')).toBeCloseTo(4.48, 2);
  });
});
