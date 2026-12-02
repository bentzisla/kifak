import { MERGED_ITEMS, newCard } from '@app/core';
import { describe, expect, it } from 'vitest';

import { lexicon } from './content';
import { reviewStatesOf } from './reviewable';

describe('merged items (MERGED_ITEMS, bug hunt 2026-11-29)', () => {
  it('each old id is gone from the lexicon and its target is in it', () => {
    for (const [from, to] of Object.entries(MERGED_ITEMS)) {
      expect(Object.hasOwn(lexicon, from), from).toBe(false);
      expect(Object.hasOwn(lexicon, to), to).toBe(true);
    }
  });

  it('an old card of a merged id is never due: no review can test it', () => {
    const card = newCard(new Date('2026-11-01T08:00:00.000Z'));
    const ids = reviewStatesOf({ 'w.daght': card, 'w.daghet': card, 'w.unknown': card }).map((s) => s.itemId);
    expect(ids).toEqual(['w.daghet', 'w.unknown']);
  });
});
