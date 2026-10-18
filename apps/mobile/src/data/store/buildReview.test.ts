import { isReviewableItem, newCard, review, type CardJson, type PathStep } from '@app/core';
import { describe, expect, it, vi } from 'vitest';

vi.mock('expo-localization', () => ({ getCalendars: () => [{ timeZone: 'UTC' }] }));

import { buildPath, lexicon } from '../content';
import { buildReview } from './buildReview';

/*
 * ADR 0017 §7: a review of an item the learner knows well (stability >= 7 days) asks it aloud from the Hebrew
 * (`say_he_to_ar`), unless the mic is off, when it stays the typed transliteration.
 */

const steps: PathStep[] = buildPath(false);
const t0 = new Date('2026-05-01T08:00:00Z');
/** No lesson has been played, so no authored exercise exists: every item is reviewed by a generated exercise. */
const nothingPlayed = { steps, path: { nextIndex: 0 } as never, lessonProgress: {} };
const strong = (): CardJson => ({ ...review(newCard(t0), 'good', t0), stability: 30 });
const items = Object.values(lexicon)
  .filter((i) => isReviewableItem(i))
  .slice(0, 4)
  .map((i) => i.id);
const cards = Object.fromEntries(items.map((id) => [id, strong()]));
const kindsOf = (state: Parameters<typeof buildReview>[0]) => buildReview(state, cards, items, t0).exercises.map((e) => e.kind);

describe('buildReview and the speaking pref', () => {
  it('asks strong items aloud when the state has no prefs (speaking allowed)', () => {
    const kinds = kindsOf(nothingPlayed);
    expect(kinds).toHaveLength(items.length);
    expect(new Set(kinds)).toEqual(new Set(['say_he_to_ar']));
  });

  it('asks them aloud with the mic on', () => {
    expect(new Set(kindsOf({ ...nothingPlayed, prefs: { micOn: true } }))).toEqual(new Set(['say_he_to_ar']));
  });

  it('types the Arabic from the Hebrew (type_ar) when the mic is off', () => {
    expect(new Set(kindsOf({ ...nothingPlayed, prefs: { micOn: false } }))).toEqual(new Set(['type_ar']));
  });
});
