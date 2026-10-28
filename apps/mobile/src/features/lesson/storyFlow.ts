import type { SimpleAnswer, StoryExercise } from '@app/core';

/**
 * The step logic of the story player (ADR 0014 §4), pure so it is unit-tested: which line or check comes next, what the
 * fixed bottom button says, which phrase a tapped word belongs to, which attempt of a check is recorded.
 */

type Line = StoryExercise['lines'][number];
export type StoryCheckKind = 'meaning' | 'reply' | 'build';

/**
 * Where the story is. `shown` lines are on screen. `open` is the line whose check waits for the learner: a `reply`
 * check is open BEFORE its line is shown (`shown === open`), a `meaning` or `build` check after it (`shown === open + 1`).
 * A `meaning` check opens on the press after its line appeared (the line is shown with `open` null); a `build` check is
 * open together with its (hidden) line, which itself appears on a press after the previous line.
 */
export interface StoryFlow {
  shown: number;
  open: number | null;
  /** Lines whose check was answered right (so a reply's line is not asked twice). */
  solved: readonly number[];
}

export const INITIAL_FLOW: StoryFlow = { shown: 0, open: null, solved: [] };

/** The check of `line` as the player asks it: `build` is left out when the learner is not listening. */
export function askedKind(line: Line | undefined, silent: boolean): StoryCheckKind | undefined {
  const k = line?.check?.kind;
  if (!k) return undefined;
  return silent && k === 'build' ? undefined : k;
}

/** The open check, or null (also when the open check is a `build` and listening has been switched off since). */
export function openCheck(lines: readonly Line[], flow: StoryFlow, silent: boolean): { line: number; kind: StoryCheckKind } | null {
  if (flow.open === null) return null;
  const kind = askedKind(lines[flow.open], silent);
  return kind ? { line: flow.open, kind } : null;
}

/**
 * "המשך" with no check open: the next line appears, or a `reply` check opens in front of it, or the story is finished.
 * A check that became moot (a `build` after "I can't listen now") no longer blocks.
 */
export function stepForward(lines: readonly Line[], flow: StoryFlow, silent: boolean): { flow: StoryFlow; finished: boolean } {
  if (openCheck(lines, flow, silent)) return { flow, finished: false };
  const n = flow.shown;
  // The line before carries a `meaning` check that was not opened yet: this press opens it (the line stays as it is).
  if (n > 0 && askedKind(lines[n - 1], silent) === 'meaning' && !flow.solved.includes(n - 1)) return { flow: { ...flow, open: n - 1 }, finished: false };
  if (n >= lines.length) return { flow: { ...flow, open: null }, finished: true };
  const kind = askedKind(lines[n], silent);
  if (kind === 'reply' && !flow.solved.includes(n)) return { flow: { ...flow, open: n }, finished: false };
  return { flow: { ...flow, shown: n + 1, open: kind === 'build' ? n : null }, finished: false };
}

/**
 * "ישר לשאלות" (Ben 2026-10-28): after the listen-first pass the learner may skip the reading and answer only the checks.
 * Steps forward past every line until the next check is open, or the story is finished.
 */
export function stepToCheck(lines: readonly Line[], flow: StoryFlow, silent: boolean): { flow: StoryFlow; finished: boolean } {
  let f = flow;
  for (let k = 0; k <= 2 * lines.length + 1; k++) {
    const next = stepForward(lines, f, silent);
    if (next.finished || openCheck(lines, next.flow, silent)) return next;
    f = next.flow;
  }
  return { flow: f, finished: true };
}

/** The open check was answered right (or, for a `build`, played to its end): a `reply` shows its line, the others just close. */
export function solveOpen(lines: readonly Line[], flow: StoryFlow): StoryFlow {
  if (flow.open === null) return flow;
  const line = flow.open;
  const solved = flow.solved.includes(line) ? flow.solved : [...flow.solved, line];
  const reply = lines[line]?.check?.kind === 'reply';
  return { shown: reply ? Math.max(flow.shown, line + 1) : flow.shown, open: null, solved };
}

/** The fixed bottom button: "התחלה" on the opening card, disabled while a check is open, "המשך" otherwise. */
export function bottomButton(started: boolean, open: boolean): { label: string; disabled: boolean } {
  if (!started) return { label: 'התחלה', disabled: false };
  return { label: 'המשך', disabled: open };
}

/** Index of the phrase that holds word `wordIndex` of the line (phrases split `text.ar` on spaces), or -1. */
export function phraseIndexAt(line: Line, wordIndex: number): number {
  let from = 0;
  for (let p = 0; p < line.phrases.length; p++) {
    const n = line.phrases[p]!.ar.split(/\s+/).filter(Boolean).length;
    if (wordIndex >= from && wordIndex < from + n) return p;
    from += n;
  }
  return -1;
}

/** Keeps the FIRST attempt of a check: a retry after a wrong pick does not replace it. */
export function recordFirst(attempts: Readonly<Record<number, SimpleAnswer>>, line: number, answer: SimpleAnswer): Record<number, SimpleAnswer> {
  return line in attempts ? { ...attempts } : { ...attempts, [line]: answer };
}

/** The `checks` of the story answer: every recorded first attempt, in line order. */
export function answerChecks(attempts: Readonly<Record<number, SimpleAnswer>>): { line: number; answer: SimpleAnswer }[] {
  return Object.keys(attempts)
    .map(Number)
    .sort((a, b) => a - b)
    .map((line) => ({ line, answer: attempts[line]! }));
}

/** 0..1 for the lesson bar: lines shown plus checks solved, out of lines plus asked checks; 1 only once finished. */
export function storyRatio(lines: readonly Line[], flow: StoryFlow, silent: boolean, finished: boolean): number {
  if (finished) return 1;
  const asked = lines.filter((l) => askedKind(l, silent)).length;
  const total = lines.length + asked;
  if (total === 0) return 1;
  const solved = flow.solved.filter((i) => askedKind(lines[i], silent)).length;
  return Math.min(0.99, (flow.shown + solved) / total);
}
