import { RecordingPresets, getRecordingPermissionsAsync, requestRecordingPermissionsAsync, setAudioModeAsync, useAudioRecorder } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform } from 'react-native';

import { playLocalFile, restorePlaybackMode, stopClipIfOwned } from './useArabicAudio';

export type MicPermission = 'checking' | 'granted' | 'unavailable';

/**
 * Safety net for a permission request that never resolves (web without a device). Native has a system dialog the
 * learner may read for as long as they like, so there it is only a long backstop; a late grant is accepted either way.
 */
const PERMISSION_TIMEOUT_MS = Platform.OS === 'web' ? 2500 : 60000;
const MAX_RECORDING_MS = 8000;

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
 */
export function useMicRecording() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<MicPhase>('idle');
  const [playingMine, setPlayingMine] = useState(false);
  const [failed, setFailed] = useState(false);
  /** The clip hooks of "play my recording" (the shared player, see `playLocalFile`). */
  const clip = useRef<{ onStart: () => void; onEnd: () => void } | null>(null);
  const autoStop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uri = useRef<string | null>(null);

  const releasePlayer = useCallback(() => {
    stopClipIfOwned(clip.current);
    clip.current = null;
    setPlayingMine(false);
  }, []);

  const stop = useCallback(async () => {
    if (autoStop.current) clearTimeout(autoStop.current);
    autoStop.current = null;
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
  }, [recorder]);

  const start = useCallback(async () => {
    setFailed(false);
    releasePlayer();
    armed.current = true;
    try {
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      recorder.record();
      setPhase('recording');
      autoStop.current = setTimeout(() => void stop(), MAX_RECORDING_MS);
    } catch {
      setPhase('idle');
      setFailed(true);
    }
  }, [recorder, releasePlayer, stop]);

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

  /** True from the moment `start` switches the audio mode to recording until `stop` has put it back. */
  const armed = useRef(false);
  const recorderRef = useRef(recorder);
  recorderRef.current = recorder;
  useEffect(
    () => () => {
      if (autoStop.current) clearTimeout(autoStop.current);
      releasePlayer();
      // Left the exercise while recording: stop the recorder and put the playback audio mode back (iOS would keep
      // the earpiece route and quiet clips otherwise).
      if (armed.current) {
        try {
          void Promise.resolve(recorderRef.current.stop()).catch(() => {});
        } catch {
          // ignore
        }
        restorePlaybackMode();
      }
    },
    [releasePlayer],
  );

  /** The file of the current recording ('recorded'), or null. */
  const recorded = useCallback(() => uri.current, []);

  return { phase, start, stop, playMine, playingMine, reset, failed, recorded };
}
