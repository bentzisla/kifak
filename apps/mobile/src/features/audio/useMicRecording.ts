import {
  RecordingPresets,
  createAudioPlayer,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  type AudioPlayer,
} from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';

import { playPlayer } from './useArabicAudio';

export type MicPermission = 'checking' | 'granted' | 'unavailable';

const PERMISSION_TIMEOUT_MS = 2500;
const MAX_RECORDING_MS = 8000;

/**
 * Asks for microphone permission once on mount. 'unavailable' covers denied, unsupported (web without
 * getUserMedia / no device) and a permission prompt that never resolves: the caller then shows only the
 * self-check buttons (docs/screens/lesson-player.md §3 G, "נפילה שקטה").
 */
export function useMicPermission(enabled: boolean): MicPermission {
  const [state, setState] = useState<MicPermission>(enabled ? 'checking' : 'unavailable');
  useEffect(() => {
    if (!enabled) {
      setState('unavailable');
      return;
    }
    let done = false;
    const finish = (s: MicPermission) => {
      if (!done) {
        done = true;
        setState(s);
      }
    };
    const timer = setTimeout(() => finish('unavailable'), PERMISSION_TIMEOUT_MS);
    requestRecordingPermissionsAsync()
      .then((r) => finish(r.granted ? 'granted' : 'unavailable'))
      .catch(() => finish('unavailable'))
      .finally(() => clearTimeout(timer));
    return () => {
      done = true;
      clearTimeout(timer);
    };
  }, [enabled]);
  return state;
}

export type MicPhase = 'idle' | 'recording' | 'recorded';

/**
 * Record-and-compare: record the learner, play the recording back. The file is temporary and never uploaded
 * or stored. Call only from a component that is mounted once permission is 'granted' (the recorder hook is
 * created unconditionally).
 */
export function useMicRecording() {
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const [phase, setPhase] = useState<MicPhase>('idle');
  const [playingMine, setPlayingMine] = useState(false);
  const [failed, setFailed] = useState(false);
  const player = useRef<AudioPlayer | null>(null);
  const autoStop = useRef<ReturnType<typeof setTimeout> | null>(null);
  const uri = useRef<string | null>(null);

  const releasePlayer = useCallback(() => {
    try {
      player.current?.remove();
    } catch {
      // ignore
    }
    player.current = null;
    setPlayingMine(false);
  }, []);

  const stop = useCallback(async () => {
    if (autoStop.current) clearTimeout(autoStop.current);
    autoStop.current = null;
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
    try {
      const p = createAudioPlayer(uri.current);
      player.current = p;
      p.addListener('playbackStatusUpdate', (s) => {
        if (s.didJustFinish) setPlayingMine(false);
      });
      setPlayingMine(true);
      playPlayer(p);
    } catch {
      setPlayingMine(false);
    }
  }, [releasePlayer]);

  /** "לנסות שוב": drop the recording and go back to idle. */
  const reset = useCallback(() => {
    releasePlayer();
    uri.current = null;
    setFailed(false);
    setPhase('idle');
  }, [releasePlayer]);

  useEffect(
    () => () => {
      if (autoStop.current) clearTimeout(autoStop.current);
      releasePlayer();
    },
    [releasePlayer],
  );

  return { phase, start, stop, playMine, playingMine, reset, failed };
}
