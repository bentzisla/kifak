import { describe, expect, it } from 'vitest';

import { completeDestination, levelEndOf } from './destination';

/*
 * Regression: every finished review went to the Practice tab, including the section refresh that the Learn screen's
 * Continue had started, so finishing it "jumped to the review screen instead of the learning screen".
 */
describe('completeDestination', () => {
  const practice = { kind: 'practice' } as const;
  const refresh = { kind: 'sectionRefresh', sectionId: 1, stepId: 'checkpoint:u08' } as const;

  it('a lesson or checkpoint returns to Learn, whatever review was started before', () => {
    expect(completeDestination({ isReview: false, reviewOrigin: practice, offerSave: false })).toBe('/learn');
    expect(completeDestination({ isReview: false, reviewOrigin: refresh, offerSave: false })).toBe('/learn');
  });
  it('a review returns to Today too: the smart review now starts from Today, like the section refresh and a targeted review', () => {
    expect(completeDestination({ isReview: true, reviewOrigin: practice, offerSave: false })).toBe('/learn');
    expect(completeDestination({ isReview: true, reviewOrigin: refresh, offerSave: false })).toBe('/learn');
    expect(completeDestination({ isReview: true, reviewOrigin: { kind: 'learn' }, offerSave: false })).toBe('/learn');
  });
  it('the "save your progress" offer comes first', () => {
    expect(completeDestination({ isReview: false, reviewOrigin: practice, offerSave: true })).toBe('/account?from=first-lesson');
    expect(completeDestination({ isReview: true, reviewOrigin: refresh, offerSave: true })).toBe('/account?from=first-lesson');
  });
  it('after the session that closed a level, its level end comes first, after the save offer (ADR 0036 §7)', () => {
    expect(completeDestination({ isReview: false, reviewOrigin: practice, offerSave: false, levelEnd: 'A2' })).toBe('/level-end/A2');
    expect(completeDestination({ isReview: false, reviewOrigin: practice, offerSave: true, levelEnd: 'A2' })).toBe('/account?from=first-lesson');
  });
});

describe('levelEndOf (ADR 0036 §7)', () => {
  it('is the level the session closed, once per device', () => {
    expect(levelEndOf('A2', [])).toBe('A2');
    expect(levelEndOf('A2', ['A1', 'A2'])).toBeUndefined();
    expect(levelEndOf(undefined, [])).toBeUndefined();
  });
});
