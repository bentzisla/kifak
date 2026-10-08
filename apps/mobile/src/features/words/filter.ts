/** Arabic harakat (U+064B–U+065F), the dagger alef (U+0670) and tatweel (U+0640). */
const ARABIC_MARKS = /[ً-ٰٟـ]/g;
/** Hebrew points and cantillation marks (U+0591–U+05C7), so niqqud never decides a match. */
const HEBREW_MARKS = /[֑-ׇ]/g;

export const stripArabicMarks = (s: string) => s.replace(ARABIC_MARKS, '');

/** Geresh (U+05F3, as in ג׳) and the ASCII apostrophe are the same letter mark for a learner typing on a phone. */
const GERESH = /[׳'’]/g;

const fold = (s: string) => stripArabicMarks(s).replace(HEBREW_MARKS, '').replace(GERESH, '').toLowerCase().trim();

type Searchable = { he: string; ar: string; heTranslit: string };

/** Rows whose Hebrew, Arabic (without harakat) or transliteration contains the query. An empty query keeps all. */
export function filterWords<T extends Searchable>(rows: readonly T[], query: string): T[] {
  const q = fold(query);
  if (!q) return [...rows];
  return rows.filter((row) => [row.he, row.ar, row.heTranslit].some((field) => fold(field).includes(q)));
}
