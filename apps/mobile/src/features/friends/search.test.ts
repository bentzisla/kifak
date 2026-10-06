import { describe, expect, it } from 'vitest';

import { copy } from './copy';
import { SEARCH_EXACT_FROM, SEARCH_PREFIX_FROM, searchKindOf, searchQueryOf } from './search';

describe('searchKindOf: what the server does at each length (F8)', () => {
  it('sends nothing under 3 characters, looks up the exact handle at 3 and 4, and lists prefixes from 5', () => {
    expect([SEARCH_EXACT_FROM, SEARCH_PREFIX_FROM]).toEqual([3, 5]);
    expect(searchKindOf('')).toBe('short');
    expect(searchKindOf('da')).toBe('short');
    expect(searchKindOf('dan')).toBe('exact');
    expect(searchKindOf('dana')).toBe('exact');
    expect(searchKindOf('dana_')).toBe('prefix');
    expect(searchKindOf('dana_k_levi')).toBe('prefix');
    // Hebrew handles count by letters, like the server's.
    expect(searchKindOf('דנה')).toBe('exact');
    expect(searchKindOf('דנהכ')).toBe('exact');
    expect(searchKindOf('דנהכה')).toBe('prefix');
  });
});

describe('searchQueryOf', () => {
  it('trims and drops a leading @, like the server', () => {
    expect(searchQueryOf('  @dana_k ')).toBe('dana_k');
    expect(searchQueryOf('@@dana')).toBe('dana');
    expect(searchQueryOf('dana@k')).toBe('dana@k');
    expect(searchQueryOf('@')).toBe('');
    expect(searchKindOf(searchQueryOf('@da'))).toBe('short'); // the @ is not one of the 3 characters
    expect(searchKindOf(searchQueryOf(' @dan '))).toBe('exact');
  });
});

describe('the search copy says what the search does', () => {
  it('tells a short query what to type, a 3 or 4 character one that only an exact handle is found, and has an empty state for each', () => {
    expect(copy.add.hint).toContain('3');
    expect(copy.add.hintExact).toContain('3 או 4');
    expect(copy.add.hintExact).toContain('5');
    expect(copy.add.emptyExact).toContain('3 או 4');
    expect(copy.add.empty).not.toContain('3 או 4'); // a 5+ character search is not "exact only"
    expect(copy.add.emptyExact).not.toBe(copy.add.empty);
  });
});
