import { normalizeArabic } from '@app/core';

/** One place of a missed tile sentence shown again: a tile that stays, or `null`, an empty place where a word is missing. */
export type RetryTile = {
  text: string;
  /** The tile does not belong here: it is marked. */
  wrong: boolean;
  /** Taking a marked tile out leaves its place open (another word belongs there); false: it is one word too many. */
  leavesGap: boolean;
} | null;

/**
 * A missed tile sentence as it is shown again (Ben, 2026-12-27; a learner's report: one wrong tile cleared the whole
 * sentence). The longest run of tiles that are right in their order stays; between them, every other tile is marked, and a
 * place is left open for each word the learner has too few of.
 */
export function retryTiles(placed: readonly string[], answer: readonly string[]): RetryTile[] {
  const p = placed.map(normalizeArabic);
  const a = answer.map(normalizeArabic);
  // lcs[i][j]: how many tiles of p[i..] are right against a[j..].
  const lcs = Array.from({ length: p.length + 1 }, () => new Array<number>(a.length + 1).fill(0));
  for (let i = p.length - 1; i >= 0; i--) {
    for (let j = a.length - 1; j >= 0; j--) {
      lcs[i]![j] = p[i] === a[j] ? lcs[i + 1]![j + 1]! + 1 : Math.max(lcs[i + 1]![j]!, lcs[i]![j + 1]!);
    }
  }
  const out: RetryTile[] = [];
  let extra: string[] = [];
  let missing = 0;
  const flush = () => {
    extra.forEach((text, k) => out.push({ text, wrong: true, leavesGap: k < missing }));
    for (let k = extra.length; k < missing; k++) out.push(null);
    extra = [];
    missing = 0;
  };
  let i = 0;
  let j = 0;
  while (i < p.length || j < a.length) {
    if (i < p.length && j < a.length && p[i] === a[j]) {
      flush();
      out.push({ text: placed[i]!, wrong: false, leavesGap: false });
      i++;
      j++;
    } else if (j >= a.length || (i < p.length && lcs[i + 1]![j]! >= lcs[i]![j + 1]!)) extra.push(placed[i++]!);
    else {
      missing++;
      j++;
    }
  }
  flush();
  return out;
}

/** The line over a missed tile sentence. */
export function retryTilesNote(tiles: readonly RetryTile[]): string {
  const wrong = tiles.filter((t) => t?.wrong).length;
  if (wrong === 1) return 'לא בדיוק. המילה המסומנת לא מתאימה כאן';
  if (wrong > 1) return 'לא בדיוק. המילים המסומנות לא מתאימות כאן';
  return tiles.filter((t) => t === null).length > 1 ? 'לא בדיוק. חסרות מילים במקומות הריקים' : 'לא בדיוק. חסרה מילה במקום הריק';
}
