/**
 * When the app stops listening to the learner. Pure logic, shared by the speech recognizer (features/speech) and record &
 * compare (useMicRecording): the app, not the recognizer, decides when listening ends, because the Android silence extras
 * (EXTRA_SPEECH_INPUT_*_SILENCE_LENGTH_MILLIS) are ignored by Google's recognizers and the iOS module ends after 3 s.
 *
 * Ben, 2026-10-24: first "the microphone opens for very little time", then (1.9.68, where an input level above a running
 * noise floor kept the window open) "it doesn't stop until I press the button". So:
 *  - nothing heard yet: wait up to `noSpeechMs` from the moment the microphone is open (time to think). A first sign of
 *    speech (the recognizer's speech start, or the level rising above the room) waits at least `firstTextMs` more for words;
 *  - once there is progress, stop after `silenceMs` without NEW progress. For the recognizer progress is only recognized
 *    text that changed (interim or final), never the input level, so noise cannot keep the microphone open. For record &
 *    compare (no text) it is a level near the speaking peak (`LevelTracker`): noise far below the voice is silence;
 *  - never longer than `maxMs`. A tap on the microphone always stops at once.
 */
export interface ListenTiming {
  noSpeechMs: number;
  firstTextMs: number;
  silenceMs: number;
  maxMs: number;
}

export const LISTEN_TIMING: ListenTiming = { noSpeechMs: 8000, firstTextMs: 4000, silenceMs: 1800, maxMs: 15000 };

/** How often the app checks the window (and samples the recorder's level in record & compare). */
export const LISTEN_TICK_MS = 200;

export type ListenStop = 'no-speech' | 'silence' | 'max';

export interface ListenWindow {
  /** When the microphone opened. */
  openedAt: number;
  /** First sign of speech (no words yet); null before. */
  speechAt: number | null;
  /** Last progress: new recognized text, or (record & compare) a loud level; null before any. */
  progressAt: number | null;
}

export function openWindow(now: number): ListenWindow {
  return { openedAt: now, speechAt: null, progressAt: null };
}

/** A first sign of speech: extends the wait for words, never keeps the window open once there is progress. */
export function markSpeechStart(w: ListenWindow, now: number): ListenWindow {
  return w.speechAt === null ? { ...w, speechAt: now } : w;
}

/** Progress at `now` (the recognized text changed; or a loud level in record & compare). */
export function markProgress(w: ListenWindow, now: number): ListenWindow {
  return { ...w, speechAt: w.speechAt ?? now, progressAt: Math.max(now, w.progressAt ?? now) };
}

/**
 * Whether listening should stop at `now`, and why; null = keep listening. `levelKnown` false (a recorder that reports no
 * level) applies only the maximum: without a level the app cannot tell silence from speech.
 */
export function listenStop(w: ListenWindow, now: number, timing: ListenTiming = LISTEN_TIMING, levelKnown = true): ListenStop | null {
  if (now - w.openedAt >= timing.maxMs) return 'max';
  if (!levelKnown) return null;
  if (w.progressAt !== null) return now - w.progressAt >= timing.silenceMs ? 'silence' : null;
  let deadline = w.openedAt + timing.noSpeechMs;
  if (w.speechAt !== null) deadline = Math.max(deadline, w.speechAt + timing.firstTextMs);
  return now >= deadline ? 'no-speech' : null;
}

/**
 * Reads a stream of input levels. The first `baselineMs` of the open microphone measure the room (the quietest level, so a
 * word in it does not count). Speech starts when the smoothed level is `startMargin` above that and above `min`. While
 * speaking, a level is "loud" when it is near the speaking peak (within `dropFromPeak`) and above the start threshold;
 * steady noise as loud as the voice stays loud (the maximum or a tap ends it). `range` scales the level meter (0..1).
 */
export interface LevelScale {
  min: number;
  startMargin: number;
  dropFromPeak: number;
  baselineMs: number;
  /** Weight of a new level in the smoothed level (0..1). */
  smoothing: number;
  range: number;
}

/** expo-speech-recognition `volumechange`: -2..10, below 0 inaudible. */
export const RECOGNIZER_LEVELS: LevelScale = { min: 1, startMargin: 3, dropFromPeak: 4, baselineMs: 300, smoothing: 0.5, range: 8 };
/** `volumechange` interval asked of the recognizer. */
export const RECOGNIZER_LEVEL_MS = 100;
/** expo-audio recorder metering, dBFS (-160..0). */
export const RECORDER_LEVELS: LevelScale = { min: -45, startMargin: 12, dropFromPeak: 15, baselineMs: 300, smoothing: 0.5, range: 30 };

export interface LevelTracker {
  startedAt: number;
  baseline: number | null;
  smooth: number | null;
  peak: number | null;
  speaking: boolean;
}

export const newTracker = (now: number): LevelTracker => ({ startedAt: now, baseline: null, smooth: null, peak: null, speaking: false });

/**
 * Feeds one level. `started`: speech began with this level; `loud`: the level counts as speaking (always false before
 * speech started and during the baseline); `meter`: 0..1 for the listening animation (0 = the room's level).
 */
export function feedLevel(
  scale: LevelScale,
  t: LevelTracker,
  level: number,
  now: number,
): { tracker: LevelTracker; started: boolean; loud: boolean; meter: number } {
  if (!Number.isFinite(level)) return { tracker: t, started: false, loud: false, meter: meterOf(scale, t) };
  const smooth = t.smooth === null ? level : t.smooth + scale.smoothing * (level - t.smooth);
  if (now - t.startedAt < scale.baselineMs || t.baseline === null) {
    const baseline = Math.min(t.baseline ?? level, level);
    const tracker = { ...t, baseline, smooth };
    return { tracker, started: false, loud: false, meter: meterOf(scale, tracker) };
  }
  const threshold = Math.max(scale.min, t.baseline + scale.startMargin);
  if (!t.speaking) {
    const started = smooth >= threshold;
    const tracker = { ...t, smooth, speaking: started, peak: started ? smooth : null };
    return { tracker, started, loud: started, meter: meterOf(scale, tracker) };
  }
  const peak = Math.max(t.peak ?? smooth, smooth);
  const tracker = { ...t, smooth, peak };
  return { tracker, started: false, loud: smooth >= Math.max(threshold, peak - scale.dropFromPeak), meter: meterOf(scale, tracker) };
}

function meterOf(scale: LevelScale, t: LevelTracker): number {
  if (t.smooth === null || t.baseline === null) return 0;
  return Math.min(1, Math.max(0, (t.smooth - t.baseline - scale.startMargin / 2) / scale.range));
}
