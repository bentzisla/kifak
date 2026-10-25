import { scoreSpeech } from '@app/core';

/**
 * What the recognizer heard in one listening run, put together from its results. The app listens in continuous mode
 * (./useSpeechCheck): a learner who pauses mid-sentence gets one final result per stretch of speech ("segment"), each with
 * up to five alternatives, and interim results for the segment still being spoken. Pure, so it is tested without a device.
 */
export interface Heard {
  /** Alternatives of each final segment, in order (first = the recognizer's best guess). */
  segments: string[][];
  /** Alternatives of the latest interim result after the last final one (dropped when a final result comes). */
  pending: string[] | null;
}

export const emptyHeard = (): Heard => ({ segments: [], pending: null });

const clean = (alts: readonly string[]) => alts.map((t) => t.trim()).filter((t) => t.length > 0);

/** Adds a result event: a final one becomes a segment, an interim one replaces the pending text. */
export function addResult(h: Heard, alternatives: readonly string[], isFinal: boolean): Heard {
  const alts = clean(alternatives);
  if (isFinal) return alts.length > 0 ? { segments: [...h.segments, alts], pending: null } : { ...h, pending: null };
  return alts.length > 0 ? { ...h, pending: alts } : h;
}

/** Anything at all was heard (a final segment, or interim text the run ended on). */
export const heardAnything = (h: Heard): boolean => h.segments.length > 0 || (h.pending?.length ?? 0) > 0;

/** At most this many candidates are scored (5 alternatives × a few segments stays far below it). */
const MAX_CANDIDATES = 40;

/**
 * Whole-run transcripts to score: the best guesses of every segment joined, then the same with ONE segment replaced by
 * each of its alternatives (the recognizer's first guess is not always the closest to the sentence). Interim text the run
 * ended on, without a final result for it, counts as a last segment. Empty when nothing was heard.
 */
export function candidates(h: Heard): string[] {
  const segs = h.pending && h.pending.length > 0 ? [...h.segments, h.pending] : h.segments;
  if (segs.length === 0) return [];
  const best = segs.map((s) => s[0]!);
  const out = [best.join(' ')];
  for (let i = 0; i < segs.length && out.length < MAX_CANDIDATES; i++) {
    for (const alt of segs[i]!.slice(1)) {
      const t = best.map((b, j) => (j === i ? alt : b)).join(' ');
      if (!out.includes(t)) out.push(t);
      if (out.length >= MAX_CANDIDATES) break;
    }
  }
  return out;
}

/**
 * True when some candidate transcript already says a whole expected sentence: the recognizer's verdict is correct
 * and no word of the sentence is missing. Listening then ends at once instead of waiting for silence (Ben, 1.9.70:
 * "the microphone doesn't close even when it heard the whole right answer").
 */
export function saidItAll(texts: readonly string[], expected: readonly string[], rivals: readonly string[] = []): boolean {
  if (expected.length === 0) return false;
  return texts.some((t) => {
    const r = scoreSpeech(t, [...expected], { rivals });
    return r.verdict === 'correct' && r.missedTokens.length === 0;
  });
}
