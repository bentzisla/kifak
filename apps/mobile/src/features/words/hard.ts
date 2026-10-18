import type { HardItems } from '@app/core';

import { filterWords } from './filter';
import type { WordRow } from './learned';

/** One row of the "קשות לך" view (ADR 0018 §3): a leech on its own, or two items the learner keeps mixing up. */
export type HardEntry = { kind: 'leech'; key: string; row: WordRow } | { kind: 'pair'; key: string; a: WordRow; b: WordRow };

/**
 * `hardItems` (core) joined with the learned-words rows. Pairs come first (they are the more specific signal), each as one
 * entry; an item the words list does not show (a grammar item, a word whose Hebrew or Arabic is missing) is left out, and
 * a pair loses its entry when either side is missing.
 */
export function hardEntries(hard: HardItems, rows: readonly WordRow[]): HardEntry[] {
  const byId = new Map(rows.map((r) => [r.id, r] as const));
  const pairs = hard.pairs.flatMap((p): HardEntry[] => {
    const a = byId.get(p.a);
    const b = byId.get(p.b);
    return a && b ? [{ kind: 'pair', key: `pair-${p.a}-${p.b}`, a, b }] : [];
  });
  const leeches = hard.leeches.flatMap((id): HardEntry[] => {
    const row = byId.get(id);
    return row ? [{ kind: 'leech', key: `leech-${id}`, row }] : [];
  });
  return [...pairs, ...leeches];
}

/** The search box over the hard view: a pair stays when either of its two items matches. */
export function filterHardEntries(entries: readonly HardEntry[], query: string): HardEntry[] {
  return entries.filter((e) => filterWords(e.kind === 'leech' ? [e.row] : [e.a, e.b], query).length > 0);
}
