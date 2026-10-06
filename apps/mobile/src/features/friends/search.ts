/*
 * What a search of the Add Friend screen means at each length (backend/api/README.md, security review F8). Pure.
 *
 * The server looks a handle up exactly from 3 characters and lists handles that START with the text only from 5, so a
 * short probe cannot list everybody called "dana...". The screen says so instead of letting a 3 or 4 letter search that
 * finds nobody look like a broken search.
 */

/** Characters from which the server looks up an exact handle (under it the server answers 400, so the screen sends nothing). */
export const SEARCH_EXACT_FROM = 3;
/** Characters from which the server also lists handles that start with the text. */
export const SEARCH_PREFIX_FROM = 5;

export type SearchKind =
  /** Too short to search: nothing is sent. */
  | 'short'
  /** 3 or 4 characters: only the person whose handle is exactly this. */
  | 'exact'
  /** 5 characters or more: the exact handle first, then handles that start with it. */
  | 'prefix';

/** The kind of search for text as the screen sends it (trimmed, without a leading `@`). */
export function searchKindOf(query: string): SearchKind {
  if (query.length < SEARCH_EXACT_FROM) return 'short';
  return query.length < SEARCH_PREFIX_FROM ? 'exact' : 'prefix';
}

/** The text of a search as it is sent: trimmed, a leading `@` (or several) dropped, as the server does too. */
export const searchQueryOf = (text: string): string => text.trim().replace(/^@+/, '');
