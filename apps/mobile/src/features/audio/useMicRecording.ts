import { RecordingPresets, getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Animated, Platform } from 'react-native';

import { cueBeforeListening, cueListenEnd, cueListening } from './listenCues';
import {
  LISTEN_TICK_MS,
  LISTEN_TIMING,
  RECORDER_LEVELS,
  feedLevel,
  listenStop,
  markProgress,
  markSpeechStart,
  newTracker,
  openWindow,
  type LevelTracker,
  type ListenWindow,
} from './listenWindow';
import { playLocalFile, restorePlaybackMode, stopClipIfOwned } from './useArabicAudio';

export type MicPermission = 'checking' | 'granted' | 'unavailable';

/**
 * Safety net for a permission request that never resolves (web without a device). Native has a system dialog the
 * learner may read for as long as they like, so there it is only a long backstop; a late grant is accepted either way.
 */
const PERMISSION_TIMEOUT_MS = Platform.OS === 'web' ? 2500 : 60000;
/** The recorder with its input level, for the listen window (./listenWindow). */
const RECORDING_OPTIONS = { ...RecordingPresets.HIGH_QUALITY, isMeteringEnabled: true };

/**
 * Asks for microphone permission once `enabled` is true. 'unavailable' covers denied, unsupported (web without
 * getUserMedia / no device) and a request that never resolves: the caller then shows only the self-check buttons
 * (docs/screens/lesson-player.md §3 G, "נפילה שקטה"). The time-box starts only when the request starts and never
 * ends the wait for an open system dialog early on a phone; a grant that arrives late still wins. Pass `enabled`
 * false when something else covers the exercise (the speech recognizer): then nothing is requested.
 */
