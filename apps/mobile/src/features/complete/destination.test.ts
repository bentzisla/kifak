import { describe, expect, it } from 'vitest';

import { completeDestination } from './destination';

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
  it('a review returns to where it was started from: Practice for the smart review, Learn for the section refresh and a targeted review', () => {
    expect(completeDestination({ isReview: true, reviewOrigin: practice, offerSave: false })).toBe('/practice');
    expect(completeDestination({ isReview: true, reviewOrigin: refresh, offerSave: false })).toBe('/learn');
    expect(completeDestination({ isReview: true, reviewOrigin: { kind: 'learn' }, offerSave: false })).toBe('/learn');
  });
  it('the "save your progress" offer comes first', () => {
    expect(completeDestination({ isReview: false, reviewOrigin: practice, offerSave: true })).toBe('/account?from=first-lesson');
    expect(completeDestination({ isReview: true, reviewOrigin: refresh, offerSave: true })).toBe('/account?from=first-lesson');
  });
});
