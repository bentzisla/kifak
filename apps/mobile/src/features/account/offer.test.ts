import { describe, expect, it } from 'vitest';

import { initialsOf, TONE_COUNT, toneIndex } from './avatar';
import { shouldOfferSaveProgress, type OfferFacts } from './offer';

const facts = (over: Partial<OfferFacts> = {}): OfferFacts => ({
  lessonId: 'u01.l1',
  isReview: false,
  isCheckpoint: false,
  status: 'signed-out',
  accountInitialized: true,
  seen: false,
  completedLessons: 1,
  ...over,
});

describe('shouldOfferSaveProgress', () => {
  it('offers once: after the first completed lesson of a guest on a build with accounts', () => {
    expect(shouldOfferSaveProgress(facts())).toBe(true);
  });

  it('never in a build without accounts, when signed in, expired, or while signing in', () => {
    for (const status of ['unavailable', 'signed-in', 'expired', 'signing-in']) expect(shouldOfferSaveProgress(facts({ status })), status).toBe(false);
  });

  it('not before the account state is known, and not when the flag is set or still being read', () => {
    expect(shouldOfferSaveProgress(facts({ accountInitialized: false }))).toBe(false);
    expect(shouldOfferSaveProgress(facts({ seen: true }))).toBe(false);
    expect(shouldOfferSaveProgress(facts({ seen: undefined }))).toBe(false);
  });

  it('not after reviews or checkpoints, and not for an existing install with several lessons done', () => {
    expect(shouldOfferSaveProgress(facts({ isReview: true }))).toBe(false);
    expect(shouldOfferSaveProgress(facts({ isCheckpoint: true }))).toBe(false);
    expect(shouldOfferSaveProgress(facts({ lessonId: undefined }))).toBe(false);
    expect(shouldOfferSaveProgress(facts({ completedLessons: 2 }))).toBe(false);
  });
});

describe('avatar helpers', () => {
  it('uses the first letter of the first word, Hebrew or Latin', () => {
    expect(initialsOf('דנה לוי')).toBe('ד');
    expect(initialsOf('  dana levi')).toBe('D');
    expect(initialsOf('😀 smile')).toBe('😀');
    expect(initialsOf('')).toBe('?');
    expect(initialsOf('   ')).toBe('?');
  });

  it('gives a person the same tone every time, spread over all tones', () => {
    expect(toneIndex('user-1')).toBe(toneIndex('user-1'));
    const seen = new Set<number>();
    for (let i = 0; i < 60; i++) {
      const t = toneIndex(`user-${i}`);
      expect(t).toBeGreaterThanOrEqual(0);
      expect(t).toBeLessThan(TONE_COUNT);
      seen.add(t);
    }
    expect(seen.size).toBe(TONE_COUNT);
  });
});
