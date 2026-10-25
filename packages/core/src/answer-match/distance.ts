/** Edit distance and character diff, both over Unicode code points. */

export interface DiffSegment {
  type: 'same' | 'added' | 'removed';
  /** `same`/`added`: the correct answer's own spelling; `removed`: what the learner typed. */
  text: string;
  /** `same` only, when what the learner typed differs in spelling only (niqqud, alef/hamza form): their spelling. */
  typed?: string;
}

/** A normalized character with the source text (the character plus its marks) it came from, for display. */
export interface DiffUnit {
  key: string;
  src: string;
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

/** `levenshtein` where swapping two adjacent letters is one edit (optimal string alignment): the commonest typing slip. */
export function typoDistance(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  const d = Array.from({ length: x.length + 1 }, (_, i) => Array.from({ length: y.length + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
  for (let i = 1; i <= x.length; i++) {
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      let v = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + cost);
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) v = Math.min(v, d[i - 2]![j - 2]! + 1);
      d[i]![j] = v;
    }
  }
  return d[x.length]![y.length]!;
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

/**
 * Diff over normalized units (`DiffUnit.key`) that reports the source text. Marks the normaliser ignores (niqqud,
 * tashkeel) never show as missing or extra; `same` carries the correct spelling in `text` and the learner's in
 * `typed` when it differs. `a` = what the learner typed, `b` = the correct text.
 */
export function diffUnits(a: readonly DiffUnit[], b: readonly DiffUnit[]): DiffSegment[] {
  const t = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      t[i]![j] = a[i]!.key === b[j]!.key ? t[i + 1]![j + 1]! + 1 : Math.max(t[i + 1]![j]!, t[i]![j + 1]!);
    }
  }
  const out: DiffSegment[] = [];
  const pushSeg = (type: DiffSegment['type'], text: string, typed?: string) => {
    const last = out[out.length - 1];
    if (last && last.type === type) {
      last.text += text;
      if (typed !== undefined) last.typed = (last.typed ?? '') + typed;
    } else out.push(typed !== undefined ? { type, text, typed } : { type, text });
  };
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i]!.key === b[j]!.key) {
      pushSeg('same', b[j]!.src, a[i]!.src);
      i++;
      j++;
    } else if (j < b.length && (i === a.length || t[i]![j + 1]! >= t[i + 1]![j]!)) {
      pushSeg('added', b[j]!.src);
      j++;
    } else {
      pushSeg('removed', a[i]!.src);
      i++;
    }
  }
  // `typed` only where it differs from the correct spelling.
  for (const seg of out) if (seg.type === 'same' && seg.typed === seg.text) delete seg.typed;
  return out;
}

/** Merge units with empty or space keys into single-space units; fold leading/trailing ones into the nearest real unit. */
export function compactUnits(units: DiffUnit[]): DiffUnit[] {
  const out: DiffUnit[] = [];
  let lead = '';
  for (const u of units) {
    const isSpace = u.key.trim() === '';
    const last = out[out.length - 1];
    if (isSpace) {
      if (!last) lead += u.src;
      else if (last.key === ' ') last.src += u.src;
      else out.push({ key: ' ', src: u.src });
    } else {
      out.push({ key: u.key, src: out.length === 0 ? lead + u.src : u.src });
      lead = '';
    }
  }
  const last = out[out.length - 1];
  if (last && last.key === ' ') {
    out.pop();
    const prev = out[out.length - 1];
    if (prev) prev.src += last.src;
  }
  return out;
}
