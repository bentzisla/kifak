import type { SimpleAnswer } from '@app/core';

/**
 * The answers `SpeakFlow` submits (`speak`, `speak_respond`, dialogue `speak` line). A recognizer miss is never submitted:
 * the learner sees what was heard and may "לנסות שוב". The player counts those misses and sends the number with the answer
 * that finally goes in (`priorMisses`), so the engine can record a pass after a miss as NOT first-try (owner decision
 * 2026-10-18; `CheckResult.retried` in packages/core). The learner still sees success and moves on. `say_he_to_ar` does not use
 * this: it grades only its first recognizer result (./recallRetry).
 */
const withMisses = (priorMisses: number) => (priorMisses > 0 ? { priorMisses } : {});

/** A recognized transcript that passed, after `priorMisses` recognizer misses on this exercise / line. */
export function sttAnswer(transcript: string, priorMisses: number): SimpleAnswer {
  return { kind: 'stt', transcript, ...withMisses(priorMisses) };
}

/** "אמרתי נכון", after `priorMisses` recognizer misses on this exercise / line (0 when there was no recognizer miss). */
export function selfOkAnswer(priorMisses: number): SimpleAnswer {
  return { kind: 'self', ok: true, ...withMisses(priorMisses) };
}
