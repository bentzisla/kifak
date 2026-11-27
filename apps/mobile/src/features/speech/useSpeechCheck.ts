import { scoreSpeech, type SpeechResult } from '@app/core';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform } from 'react-native';

import { useAppStore } from '@/data';
import { cueBeforeListening, cueListenEnd, cueListening } from '@/features/audio/listenCues';
import {
  LISTEN_TICK_MS,
  LISTEN_TIMING,
  RECOGNIZER_LEVELS,
  RECOGNIZER_LEVEL_MS,
  feedLevel,
  listenStop,
  markProgress,
  markSpeechStart,
  newTracker,
  openWindow,
  type LevelTracker,
  type ListenWindow,
} from '@/features/audio/listenWindow';

import { markUnsupported, peekEngine, resolveEngine, type Engine } from './engine';
import { addResult, candidates, emptyHeard, heardAnything, saidItAll, type Heard } from './transcript';

/**
 * - starting: the start earcon plays and the recognizer opens the microphone (nothing is heard yet);
 * - listening: the microphone is open (start cue given), the listen window runs (features/audio/listenWindow);
 * - processing: listening stopped, waiting for the recognizer's last result.
 */
export type SpeechState = 'idle' | 'starting' | 'listening' | 'processing' | 'result' | 'error';

/**
 * After the app stops the recognizer: wait this long for its last result, then score what was heard so far (the interim
 * text counts). 1.5 s, not 3: an online recognizer's final result rarely changes the interim one, and the wait was felt as
 * slowness (Ben, 2026-11-22). A run whose text already passes does not wait at all (`stop`).
 */
const RESULT_TIMEOUT_MS = 1500;
/** The recognizer reports the open microphone ('start') well within this; without it the listen window opens anyway. */
const START_TIMEOUT_MS = 2500;
/** Runs in a row that heard nothing before the exercise falls back to record & compare. */
const NOTHING_BEFORE_FALLBACK = 2;
/**
 * Silence extras for a single-utterance run (Android 12 and older, or after a continuous run failed). Best effort: Google's
 * recognizers mostly ignore them, which is why the app listens in continuous mode wherever it can.
 */
const SINGLE_RUN_SILENCE_MS = 1800;

/**
 * Set once a recognizer run that also kept its audio (`keepAudio`) failed for a reason other than silence or the network:
 * for the rest of the app session the recognizer runs as before, without keeping audio (the exercise itself already fell
 * back to record & compare, which keeps its own file). Android keeps audio only from 13 on, through its own microphone source.
 */
let keepAudioBroken = false;
/**
 * Set once a continuous run failed in a way that points at the recognition service (an error other than silence or the
 * network before anything was heard, or speech in the level meter but no text at all): single-utterance runs for the rest
 * of the app session. The failed run restarts at once as a single-utterance run.
 */
let continuousBroken = false;
const HARMLESS_ERRORS = new Set(['no-speech', 'speech-timeout', 'network', 'aborted', 'interrupted']);
const SILENT_ERRORS = new Set(['no-speech', 'speech-timeout']);

/**
 * Continuous mode keeps the microphone open until the app stops it (the listen window decides). Android supports it from 13
 * (API 33): the module then feeds the recognizer from its own microphone source, which also means the system beep never
 * plays, so the app plays its own cues (features/audio/listenCues). iOS supports it everywhere.
 */
function continuousSupported(): boolean {
  if (continuousBroken) return false;
  if (Platform.OS === 'ios') return true;
  return Platform.OS === 'android' && typeof Platform.Version === 'number' && Platform.Version >= 33;
}

/**
 * `score`: what the answer is scored against, when it is more than the expected sentences (core's `spokenCandidates` /
 * `sayCandidates`: alternatives, optional words, numbers in digits), so the screen agrees with the grade. Phrase hints stay
 * the expected sentences.
 */
export type SpeechStartOptions = {
  hints?: boolean;
  keepAudio?: boolean;
  rivals?: readonly string[];
  score?: readonly string[];
  /** Scores a transcript instead of comparing it with `score` (an unscripted checkpoint turn, core `scoreOpenTurn`). */
  scorer?: (transcript: string) => SpeechResult;
};

/**
 * Why the last run ended in 'error': the recognizer permission was refused (`blocked`: and Android will not ask again, so
 * only the system settings can grant it), nothing was heard twice in a row, or the recognizer itself failed.
 */
