import type { WordDiff } from '@app/core';

/** A run of right words, kept as the learner typed them, or `null`: the empty place of one word the feedback marked. */
export type DraftPart = string | null;

/**
 * What a typing exercise starts with when it comes back after a wrong answer (Ben, 2026-11-02): the learner's previous
 * answer with an empty place where each marked word goes (a word written in place of another, or left out), so only those
 * are typed again and it shows where (a learner's report on u35.l3, 2026-12: the right words alone, in one open field,
 * did not say which word was missing). An extra word is dropped. Empty when the answer was not compared word by word (too
 * far from every accepted answer) or nothing of it was right.
 */
export function retryDraft(words: readonly WordDiff[] | undefined): DraftPart[] {
  if (!words?.some((w) => w.type === 'same')) return [];
  const parts: DraftPart[] = [];
  for (const w of words) {
    const last = parts[parts.length - 1];
    if (w.type === 'extra') continue;
    if (w.type !== 'same') parts.push(null);
    else if (typeof last === 'string') parts[parts.length - 1] = `${last} ${w.typed}`;
    else parts.push(w.typed);
  }
  return parts;
}

/** The whole answer: the kept words with what was typed in each empty place, or undefined while a place is empty. */
export function filledDraft(parts: readonly DraftPart[], typed: readonly string[]): string | undefined {
  let gap = 0;
  const words = parts.map((p) => p ?? (typed[gap++] ?? '').trim());
  return words.every((w) => w !== '') ? words.join(' ') : undefined;
}
