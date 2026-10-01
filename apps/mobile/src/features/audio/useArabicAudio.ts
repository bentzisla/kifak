import type { ArText } from '@app/content-schema';
import { itemsForArabic, phoneticArabicFromTranslit, resolveGender, ttsClipFor, type TtsText } from '@app/core';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { lexicon, useAppStore } from '@/data';

import { ttsAssets } from './ttsAssets';

/** What can be played: an authored Arabic text, or a lexicon item id ("c.marhaba"). */
export type AudioTarget = ArText | string;

export interface PlayOptions {
  slow?: boolean;
  /** Gender of the character speaking (dialogue lines): picks that character's Azure voice. Omit for everything else. */
  speakerGender?: 'm' | 'f';
}

/** Rate of the "slow" button on a bundled clip (the clips are already synthesized at -10%). */
const SLOW_RATE = 0.7;

/** Resolve a target to `{ itemId?, text }` for the addressee gender. Unknown item ids resolve to undefined. */
function resolveTarget(
  target: AudioTarget,
  gender: 'm' | 'f',
): { itemId?: string; text: string; heTranslit?: string; source: TtsText } | undefined {
  if (typeof target === 'string') {
    const item = lexicon[target];
    if (!item) return undefined;
    const r = resolveGender(item.text, gender);
    return { itemId: target, text: r.ar, heTranslit: r.heTranslit, source: item.text };
  }
  const r = resolveGender(target, gender);
  return { itemId: itemsForArabic([r.ar], lexicon)[0], text: r.ar, heTranslit: r.heTranslit, source: target };
}

/**
 * Audio backend. Preferred: the pre-generated Azure neural-TTS mp3 bundled in the app (`ttsAssets`, keyed by
 * `ttsClipFor`, the same key tools/tts-azure/manifest.mjs generates), played with expo-audio. Fallback, for any
 * utterance without a bundled clip (not generated yet, or web without the asset): the device voice via expo-speech.
 */
let clipPlayer: AudioPlayer | null = null;

/** Once per app run: bundled clips must play with the iPhone silent switch on and after a mic recording. */
let audioModeSet = false;
function ensurePlaybackMode(): void {
  if (audioModeSet) return;
  audioModeSet = true;
  try {
    void Promise.resolve(setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true })).catch(() => {
      audioModeSet = false;
    });
  } catch {
    audioModeSet = false;
  }
}

function stopClip(): void {
  const p = clipPlayer;
  clipPlayer = null;
  if (!p) return;
  try {
    p.pause();
    p.remove();
  } catch {
    // already released
  }
}

function stopSpeech(): void {
  stopClip();
  try {
    void Promise.resolve(Speech.stop()).catch(() => undefined);
  } catch {
    // ignore: nothing was speaking / unsupported
  }
}

/** Plays a bundled clip; returns false (nothing started) when there is none or the player cannot be created. */
function playBundled(source: TtsText, gender: 'm' | 'f', slow: boolean, speakerGender: 'm' | 'f' | undefined, hooks: { onStart: () => void; onEnd: () => void }): boolean {
  const asset = ttsAssets[ttsClipFor(source, gender, speakerGender).key];
  if (asset === undefined) return false;
  ensurePlaybackMode();
  try {
    const p = createAudioPlayer(asset);
    clipPlayer = p;
    const finish = () => {
      if (clipPlayer === p) {
        clipPlayer = null;
        try {
          p.remove();
        } catch {
          // ignore
        }
      }
      hooks.onEnd();
    };
    p.addListener('playbackStatusUpdate', (s) => {
      if (s.didJustFinish) finish();
    });
    if (slow) p.setPlaybackRate(SLOW_RATE, 'high');
    hooks.onStart();
    p.play();
    return true;
  } catch {
    stopClip();
    return false;
  }
}

function playClip(
  resolved: { text: string; heTranslit?: string; source: TtsText },
  gender: 'm' | 'f',
  opts: PlayOptions,
  hooks: { onStart: () => void; onEnd: () => void },
): void {
  stopSpeech();
  const slow = opts.slow ?? false;
  if (playBundled(resolved.source, gender, slow, opts.speakerGender, hooks)) return;
  try {
    // Fallback: the device voice reads Arabic script as MSA (maʿa as-salāmah, q, final -at). `heTranslit` encodes
    // the dialect, so speak a phonetic respelling of it.
    const { text, heTranslit } = resolved;
    const spoken = heTranslit ? phoneticArabicFromTranslit(heTranslit) || text : text;
    Speech.speak(spoken, {
      language: 'ar',
      rate: slow ? 0.5 : 1,
      onStart: hooks.onStart,
      onDone: hooks.onEnd,
      onStopped: hooks.onEnd,
      onError: hooks.onEnd,
    });
  } catch {
    // Web without speechSynthesis, or no Arabic voice: never throw into the UI.
    hooks.onEnd();
  }
}

/**
 * `play(text | itemId, { slow })`. Respects `prefs.audioOn` (no-op when off). Never throws, also on web.
 * `playing` is true while a clip started by this hook instance is audible.
 */
export function useArabicAudio() {
  const audioOn = useAppStore((s) => s.prefs.audioOn);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const [playing, setPlaying] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopSpeech();
    };
  }, []);

  const play = useCallback(
    (target: AudioTarget, opts?: PlayOptions) => {
      if (!audioOn) return;
      const resolved = resolveTarget(target, gender);
      if (!resolved) return;
      const set = (v: boolean) => mounted.current && setPlaying(v);
      playClip(resolved, gender, opts ?? {}, { onStart: () => set(true), onEnd: () => set(false) });
    },
    [audioOn, gender],
  );

  const stop = useCallback(() => {
    stopSpeech();
    if (mounted.current) setPlaying(false);
  }, []);

  return { play, stop, playing, enabled: audioOn };
}

/** Plays `target` once when the component mounts (not with a screen reader on: docs §9). */
export function useAutoPlayOnce(target: AudioTarget | undefined) {
  const { play } = useArabicAudio();
  const playRef = useRef(play);
  playRef.current = play;
  useEffect(() => {
    if (target === undefined) return;
    let cancelled = false;
    const run = async () => {
      let screenReader = false;
      try {
        screenReader = await AccessibilityInfo.isScreenReaderEnabled();
      } catch {
        // ignore
      }
      if (!cancelled && !screenReader) playRef.current(target);
    };
    const t = setTimeout(run, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // Once per mount: the exercise component is re-keyed per queue entry.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
}
