import { describe, expect, it } from 'vitest';

import { backChipLabel, explanationToRemember, showBackChip } from './explanation';

describe('explanationToRemember', () => {
  it('is true for the three ungraded card kinds only', () => {
    expect(explanationToRemember('tip_card')).toBe(true);
    expect(explanationToRemember('grammar_tip')).toBe(true);
    expect(explanationToRemember('intro_card')).toBe(true);
    expect(explanationToRemember('type_ar')).toBe(false);
    expect(explanationToRemember('dialogue')).toBe(false);
    expect(explanationToRemember('match_pairs')).toBe(false);
  });
});

describe('showBackChip', () => {
  it('shows only on the cursor right after the card', () => {
    expect(showBackChip(4, 3)).toBe(true);
    expect(showBackChip(3, 3)).toBe(false);
    expect(showBackChip(5, 3)).toBe(false);
    expect(showBackChip(1, 0)).toBe(true);
  });
  it('never shows without a remembered card', () => {
    expect(showBackChip(0, undefined)).toBe(false);
    expect(showBackChip(1, undefined)).toBe(false);
  });
});

describe('backChipLabel', () => {
  it('says card for intro cards and explanation otherwise, with no back arrow', () => {
    expect(backChipLabel('intro_card')).toBe('הכרטיס הקודם');
    expect(backChipLabel('tip_card')).toBe('ההסבר הקודם');
    expect(backChipLabel('grammar_tip')).toBe('ההסבר הקודם');
    expect(backChipLabel('intro_card')).not.toContain('↩');
    expect(backChipLabel('tip_card')).not.toContain('↩');
  });
});
