import { scoreSpeech, type SpeechResult } from '@app/core';
import { useCallback, useEffect, useRef, useState } from 'react';

import { useAppStore } from '@/data';

import { markUnsupported, peekEngine, resolveEngine, type Engine } from './engine';

export type SpeechState = 'idle' | 'listening' | 'processing' | 'result' | 'error';

/** 3 s without a final result (counted from the moment listening stops) is an error: silent fallback. */
const RESULT_TIMEOUT_MS = 3000;
/** Safety net, same as record & compare. */
const MAX_LISTEN_MS = 8000;

/**
 * Set once a recognizer run that also kept its audio (`keepAudio`) failed for a reason other than silence or the network:
 * for the rest of the app session the recognizer runs as before, without keeping audio (the exercise itself already fell
 * back to record & compare, which keeps its own file). Android keeps audio only from 13 on, through its own microphone source.
 */
let keepAudioBroken = false;
const HARMLESS_ERRORS = new Set(['no-speech', 'speech-timeout', 'network', 'aborted', 'interrupted']);

export interface SpeechCheck {
  /** False on web, with prefs.speechCheck off, without a recognizer or without a supported Arabic locale. */
  available: boolean;
  /** False only while the (cached, once per app session) device probe is still running. */
  ready: boolean;
  /**
   * Listen and score the answer against `expected`. `hints` (default true) also hands the expected sentences to the
   * recognizer as phrase hints; `say_he_to_ar` passes false (ADR 0017 decision 7: the answer is recalled, not read, so a
   * near miss must not be pulled toward the expected sentence). `keepAudio` also asks the recognizer for a file of what it
   * heard (`recording`), where the device can: only the unit's final `speak_respond` asks (ADR 0016 §4).
   */
  start(expected: string[], opts?: { hints?: boolean; keepAudio?: boolean }): void;
  stop(): void;
  /** Back to idle (retry). */
  reset(): void;
  state: SpeechState;
  transcript: string;
  result?: SpeechResult;
  /** The audio file of the last run started with `keepAudio`, once the recognizer has finished writing it; else null. */
  recording(): string | null;
}

/**
 * Automatic speech check through the device recognizer (ADR 0004). Never throws: every failure ends in
 * state 'error', and the caller falls back to record & compare.
 */
