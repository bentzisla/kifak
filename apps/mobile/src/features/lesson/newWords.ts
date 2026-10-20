import type { ArText, LexiconItem } from '@app/content-schema';
import { normalizeArabic } from '@app/core';

/**
 * The words a lesson teaches (its `newItems`), as normalized Arabic words, so a word in any sentence of that lesson
 * can be drawn in the "new word" colour (Ben, 2026-10-19). Every form counts: the plain and vocalized spelling and
 * both gendered forms. Matching is per word, the same token path the word glosses use (`GlossWord`).
 */
export function newWordKeys(items: readonly Pick<LexiconItem, 'text'>[]): Set<string> {
  const keys = new Set<string>();
  const add = (s: string | undefined) => {
    if (!s) return;
    for (const w of normalizeArabic(s).split(' ')) if (w) keys.add(w);
  };
  const addText = (t: ArText) => {
    add(t.ar);
    add(t.arVocalized);
    add(t.byGender?.m?.ar);
    add(t.byGender?.f?.ar);
  };
  for (const item of items) addText(item.text);
  return keys;
}

/** True when the shown word (as split for glosses) is one of the lesson's new words. */
export function isNewWord(keys: ReadonlySet<string>, token: string): boolean {
  if (keys.size === 0) return false;
  const key = normalizeArabic(token);
  return key !== '' && keys.has(key);
}