export type SpeechFailure = 'permission' | 'blocked' | 'nothing' | 'recognizer';

export interface SpeechCheck {
  /** False on web, with prefs.speechCheck off, without a recognizer or without a supported Arabic locale. */
  available: boolean;
  /** False only while the (cached, once per app session) device probe is still running. */
  ready: boolean;
  /**
   * Listen and score the answer against `expected`. `hints` (default true) also hands the expected sentences to the
   * recognizer as phrase hints; `say_he_to_ar` passes false (ADR 0017 decision 7: the answer is recalled, not read, so a
   * near miss must not be pulled toward the expected sentence). `keepAudio` also asks the recognizer for a file of what it
   * heard (`recording`), where the device can: only the unit's final `speak_respond` asks (ADR 0016 §4). `rivals`: the
   * other addressee gender's forms (`otherGenderArabic`), which score a transcript nearer to them wrong, as the engine does
   * (audit ENG-03).
   */
  start(expected: string[], opts?: SpeechStartOptions): void;
  /** Stop listening now (the mic tap): what was heard is scored. While starting, cancels. */
  stop(): void;
  /** Back to idle (retry). */
  reset(): void;
  state: SpeechState;
  /** The last run heard nothing (state is back to 'idle'): the panel asks the learner to try again. */
  heardNothing: boolean;
  transcript: string;
  result?: SpeechResult;
  /** The audio file of the last run started with `keepAudio`, once the recognizer has finished writing it; else null. */
  recording(): string | null;
  /** The input level while listening, 0 (the room) .. 1, for the mic button's animation; stays 0 without level events. */
  level: Animated.Value;
  /** Why the state is 'error' (undefined otherwise), so the fallback can tell the learner (Ben's report 2026-10-25, u08.l6). */
  failure?: SpeechFailure;
}

/** After the whole answer is heard, how long listening stays open for a trailing syllable. */
const SAID_IT_ALL_GRACE_MS = 400;

/**
 * Automatic speech check through the device recognizer (ADR 0004). Never throws: every failure ends in
 * state 'error', and the caller falls back to record & compare. The app decides when listening ends (continuous mode and
 * the listen window: 8 s to start, 1.8 s without new recognized text, 15 s at most), and gives its own start and end cues.
 */