export function useSpeechCheck(): SpeechCheck {
  const enabled = useAppStore((s) => s.prefs.speechCheck);
  const [engine, setEngine] = useState<Engine | null | undefined>(() => peekEngine());
  const [state, setState] = useState<SpeechState>('idle');
  const [transcript, setTranscript] = useState('');
  const [result, setResult] = useState<SpeechResult | undefined>();

  const stateRef = useRef<SpeechState>('idle');
  const expectedRef = useRef<string[]>([]);
  const timers = useRef<{ max?: ReturnType<typeof setTimeout>; result?: ReturnType<typeof setTimeout> }>({});
  const aborting = useRef(false);
  /** The current run keeps its audio; `recordingUri` is its file once `audioend` has come. */
  const keeping = useRef(false);
  const recordingUri = useRef<string | null>(null);

  const set = useCallback((s: SpeechState) => {
    stateRef.current = s;
    setState(s);
  }, []);

  const clearTimers = useCallback(() => {
    clearTimeout(timers.current.max);
    clearTimeout(timers.current.result);
    timers.current = {};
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

  const fail = useCallback(() => {
    clearTimers();
    if (stateRef.current === 'listening' || stateRef.current === 'processing') abort();
    set('error');
  }, [abort, clearTimers, set]);

  const stop = useCallback(() => {
    if (stateRef.current !== 'listening') return;
    clearTimeout(timers.current.max);
    set('processing');
    try {
      engine?.module.stop();
    } catch {
      fail();
      return;
    }
    clearTimeout(timers.current.result);
    timers.current.result = setTimeout(fail, RESULT_TIMEOUT_MS);
  }, [engine, fail, set]);

  // Native events.
  useEffect(() => {
    const module = engine?.module;
    if (!module) return;
    const subs = [
      module.addListener('result', (e) => {
        if (!e.isFinal || (stateRef.current !== 'listening' && stateRef.current !== 'processing')) return;
        const heard = e.results.map((r) => r.transcript).filter((t) => t.trim().length > 0);
        if (heard.length === 0) {
          fail();
          return;
        }
        clearTimers();
        // Best of the alternatives (the recognizer's first guess is not always the closest to the sentence).
        let best = { text: heard[0]!, scored: scoreSpeech(heard[0]!, expectedRef.current) };
        for (const h of heard.slice(1)) {
          const scored = scoreSpeech(h, expectedRef.current);
          if (scored.score > best.scored.score) best = { text: h, scored };
        }
        setTranscript(best.text);
        setResult(best.scored);
        set('result');
      }),
      module.addListener('speechend', () => {
        if (stateRef.current === 'listening') stop();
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
        }
        if (stateRef.current === 'listening' || stateRef.current === 'processing') fail();
      }),
      module.addListener('end', () => {
        if (aborting.current) {
          aborting.current = false;
          return;
        }
        // Ended without a final result: nothing to score.
        if (stateRef.current === 'listening' || stateRef.current === 'processing') fail();
      }),
    ];
    return () => subs.forEach((s) => s.remove());
  }, [engine, fail, stop, clearTimers, set]);

  const start = useCallback(
    (expected: string[], opts?: { hints?: boolean; keepAudio?: boolean }) => {
      const e = engine;
      if (!e || !enabled || (stateRef.current !== 'idle' && stateRef.current !== 'result' && stateRef.current !== 'error')) return;
      expectedRef.current = expected;
      setTranscript('');
      setResult(undefined);
      aborting.current = false;
      recordingUri.current = null;
      keeping.current = false;
      set('listening');
      void (async () => {
        try {
          const perm = await e.module.requestPermissionsAsync();
          if (!perm.granted) {
            fail();
            return;
          }
          // The user may have cancelled while the permission dialog was up.
          if (stateRef.current !== 'listening') return;
          let keep = false;
          if (opts?.keepAudio && !keepAudioBroken) {
            try {
              keep = e.module.supportsRecording();
            } catch {
              keep = false;
            }
          }
          keeping.current = keep;
          e.module.start({
            lang: e.locale,
            interimResults: false,
            continuous: false,
            maxAlternatives: 5,
            requiresOnDeviceRecognition: e.onDevice,
            androidRecognitionServicePackage: e.service,
            // Phrase hints help an accent the recognizer finds hard, and pull a near miss toward the sentence: off for recall.
            ...(opts?.hints === false ? {} : { contextualStrings: expected }),
            // One file name, so every attempt overwrites the last one in the cache; the kept one is copied away (data/voice).
            // 16 kHz 16-bit on iOS too (Android's format), so a recording stays a few hundred KB.
            ...(keep
              ? { recordingOptions: { persist: true, outputFileName: 'voice-capture.wav', outputSampleRate: 16000, outputEncoding: 'pcmFormatInt16' as const } }
              : {}),
          });
          timers.current.max = setTimeout(stop, MAX_LISTEN_MS);
        } catch {
          fail();
        }
      })();
    },
    [engine, enabled, fail, set, stop],
  );

  const reset = useCallback(() => {
    clearTimers();
    if (stateRef.current === 'listening' || stateRef.current === 'processing') abort();
    setTranscript('');
    setResult(undefined);
    set('idle');
  }, [abort, clearTimers, set]);

  // Leaving the exercise: stop listening, drop timers.
  useEffect(
    () => () => {
      clearTimeout(timers.current.max);
      clearTimeout(timers.current.result);
      if (stateRef.current === 'listening' || stateRef.current === 'processing') {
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
    transcript,
    result,
    recording: () => recordingUri.current,
  };
}
