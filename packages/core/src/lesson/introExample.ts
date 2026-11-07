import type { ArText, Exercise, Gender, LexiconItem } from '@app/content-schema';
import { heG } from '../text/gendered';
import { arabicTokenSpans, lexiconItemForms } from '../text/word-gloss';
import { resolveGender } from '../engine/answers';

/** A sentence of the lesson that uses the item an intro card introduces, for the card's "במשפט" box. */
export interface IntroExample {
  /** The sentence as authored (gender forms kept, so the app resolves and plays it like any line). */
  text: ArText;
  /** Its Hebrew meaning, gender markup resolved. */
  he: string;
  /** The character range of the item inside the sentence's `gender` form (`[start, end)`), to mark it. */
  mark: [number, number];
}

/**
 * The shortest sentence of `exercises` that uses `item` and says more than the item itself, with its Hebrew meaning
 * (the 2026-11 mockup's new-word card, docs/plans/2026-11-redesign.md). Only exercises that pair a whole Arabic sentence
 * with its Hebrew are read (`tile_build`, `tile_build_he`), so no Arabic or Hebrew is made up here. None for a grammar item.
 */
export function introExample(exercises: readonly Exercise[], item: LexiconItem, gender: Gender): IntroExample | undefined {
  if (item.kind === 'grammar') return undefined;
  const forms = lexiconItemForms(item, gender).map((f) => arabicTokenSpans(f.ar).map((t) => t.token)).filter((t) => t.length > 0);
  let best: (IntroExample & { size: number }) | undefined;
  for (const ex of exercises) {
    const pair = ex.kind === 'tile_build' ? { text: ex.answer, he: ex.promptHe } : ex.kind === 'tile_build_he' ? { text: ex.prompt, he: ex.answerHe } : undefined;
    if (!pair) continue;
    const ar = resolveGender(pair.text, gender).ar;
    const spans = arabicTokenSpans(ar);
    for (const form of forms) {
      if (spans.length <= form.length) continue;
      const at = spans.findIndex((_, i) => form.every((tok, j) => spans[i + j]?.token === tok));
      if (at < 0) continue;
      if (!best || spans.length < best.size) {
        best = { text: pair.text, he: heG(pair.he, gender).trim(), mark: [spans[at]!.start, spans[at + form.length - 1]!.end], size: spans.length };
      }
      break;
    }
  }
  if (!best) return undefined;
  const { size: _size, ...out } = best;
  return out;
}
