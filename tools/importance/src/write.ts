/**
 * Minimal text edits of lexicon YAML: an `importance: N` line right after each item's `kind:` line.
 * The files are never parsed and re-serialized, so the diff is one line per item. Running it twice
 * changes nothing. Existing `importance:` lines (hand-curated tiers) are kept unless `force` is set.
 */

export interface ApplyResult {
  text: string;
  /** Item ids found in the file, in order. */
  seen: string[];
  /** Ids whose importance line was inserted or changed. */
  changed: string[];
  /** Ids that already had a different `importance` line and were left alone (not `force`). */
  kept: string[];
}

export interface ApplyOptions {
  /** Overwrite an existing `importance:` line with the drafted tier. Default: only fill items that have none. */
  force?: boolean;
}

const ITEM_START = /^(\s*)- id:\s*['"]?([^'"\s#]+)['"]?\s*(?:#.*)?$/;

export function applyImportance(text: string, tiers: ReadonlyMap<string, number>, options: ApplyOptions = {}): ApplyResult {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(eol);
  const out: string[] = [];
  const seen: string[] = [];
  const changed: string[] = [];
  const kept: string[] = [];

  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    const start = ITEM_START.exec(line);
    if (!start) {
      out.push(line);
      i++;
      continue;
    }
    const id = start[2]!;
    const itemIndent = start[1]!.length;
    const keyIndent = ' '.repeat(itemIndent + 2);
    // The item runs until the next line indented at most as far as its dash (next item, next key, comment at column 0).
    let end = i + 1;
    while (end < lines.length && (lines[end]!.trim() === '' || lines[end]!.length - lines[end]!.trimStart().length > itemIndent)) end++;
    const block = lines.slice(i, end);
    seen.push(id);

    const tier = tiers.get(id);
    if (tier !== undefined) {
      const wanted = `${keyIndent}importance: ${tier}`;
      const kindAt = block.findIndex((l, j) => j > 0 && l.startsWith(`${keyIndent}kind:`));
      if (kindAt < 0) throw new Error(`item ${id}: no "kind:" line at indent ${keyIndent.length}`);
      const existing = block.findIndex((l, j) => j > 0 && l.startsWith(`${keyIndent}importance:`));
      if (existing >= 0) {
        if (block[existing] !== wanted) {
          if (options.force) {
            block[existing] = wanted;
            changed.push(id);
          } else {
            kept.push(id);
          }
        }
      } else {
        block.splice(kindAt + 1, 0, wanted);
        changed.push(id);
      }
    }
    out.push(...block);
    i = end;
  }
  return { text: out.join(eol), seen, changed, kept };
}