export function useMicPermission(enabled: boolean): MicPermission {
  const [result, setResult] = useState<Exclude<MicPermission, 'checking'> | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const settle = (granted: boolean) => {
      if (!alive) return;
      // A late "granted" upgrades an earlier time-out; a denial never downgrades a grant.
      setResult((prev) => (granted ? 'granted' : prev === 'granted' ? prev : 'unavailable'));
    };
    void (async () => {
      try {
        const known = await getRecordingPermissionsAsync();
        if (known.granted) return settle(true);
        if (!known.canAskAgain) return settle(false);
      } catch {
        // cannot tell: ask
      }
      timer = setTimeout(() => settle(false), PERMISSION_TIMEOUT_MS);
      try {
        settle((await requestRecordingPermissionsAsync()).granted);
      } catch {
        settle(false);
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [enabled]);
  return !enabled ? 'unavailable' : (result ?? 'checking');
}

export type MicPhase = 'idle' | 'recording' | 'recorded';

/**
 * Record-and-compare: record the learner, play the recording back. The file is temporary and never uploaded; only the
 * unit's final `speak_respond` keeps a copy, on the device (`recorded()`, data/voice, ADR 0016 §4). Call only from a component that is mounted once permission is 'granted' (the recorder hook is
 * created unconditionally).
 * Listening ends like the recognizer's (./listenWindow): a tap, 1.8 s after the level last came near the speaking peak, 8 s
 * without speech, 15 s at most; with the same start and end cues (./listenCues). A recorder that reports no level stops only
 * at the maximum. `level` (0..1) drives the mic button's animation.
 */
export function useMicRecording() {
  const recorder = useAudioRecorder(RECORDING_OPTIONS);
  const [phase, setPhase] = useState<MicPhase>('idle');
  const [playingMine, setPlayingMine] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The clip hooks of "play my recording" (the shared player, see `playLocalFile`). */
  const clip = useRef<{ onStart: () => void; onEnd: () => void } | null>(null);
  const autoStop = useRef<ReturnType<typeof setInterval> | null>(null);
  const uri = useRef<string | null>(null);
  const listenWin = useRef<ListenWindow | null>(null);
  const tracker = useRef<LevelTracker>(newTracker(0));
  const meter = useRef(new Animated.Value(0)).current;
  /** The recorder has reported an input level in this recording. */
  const levelKnown = useRef(false);

  const releasePlayer = useCallback(() => {
    stopClipIfOwned(clip.current);
    clip.current = null;
    setPlayingMine(false);
  }, []);

  const stop = useCallback(async () => {
    if (autoStop.current) clearInterval(autoStop.current);
    autoStop.current = null;
    meter.setValue(0);
    if (!armed.current) return;
    armed.current = false;
    try {
      await recorder.stop();
      uri.current = recorder.uri;
      setPhase(uri.current ? 'recorded' : 'idle');
      if (!uri.current) setFailed(true);
    } catch {
      setPhase('idle');
      setFailed(true);
    }
    try {
      await setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true });
    } catch {
      // ignore
    }
    if (open.current) {
      open.current = false;
      cueListenEnd();
    }
  }, [recorder, meter]);

  const start = useCallback(async () => {
    setFailed(false);
    releasePlayer();
    if (armed.current) return;
    armed.current = true;
    try {
      // The start earcon plays to its end before recording, so it is never in the learner's recording.
      await cueBeforeListening();
      if (!armed.current) return;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!armed.current) return;
      recorder.record();
      setPhase('recording');
      open.current = true;
      cueListening();
      listenWin.current = openWindow(Date.now());
      tracker.current = newTracker(Date.now());
      levelKnown.current = false;
      autoStop.current = setInterval(() => {
        const w = listenWin.current;
        if (!w) return;
        let level: number | undefined;
        try {
          level = recorderRef.current.getStatus().metering;
        } catch {
          level = undefined;
        }
        const now = Date.now();
        if (typeof level === 'number' && Number.isFinite(level)) {
          levelKnown.current = true;
          const r = feedLevel(RECORDER_LEVELS, tracker.current, level, now);
          tracker.current = r.tracker;
          Animated.timing(meter, { toValue: r.meter, duration: LISTEN_TICK_MS, useNativeDriver: Platform.OS !== 'web' }).start();
          if (r.started) listenWin.current = markSpeechStart(w, now);
          if (r.loud) listenWin.current = markProgress(listenWin.current!, now);
        }
        if (listenStop(listenWin.current!, now, LISTEN_TIMING, levelKnown.current)) void stop();
      }, LISTEN_TICK_MS);
    } catch {
      armed.current = false;
      setPhase('idle');
      setFailed(true);
    }
  }, [recorder, releasePlayer, stop, meter]);

  const playMine = useCallback(() => {
    if (!uri.current) return;
    releasePlayer();
    const hooks = { onStart: () => setPlayingMine(true), onEnd: () => setPlayingMine(false) };
    clip.current = hooks;
    if (!playLocalFile(uri.current, hooks)) setPlayingMine(false);
  }, [releasePlayer]);

  /** "לנסות שוב": drop the recording and go back to idle. */
  const reset = useCallback(() => {
    releasePlayer();
    uri.current = null;
    setFailed(false);
    setPhase('idle');
  }, [releasePlayer]);

  /** True from the moment `start` is pressed until `stop` (or the unmount) has put the playback mode back. */
  const armed = useRef(false);
  /** The start cue was given and the end cue is still owed. */
  const open = useRef(false);
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;
  useEffect(
    () => () => {
      if (autoStop.current) clearInterval(autoStop.current);
      open.current = false;
      releasePlayer();
      // Left the exercise while recording: stop the recorder and put the playback audio mode back (iOS would keep
      // the earpiece route and quiet clips otherwise).
      if (armed.current) {
        try {
          void Promise.resolve(recorderRef.current.stop()).catch(() => {});
        } catch {
          // ignore
        }
        void restorePlaybackMode();
        // A start still waiting for its earcon or the recorder must not record after the exercise is gone.
        armed.current = false;
      }
    },
    [releasePlayer],
  );

  /** The file of the current recording ('recorded'), or null. */
  const recorded = useCallback(() => uri.current, []);

  return { phase, start, stop, playMine, playingMine, reset, failed, recorded, level: meter };
}
