/**
 * The `words` of content/reference/level-vocab.yaml (ADR 0022), read without a YAML dependency: every row is a
 * one-line flow mapping (`- { level: A1, ar: أنا, he: אני, items: [w.ana] }`), which the validator keeps true. A row in
 * any other shape is an error here, so a reformatted file cannot silently drop levels.
 */

export interface LevelWord {
  level: string;
  /** The lexicon items that teach the word; absent for `plan` / `catchUp` rows. */
  items?: string[];
}

const ROW = /^\s*-\s*\{(.*)\}\s*(?:#.*)?$/;
const LEVEL = /^\s*level:\s*([^,\s}]+)/;
const ITEMS = /(?:^|,)\s*items:\s*\[([^\]]*)\]/;

export function parseLevelWords(text: string): LevelWord[] {
  const out: LevelWord[] = [];
  let inWords = false;
  text.split(/\r?\n/).forEach((line, i) => {
    if (/^\S/.test(line)) {
      inWords = /^words:\s*(?:#.*)?$/.test(line);
      return;
    }
    if (!inWords || /^\s*(?:#.*)?$/.test(line)) return;
    const row = ROW.exec(line);
    const level = row && LEVEL.exec(row[1]!);
    if (!row || !level) throw new Error(`level-vocab line ${i + 1}: expected a one-line row "- { level: …, ar: …, … }"`);
    const items = ITEMS.exec(row[1]!);
    out.push({
      level: level[1]!,
      ...(items ? { items: items[1]!.split(',').map((s) => s.trim()).filter(Boolean) } : {}),
    });
  });
  return out;
}
