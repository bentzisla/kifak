import type { WordDiff } from '@app/core';

/**
 * What the field of a typing exercise starts with when it comes back after a wrong answer (Ben, 2026-11-02): the
 * learner's previous answer without the words the feedback marked (a word written in place of another, or an extra
 * word), so only those are typed again. Empty when the answer was not compared word by word (too far from every
 * accepted answer) or nothing of it was right.
 */
export function retryDraft(words: readonly WordDiff[] | undefined): string {
  if (!words) return '';
  return words
    .flatMap((w) => (w.type === 'same' ? [w.typed] : []))
    .join(' ');
}
