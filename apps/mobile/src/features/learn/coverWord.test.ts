import { describe, expect, it } from 'vitest';

import { coverWord } from './coverWord';

describe('coverWord', () => {
  it('keeps a first item that is one word', () => {
    expect(coverWord(['مرحبا', 'شو الوضع؟'])).toBe('مرحبا');
  });
  it('skips a phrase for the first single word', () => {
    expect(coverWord(['شو الوضع؟', 'تمام'])).toBe('تمام');
  });
  it('shows the first form of a two-form item', () => {
    expect(coverWord(['فاهم / فاهمة'])).toBe('فاهم');
  });
  it('falls back to the first item when every item is a phrase', () => {
    expect(coverWord(['شو الوضع؟', 'كل شي تمام'])).toBe('شو الوضع؟');
  });
  it('has nothing to show for a unit without items', () => {
    expect(coverWord([])).toBeUndefined();
  });
});