export function useSpeechCheck(): SpeechCheck {
  const enabled = useAppStore((s) => s.prefs.speechCheck);
  const [engine, setEngine] = useState<Engine | null | undefined>(() => peekEngine());
  const [state, setState] = useState<SpeechState>('idle');
  const [transcript, setTranscript] = useState('');
  const [result, setResult] = useState<SpeechResult | undefined>();
  const [heardNothing, setHeardNothing] = useState(false);
  const [failure, setFailure] = useState<SpeechFailure | undefined>();

  const stateRef = useRef<SpeechState>('idle');
  const expectedRef = useRef<string[]>([]);
  const scoreRef = useRef<string[]>([]);
  const rivalsRef = useRef<readonly string[]>([]);
  const scorerRef = useRef<((transcript: string) => SpeechResult) | undefined>(undefined);
  const doneTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const timers = useRef<{
    tick?: ReturnType<typeof setInterval>;
    result?: ReturnType<typeof setTimeout>;
    start?: ReturnType<typeof setTimeout>;
  }>({});
  const aborting = useRef(false);
  /** The current run keeps its audio; `recordingUri` is its file once `audioend` has come. */
  const keeping = useRef(false);
  const recordingUri = useRef<string | null>(null);
  /** What the current run heard, its listen window and level tracker. */
  const heard = useRef<Heard>(emptyHeard());
  const listenWin = useRef<ListenWindow | null>(null);
  const tracker = useRef<LevelTracker>(newTracker(0));
  /** The best whole-run text so far: a change is progress (the listen window), the same text again is not. */
  const lastText = useRef('');
  const level = useRef(new Animated.Value(0)).current;
  /** The level saw speech start in this run (a continuous run that then returns no text at all is suspect). */
  const levelSpeech = useRef(false);
  /** The start cue was given and the end cue is still owed. */
  const micOpen = useRef(false);
  /** The recognizer was asked to start in this run (so a cancel must abort it). */
  const moduleStarted = useRef(false);
  /** The current recognizer run is continuous; a failed one restarts as a single-utterance run on its 'end'. */
  const runContinuous = useRef(false);
  const restartPending = useRef(false);
  const runOpts = useRef<{ hints: boolean; keep: boolean }>({ hints: true, keep: false });
  const nothingRuns = useRef(0);
  /** Bumped by every `start`, so a cancelled attempt still waiting for the permission or the earcon never starts the recognizer. */
  const attempt = useRef(0);

  const set = useCallback(
    (s: SpeechState) => {
      stateRef.current = s;
      if (s !== 'listening') level.setValue(0);
      setState(s);
    },
    [level],
  );

  const active = () => stateRef.current === 'starting' || stateRef.current === 'listening' || stateRef.current === 'processing';

  const clearTimers = useCallback(() => {
    clearInterval(timers.current.tick);
    clearTimeout(timers.current.result);
    clearTimeout(timers.current.start);
    timers.current = {};
    clearTimeout(doneTimer.current);
    doneTimer.current = undefined;
  }, []);

  /** The microphone has closed: the end cue, once per opened microphone. */
  const closeMic = useCallback(() => {
    if (!micOpen.current) return;
    micOpen.current = false;
    cueListenEnd();
  }, []);

  useEffect(() => {
    if (!enabled || engine !== undefined) return;
    let live = true;
    void resolveEngine().then((e) => live && setEngine(e));
    return () => {
      live = false;
    };
  }, [enabled, engine]);

  const abort = useCallback(() => {
    aborting.current = true;
    try {
      engine?.module.abort();
    } catch {
      // ignore
    }
  }, [engine]);

  const fail = useCallback(
    (why: SpeechFailure = 'recognizer') => {
      clearTimers();
      closeMic();
      if (active() && moduleStarted.current) abort();
      setFailure(why);
      set('error');
    },
    [abort, clearTimers, closeMic, set],
  );

  /** Scores one whole-run transcript the way the run's result is scored (refs only, so it is stable). */
  const scoreText = (t: string): SpeechResult =>
    scorerRef.current?.(t) ?? scoreSpeech(t, scoreRef.current, { rivals: rivalsRef.current });

  /** The run is over: score the best whole-run transcript, or report that nothing was heard. */
  const finish = useCallback(() => {
    clearTimers();
    closeMic();
    const texts = candidates(heard.current);
    if (texts.length === 0) {
      // Speech in the level meter but no text at all from a continuous run: the service does not do continuous runs well.
      if (runContinuous.current && levelSpeech.current) continuousBroken = true;
      else nothingRuns.current += 1;
      if (nothingRuns.current >= NOTHING_BEFORE_FALLBACK) {
        setFailure('nothing');
        set('error');
        return;
      }
      setHeardNothing(true);
      set('idle');
      return;
    }
    nothingRuns.current = 0;
    // Best of the alternatives (the recognizer's first guess is not always the closest to the sentence).
    const score = scoreText;
    const rank = (r: SpeechResult) => (r.verdict === 'correct' ? 2 : 0) + r.score;
    let best = { text: texts[0]!, scored: score(texts[0]!) };
    for (const t of texts.slice(1)) {
      const scored = score(t);
      if (rank(scored) > rank(best.scored)) best = { text: t, scored };
    }
    setTranscript(best.text);
    setResult(best.scored);
    set('result');
  }, [clearTimers, closeMic, set]);

  const stop = useCallback(() => {
    const s = stateRef.current;
    if (s === 'starting') {
      // A tap before the microphone opened: cancel the run.
      attempt.current += 1;
      clearTimers();
      if (moduleStarted.current) abort();
      set('idle');
      return;
    }
    if (s !== 'listening') return;
    clearInterval(timers.current.tick);
    set('processing');
    // What was heard already passes: score it now instead of waiting for the recognizer's last result. Not while the run
    // keeps its audio (the file is written only when the recognizer ends on its own).
    if (!keeping.current && candidates(heard.current).some((t) => scoreText(t).verdict === 'correct')) {
      abort();
      finish();
      return;
    }
    try {
      engine?.module.stop();
    } catch {
      finish();
      return;
    }
    clearTimeout(timers.current.result);
    timers.current.result = setTimeout(() => {
      // No 'end' from the recognizer: close it and score what came so far.
      abort();
      finish();
    }, RESULT_TIMEOUT_MS);
  }, [abort, clearTimers, engine, finish, set]);

  /** The microphone is open: start cue, listen window, and the check that ends it. */
  const openMic = useCallback(() => {
    if (stateRef.current !== 'starting') return;
    clearTimeout(timers.current.start);
    listenWin.current = openWindow(Date.now());
    tracker.current = newTracker(Date.now());
    if (!micOpen.current) {
      micOpen.current = true;
      cueListening();
    }
    set('listening');
    clearInterval(timers.current.tick);
    timers.current.tick = setInterval(() => {
      const w = listenWin.current;
      if (stateRef.current === 'listening' && w && listenStop(w, Date.now(), LISTEN_TIMING)) stop();
    }, LISTEN_TICK_MS);
  }, [set, stop]);

  /** A first sign of speech (speech start, or the level rising above the room): more time for words, never more after them. */
  const speechStarted = useCallback(() => {
    if (stateRef.current === 'starting') openMic();
    if (listenWin.current) listenWin.current = markSpeechStart(listenWin.current, Date.now());
  }, [openMic]);

  /** The recognized text changed: the only thing that keeps the microphone open once words have come. */
  const textChanged = useCallback(() => {
    const text = candidates(heard.current)[0] ?? '';
    if (text === lastText.current) return;
    lastText.current = text;
    if (stateRef.current === 'starting') openMic();
    if (listenWin.current) listenWin.current = markProgress(listenWin.current, Date.now());
    // The whole expected sentence is already heard: close the microphone now, after a short grace for a final
    // syllable, instead of waiting for silence.
    if (stateRef.current === 'listening' && !doneTimer.current && saidItAll(candidates(heard.current), expectedRef.current, rivalsRef.current)) {
      doneTimer.current = setTimeout(() => {
        doneTimer.current = undefined;
        stop();
      }, SAID_IT_ALL_GRACE_MS);
    }
  }, [openMic, stop]);

  /** Starts one recognizer run with the options of the current attempt. */
  const runRecognizer = useCallback(
    (e: Engine, continuous: boolean) => {
      const { hints, keep } = runOpts.current;
      runContinuous.current = continuous;
      heard.current = emptyHeard();
      tracker.current = newTracker(Date.now());
      lastText.current = '';
      levelSpeech.current = false;
      level.setValue(0);
      moduleStarted.current = true;
      e.module.start({
        lang: e.locale,
        // Interim results show that the learner is still speaking (and are the transcript if the run ends before a final one).
        interimResults: true,
        continuous,
        maxAlternatives: 5,
        requiresOnDeviceRecognition: e.onDevice,
        androidRecognitionServicePackage: e.service,
        // Phrase hints help an accent the recognizer finds hard, and pull a near miss toward the sentence: off for recall.
        ...(hints ? { contextualStrings: expectedRef.current } : {}),
        volumeChangeEventOptions: { enabled: true, intervalMillis: RECOGNIZER_LEVEL_MS },
        ...(continuous
          ? {}
          : {
              androidIntentOptions: {
                EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS: SINGLE_RUN_SILENCE_MS,
                EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS: SINGLE_RUN_SILENCE_MS,
              },
            }),
        // One file name, so every attempt overwrites the last one in the cache; the kept one is copied away (data/voice).
        // 16 kHz 16-bit on iOS too (Android's format), so a recording stays a few hundred KB.
        ...(keep
          ? { recordingOptions: { persist: true, outputFileName: 'voice-capture.wav', outputSampleRate: 16000, outputEncoding: 'pcmFormatInt16' as const } }
          : {}),
      });
      clearTimeout(timers.current.start);
      timers.current.start = setTimeout(openMic, START_TIMEOUT_MS);
    },
    [openMic, level],
  );

  // Native events.
  useEffect(() => {
    const module = engine?.module;
    if (!module || !engine) return;
    const subs = [
      module.addListener('start', () => openMic()),
      module.addListener('speechstart', () => {
        if (active()) speechStarted();
      }),
      module.addListener('volumechange', (e) => {
        if (stateRef.current !== 'listening') return;
        const r = feedLevel(RECOGNIZER_LEVELS, tracker.current, e.value, Date.now());
        tracker.current = r.tracker;
        Animated.timing(level, { toValue: r.meter, duration: RECOGNIZER_LEVEL_MS, useNativeDriver: Platform.OS !== 'web' }).start();
        if (r.started) {
          levelSpeech.current = true;
          speechStarted();
        }
      }),
      module.addListener('result', (e) => {
        if (!active()) return;
        heard.current = addResult(
          heard.current,
          e.results.map((r) => r.transcript),
          e.isFinal,
        );
        textChanged();
      }),
      module.addListener('audioend', (e) => {
        if (keeping.current && e.uri) recordingUri.current = e.uri;
      }),
      module.addListener('error', (e) => {
        if (aborting.current) return;
        console.warn(`[speech] recognizer error: ${e.error} ${e.message}`);
        if (keeping.current && !HARMLESS_ERRORS.has(e.error)) keepAudioBroken = true;
        if (e.error === 'language-not-supported') {
          markUnsupported(`${e.error} ${e.message}`);
          setEngine(null);
          if (active()) fail();
          return;
        }
        if (!active()) return;
        // A continuous run the service cannot do: run again at once as a single utterance (on its 'end').
        if (runContinuous.current && !keeping.current && !HARMLESS_ERRORS.has(e.error) && !heardAnything(heard.current)) {
          continuousBroken = true;
          restartPending.current = true;
          return;
        }
        if (heardAnything(heard.current) || SILENT_ERRORS.has(e.error)) finish();
        else fail();
      }),
      module.addListener('end', () => {
        if (aborting.current) {
          aborting.current = false;
          return;
        }
        if (restartPending.current) {
          restartPending.current = false;
          if (!active()) return;
          clearInterval(timers.current.tick);
          listenWin.current = null;
          set('starting');
          try {
            runRecognizer(engine, false);
          } catch {
            fail();
          }
          return;
        }
        // The run is over (stopped by the app, or ended by the recognizer itself in a single-utterance run).
        if (active()) finish();
        else closeMic();
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [engine, fail, finish, openMic, speechStarted, textChanged, runRecognizer, closeMic, set, level]);

  const start = useCallback(
    (expected: string[], opts?: SpeechStartOptions) => {
      const e = engine;
      if (!e || !enabled || (stateRef.current !== 'idle' && stateRef.current !== 'result' && stateRef.current !== 'error')) return;
      expectedRef.current = expected;
      scoreRef.current = opts?.score && opts.score.length > 0 ? [...opts.score] : expected;
      rivalsRef.current = opts?.rivals ?? [];
      scorerRef.current = opts?.scorer;
      runOpts.current = { hints: opts?.hints !== false, keep: false };
      setTranscript('');
      setResult(undefined);
      setHeardNothing(false);
      setFailure(undefined);
      aborting.current = false;
      restartPending.current = false;
      moduleStarted.current = false;
      micOpen.current = false;
      listenWin.current = null;
      recordingUri.current = null;
      keeping.current = false;
      const mine = ++attempt.current;
      const live = () => attempt.current === mine && stateRef.current === 'starting';
      set('starting');
      void (async () => {
        try {
          const perm = await e.module.requestPermissionsAsync();
          if (!perm.granted) {
            if (live()) fail(perm.canAskAgain === false ? 'blocked' : 'permission');
            return;
          }
          // The user may have cancelled while the permission dialog was up.
          if (!live()) return;
          let keep = false;
          if (opts?.keepAudio && !keepAudioBroken) {
            try {
              keep = e.module.supportsRecording();
            } catch {
              keep = false;
            }
          }
          keeping.current = keep;
          runOpts.current.keep = keep;
          // The start earcon plays to its end BEFORE the microphone opens, so it is never in the recording.
          await cueBeforeListening();
          if (!live()) return;
          runRecognizer(e, continuousSupported());
        } catch {
          if (attempt.current === mine) fail();
        }
      })();
    },
    [engine, enabled, fail, runRecognizer, set],
  );

  const reset = useCallback(() => {
    attempt.current += 1;
    clearTimers();
    micOpen.current = false;
    if (active() && moduleStarted.current) abort();
    setTranscript('');
    setResult(undefined);
    setHeardNothing(false);
    setFailure(undefined);
    set('idle');
  }, [abort, clearTimers, set]);

  // Leaving the exercise: stop listening, drop timers (no end cue: the learner moved on).
  useEffect(
    () => () => {
      clearInterval(timers.current.tick);
      clearTimeout(timers.current.result);
      clearTimeout(timers.current.start);
      micOpen.current = false;
      if (active() && moduleStarted.current) {
        try {
          engine?.module.abort();
        } catch {
          // ignore
        }
      }
    },
    [engine],
  );

  return {
    available: enabled && !!engine && !engine.needsDownload,
    ready: !enabled || engine !== undefined,
    start,
    stop,
    reset,
    state,
    heardNothing,
    transcript,
    result,
    recording: () => recordingUri.current,
    level,
    ...(state === 'error' && failure ? { failure } : {}),
  };
}
