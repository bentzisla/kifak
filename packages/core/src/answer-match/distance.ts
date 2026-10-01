/** Edit distance and character diff, both over Unicode code points. */

export interface DiffSegment {
  type: 'same' | 'added' | 'removed';
  text: string;
}

export function levenshtein(a: readonly string[] | string, b: readonly string[] | string): number {
  const x = typeof a === 'string' ? Array.from(a) : a;
  const y = typeof b === 'string' ? Array.from(b) : b;
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const cur = [i];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      cur[j] = Math.min((prev[j] ?? 0) + 1, (cur[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + cost);
    }
    prev = cur;
  }
  return prev[y.length] ?? 0;
}

function lcsTable(x: string[], y: string[]): number[][] {
  const t = Array.from({ length: x.length + 1 }, () => new Array<number>(y.length + 1).fill(0));
  for (let i = x.length - 1; i >= 0; i--) {
    for (let j = y.length - 1; j >= 0; j--) {
      t[i]![j] =
        x[i] === y[j] ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
    }
  }
  return t;
}

function push(out: DiffSegment[], type: DiffSegment['type'], ch: string): void {
  const last = out[out.length - 1];
  if (last && last.type === type) last.text += ch;
  else out.push({ type, text: ch });
}

/** Diff from `a` (what the user typed) to `b` (the correct text): 'removed' is only in a, 'added' only in b. */
export function diffChars(a: string, b: string): DiffSegment[] {
  const x = Array.from(a);
  const y = Array.from(b);
  const t = lcsTable(x, y);
  const out: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < x.length || j < y.length) {
    if (i < x.length && j < y.length && x[i] === y[j]) {
      push(out, 'same', x[i]!);
      i++;
      j++;
    } else if (j < y.length && (i === x.length || t[i]![j + 1]! >= t[i + 1]![j]!)) {
      push(out, 'added', y[j]!);
      j++;
    } else {
      push(out, 'removed', x[i]!);
      i++;
    }
  }
  return out;
}
