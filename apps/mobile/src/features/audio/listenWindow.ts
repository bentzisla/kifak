/**
 * When the app stops listening to the learner (Ben, 2026-10-24: "the microphone opens for very little time and doesn't
 * give him enough time to think"). Pure logic, shared by the speech recognizer (features/speech) and record & compare
 * (useMicRecording): the app, not the recognizer, decides when listening ends, because the Android silence extras
 * (EXTRA_SPEECH_INPUT_*_SILENCE_LENGTH_MILLIS) are ignored by Google's recognizers and the iOS module ends after 3 s.
 *
 *  - nothing heard yet: wait up to `noSpeechMs` from the moment the microphone is open (time to think);
 *  - once the learner spoke: stop after `silenceMs` without speech (a learner pausing mid-sentence is not cut off);
 *  - never longer than `maxMs`. A tap on the microphone always stops at once.
 */
export interface ListenTiming {
  noSpeechMs: number;
  silenceMs: number;
  maxMs: number;
}

export const LISTEN_TIMING: ListenTiming = { noSpeechMs: 8000, silenceMs: 2200, maxMs: 15000 };

/** How often the app checks the window (and samples the recorder's level in record & compare). */
export const LISTEN_TICK_MS = 200;

export type ListenStop = 'no-speech' | 'silence' | 'max';

export interface ListenWindow {
  /** When the microphone opened. */
  openedAt: number;
  /** Last moment speech was detected; null while nothing was heard. */
  lastSpeechAt: number | null;
}

export function openWindow(now: number): ListenWindow {
  return { openedAt: now, lastSpeechAt: null };
}

/** Speech was detected at `now` (a recognizer result or speech start, or a level above the gate). */
export function markSpeech(w: ListenWindow, now: number): ListenWindow {
  return { ...w, lastSpeechAt: Math.max(now, w.lastSpeechAt ?? now) };
}

/**
 * Whether listening should stop at `now`, and why; null = keep listening. `levelKnown` false (a recorder that reports no
 * level) applies only the maximum: without a level the app cannot tell silence from speech.
 */
export function listenStop(w: ListenWindow, now: number, timing: ListenTiming = LISTEN_TIMING, levelKnown = true): ListenStop | null {
  if (now - w.openedAt >= timing.maxMs) return 'max';
  if (!levelKnown) return null;
  if (w.lastSpeechAt === null) return now - w.openedAt >= timing.noSpeechMs ? 'no-speech' : null;
  return now - w.lastSpeechAt >= timing.silenceMs ? 'silence' : null;
}

/**
 * Tells speech from background noise in a stream of input levels: a level counts as speech when it is clearly above the
 * noise floor (a slow running average that drops at once to a quieter level) and above an absolute minimum. Steady noise (a fan, a street)
 * raises the floor, so it stops counting as speech after a moment.
 */
export interface LevelGate {
  /** Absolute minimum level for speech. */
  min: number;
  /** How far above the noise floor speech must be. */
  margin: number;
  /** Weight of a new level in the floor average (0..1). */
  alpha: number;
  /**
   * The same for a level that counts as speech: much slower, so a sentence does not become the "noise" (words have gaps,
   * and a gap takes the floor back down at once), while steady noise does after a few seconds.
   */
  speechAlpha: number;
}

/** expo-speech-recognition `volumechange`: -2..10, below 0 inaudible. */
export const RECOGNIZER_GATE: LevelGate = { min: 1, margin: 2.5, alpha: 0.1, speechAlpha: 0.02 };
/** `volumechange` interval asked of the recognizer. */
export const RECOGNIZER_LEVEL_MS = 100;
/** expo-audio recorder metering, dBFS (-160..0). */
export const RECORDER_GATE: LevelGate = { min: -45, margin: 12, alpha: 0.1, speechAlpha: 0.04 };

export interface GateState {
  floor: number | null;
}

/** Feeds one level; returns the new state and whether the level is speech. */
export function gateLevel(g: LevelGate, s: GateState, level: number): { state: GateState; speech: boolean } {
  if (!Number.isFinite(level)) return { state: s, speech: false };
  const floor = s.floor ?? level;
  const speech = level >= g.min && level >= floor + g.margin;
  // The floor follows a drop at once (the first level may already have been a word) and rises slowly.
  const next = level < floor ? level : floor + (speech ? g.speechAlpha : g.alpha) * (level - floor);
  return { state: { floor: next }, speech };
}
