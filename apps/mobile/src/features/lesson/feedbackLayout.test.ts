import { describe, expect, it } from 'vitest';

import { answerCardLabel, FEEDBACK_BODY_MAX, feedbackBodyMaxHeight } from './feedbackLayout';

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

describe('answerCardLabel', () => {
  it('shows the answer after a wrong answer, and after an almost one without diff cards', () => {
    expect(answerCardLabel({ kind: 'type_ar', verdict: 'wrong' })).toBe('התשובה הנכונה');
    expect(answerCardLabel({ kind: 'type_ar', verdict: 'almost', answerKind: 'typed' })).toBeNull();
    expect(answerCardLabel({ kind: 'speak', verdict: 'almost', answerKind: 'stt' })).toBe('התשובה הנכונה');
  });
  it('D4: always shows the model answer after a correct speak_respond', () => {
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', answerKind: 'self', expectedCount: 1 })).toBe('התשובה הנכונה');
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', answerKind: 'self', expectedCount: 3 })).toBe('תשובה אפשרית');
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', answerKind: 'stt', expectedCount: 3, matched: 1 })).toBe('התשובה הנכונה');
    expect(answerCardLabel({ kind: 'speak_respond', verdict: 'correct', skipped: true })).toBeNull();
  });
  it('shows nothing for other correct answers, match_pairs or a dialogue', () => {
    expect(answerCardLabel({ kind: 'type_ar', verdict: 'correct' })).toBeNull();
    expect(answerCardLabel({ kind: 'match_pairs', verdict: 'wrong' })).toBeNull();
    expect(answerCardLabel({ kind: 'dialogue', verdict: 'wrong' })).toBeNull();
  });
});
