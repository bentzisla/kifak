import { describe, expect, it } from 'vitest';

import { FEEDBACK_BODY_MAX, feedbackBodyMaxHeight } from './feedbackLayout';

describe('feedbackBodyMaxHeight', () => {
  it('leaves most of a small phone to the exercise and its revealed translation', () => {
    expect(feedbackBodyMaxHeight(640)).toBe(192);
  });
  it('never exceeds the old fixed cap, and falls back to it on a bad size', () => {
    expect(feedbackBodyMaxHeight(1400)).toBe(FEEDBACK_BODY_MAX);
    expect(feedbackBodyMaxHeight(0)).toBe(FEEDBACK_BODY_MAX);
    expect(feedbackBodyMaxHeight(NaN)).toBe(FEEDBACK_BODY_MAX);
  });
});
