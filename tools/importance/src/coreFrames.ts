import type { LexiconItem } from '@app/content-schema';
import { allForms, normalizeArabic } from '@app/core';

/**
 * The "core frames" of docs/07-syllabus.md §5 for Sections 0-2: the Arabic phrases in the
 * "מסגרות / צ'אנקים" column of the Section tables. They are matched to lexicon frames and chunks
 * by normalized Arabic equality (never by fuzzy matching), so a match is reliable and a miss only
 * means the syllabus example was reworded in the lexicon.
 */

const ARABIC = /[؀-ۿ]/;

/** Backtick spans of the frames column in the rows of the Section tables up to `maxSection`, split into phrases. */
export function extractCoreFramePhrases(markdown: string, maxSection = 2): string[] {
  const phrases: string[] = [];
  let section = -1;
  let frameCol = -1;
  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^#{2,4}\s+Section\s+(\d+)/.exec(line);
    if (heading) {
      section = Number(heading[1]);
      frameCol = -1;
      continue;
    }
    if (/^#{1,4}\s/.test(line)) {
      section = -1; // any other heading ends the Section tables
      continue;
    }
    if (section < 0 || section > maxSection || !line.startsWith('|')) continue;
    const cells = line.split('|').slice(1, -1).map((c) => c.trim());
    if (cells[0] === '#') {
      frameCol = cells.findIndex((c) => c.includes('מסגרות'));
      continue;
    }
    if (frameCol < 0 || !/^U\d+$/.test(cells[0] ?? '')) continue;
    for (const span of (cells[frameCol] ?? '').matchAll(/`([^`]+)`/g)) {
      const text = span[1] ?? '';
      if (!ARABIC.test(text)) continue;
      for (const piece of text.split(/[,،]/)) {
        const phrase = piece.trim();
        if (!phrase) continue;
        phrases.push(phrase);
        // "آكل/أشرب": each alternative is a phrase of its own as well.
        if (phrase.includes('/')) for (const alt of phrase.split('/')) if (alt.trim()) phrases.push(alt.trim());
      }
    }
  }
  return [...new Set(phrases)];
}

const keyOf = (s: string) => normalizeArabic(s);

export interface CoreFrameMatch {
  /** Frame/chunk ids that equal a syllabus phrase. */
  ids: Set<string>;
  /** Syllabus phrases that matched no frame or chunk (for the report). */
  unmatched: string[];
}

export function matchCoreFrames(phrases: readonly string[], lexicon: Record<string, LexiconItem>): CoreFrameMatch {
  const wanted = new Map<string, string[]>();
  for (const p of phrases) {
    const k = keyOf(p);
    if (k) wanted.set(k, [...(wanted.get(k) ?? []), p]);
  }
  const ids = new Set<string>();
  const matchedKeys = new Set<string>();
  for (const item of Object.values(lexicon)) {
    if (item.kind !== 'frame' && item.kind !== 'chunk') continue;
    for (const form of allForms(item.text)) {
      for (const alt of [form.ar, ...form.ar.split('/')]) {
        const k = keyOf(alt);
        if (k && wanted.has(k)) {
          ids.add(item.id);
          matchedKeys.add(k);
        }
      }
    }
  }
  const unmatched = phrases.filter((p) => !matchedKeys.has(keyOf(p)));
  return { ids, unmatched };
}
