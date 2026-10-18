import { REMEDY_AUTHORED_INDEX } from '@app/core';
import { describe, expect, it } from 'vitest';

import { cardRefOf, explainRefOf, parseRemedyKey } from './cardRef';

describe('parseRemedyKey', () => {
  it('reads a card key and an explain key', () => {
    expect(parseRemedyKey('u05.l2#3')).toEqual({ lessonId: 'u05.l2', index: 3 });
    expect(parseRemedyKey('u05.l2#3#explain')).toEqual({ lessonId: 'u05.l2', index: 3, explain: true });
  });
  it('rejects anything else', () => {
    for (const bad of ['', 'u05.l2', 'u05.l2#x', 'u05.l2#3#other', 'u05.l2#3#explain#1', '#3']) expect(parseRemedyKey(bad)).toBeUndefined();
  });
});

describe('cardRefOf', () => {
  it('is the exercise itself in an authored lesson slot', () => {
    expect(cardRefOf({ authoredIndex: 2 }, 'u05.l1')).toEqual({ lessonId: 'u05.l1', index: 2 });
    expect(explainRefOf({ authoredIndex: 2 }, 'u05.l1')).toEqual({ lessonId: 'u05.l1', index: 2, explain: true });
  });
  it('is the other lesson\'s card in the remedy slot', () => {
    const slot = { authoredIndex: REMEDY_AUTHORED_INDEX, remedy: { key: 'u03.l2#1', lessonId: 'u03.l2' } };
    expect(cardRefOf(slot, 'u05.l1')).toEqual({ lessonId: 'u03.l2', index: 1 });
    const explain = { authoredIndex: REMEDY_AUTHORED_INDEX, remedy: { key: 'u03.l2#4#explain', lessonId: 'u03.l2' } };
    expect(cardRefOf(explain, 'u05.l1')).toEqual({ lessonId: 'u03.l2', index: 4, explain: true });
    expect(explainRefOf(slot, 'u05.l1')).toBeUndefined();
  });
  it('is none for a warm-up, a review or no slot', () => {
    expect(cardRefOf({ authoredIndex: -1 }, 'u05.l1')).toBeUndefined();
    expect(cardRefOf({ authoredIndex: 2 }, 'review.2026-10-18')).toBeUndefined();
    expect(cardRefOf(undefined, 'u05.l1')).toBeUndefined();
  });
});
