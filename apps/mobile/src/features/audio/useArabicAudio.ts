import type { ArText } from '@app/content-schema';
import { itemsForArabic, resolveGender, ttsClipFor, type TtsText } from '@app/core';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { lexicon, useAppStore } from '@/data';

import { ttsAssets } from './ttsAssets';

/**
 * Chrome reports an unhandled rejection when `pause()` or `load()` cuts off an in-flight `play()`
 * (`AbortError: The play() request was interrupted by a call to pause()`). Speaker buttons and
 * dialogue replay do that on purpose. Swallow only that rejection so it is not a console error.
 */
function installInterruptedPlayGuard(): void {
  if (typeof HTMLMediaElement === 'undefined') return;
  const proto = HTMLMediaElement.prototype as HTMLMediaElement & { __levPlayGuard?: boolean };
  if (proto.__levPlayGuard) return;
  const original = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (this: HTMLMediaElement) {
    const pending = original.call(this);
    void pending.catch((err: unknown) => {
      const name = err !== null && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
      if (name !== 'AbortError') console.error(err);
    });
    return pending;
  };
  proto.__levPlayGuard = true;
}
installInterruptedPlayGuard();

/** What can be played: an authored Arabic text, or a lexicon item id ("c.marhaba"). */
export type AudioTarget = ArText | string;

export interface PlayOptions {
  slow?: boolean;
  /** Gender of the character speaking (dialogue lines): picks that character's Azure voice. Omit for everything else. */
  speakerGender?: 'm' | 'f';
}

/** Rate of the "slow" button on a bundled clip (the clips are already synthesized at -10%). */
const SLOW_RATE = 0.7;

/**
 * Every playback request and how it was served, for the e2e (`window.__audioTrace` on web): `bundled` = the Azure
 * clip, `none` = no bundled clip (the device voice is never used: it reads Arabic as MSA).
 */
export const audioTrace: { text: string; via: 'bundled' | 'device' | 'none' }[] = [];
function trace(text: string, via: 'bundled' | 'device' | 'none'): void {
  if (audioTrace.length < 5000) audioTrace.push({ text, via });
  if (typeof window !== 'undefined') (window as unknown as { __audioTrace?: typeof audioTrace }).__audioTrace = audioTrace;
}

/** Resolve a target to `{ itemId?, text }` for the addressee gender. Unknown item ids resolve to undefined. */
function resolveTarget(
  target: AudioTarget,
  gender: 'm' | 'f',
): { itemId?: string; text: string; heTranslit?: string; source: TtsText } | undefined {
  if (typeof target === 'string') {
    // An item id, or (feedback "correct answer") a bare Arabic string: map it to its lexicon item so the bundled clip is found.
    const id = lexicon[target] ? target : itemsForArabic([target], lexicon)[0];
    const item = id ? lexicon[id] : undefined;
    if (!item) return { text: target, source: { ar: target, heTranslit: '' } };
    const r = resolveGender(item.text, gender);
    return { itemId: id, text: r.ar, heTranslit: r.heTranslit, source: item.text };
  }
  const r = resolveGender(target, gender);
  return { itemId: itemsForArabic([r.ar], lexicon)[0], text: r.ar, heTranslit: r.heTranslit, source: target };
}

/**
 * Audio backend: the pre-generated Azure neural-TTS mp3 bundled in the app (`ttsAssets`, keyed by
 * `ttsClipFor`, the same key tools/tts-azure/manifest.mjs generates), played with expo-audio.
 * There is no device-voice fallback. The phone's Arabic voice reads script as Modern Standard Arabic,
 * so a missing clip stays silent instead of inventing that pronunciation.
 */
/**
 * ONE player for the whole app, reused for every clip (`replace`). A player per clip leaks a native AudioTrack each
 * time (`remove()` only drops the JS registry entry): after ~30 clips Android refuses new tracks and all audio goes silent.
 */
let sharedPlayer: AudioPlayer | null = null;
let audioPlayersCreated = 0; // e2e asserts this stays 1 (a player per clip leaks native AudioTracks)
let currentHooks: { onStart: () => void; onEnd: () => void } | null = null;

function getPlayer(): AudioPlayer {
  if (!sharedPlayer) {
    const p = createAudioPlayer(null);
    audioPlayersCreated++;
    if (typeof window !== 'undefined') (window as unknown as { __audioPlayers?: number }).__audioPlayers = audioPlayersCreated;
    p.addListener('playbackStatusUpdate', (st) => {
      if (st.didJustFinish) endClip();
    });
    sharedPlayer = p;
  }
  return sharedPlayer;
}

function endClip(): void {
  const h = currentHooks;
  currentHooks = null;
  h?.onEnd();
}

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
  const h = currentHooks;
  currentHooks = null;
  if (!h) return;
  try {
    sharedPlayer?.pause();
  } catch {
    // ignore
  }
  h.onEnd();
}

/**
 * expo-audio's web player calls `HTMLMediaElement.play()` and drops the promise. Pausing the shared
 * player for the next clip rejects that promise with AbortError, which the browser logs as a console
 * error. Catch only that interruption; any other rejection still surfaces.
 */
export function playPlayer(p: AudioPlayer): void {
  const media = (p as AudioPlayer & { media?: { play: () => Promise<void> } }).media;
  const nativePlay = media?.play;
  if (media && nativePlay) {
    media.play = () => {
      const pending = nativePlay.call(media);
      void Promise.resolve(pending).catch((err: unknown) => {
        const name = err && typeof err === 'object' && 'name' in err ? String((err as { name: unknown }).name) : '';
        if (name === 'AbortError') return;
        console.error(err);
      });
      return pending;
    };
  }
  p.play();
}

function stopSpeech(): void {
  stopClip();
}

/** Plays a bundled clip; returns false (nothing started) when there is none or the player cannot be used. */
function playBundled(source: TtsText, gender: 'm' | 'f', slow: boolean, speakerGender: 'm' | 'f' | undefined, hooks: { onStart: () => void; onEnd: () => void }): boolean {
  const asset = ttsAssets[ttsClipFor(source, gender, speakerGender).key];
  if (asset === undefined) return false;
  ensurePlaybackMode();
  try {
    const p = getPlayer();
    currentHooks = hooks;
    p.replace(asset);
    p.setPlaybackRate(slow ? SLOW_RATE : 1, 'high');
    hooks.onStart();
    playPlayer(p);
    return true;
  } catch {
    currentHooks = null;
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
  if (playBundled(resolved.source, gender, slow, opts.speakerGender, hooks)) return trace(resolved.text, 'bundled');
  trace(resolved.text, 'none');
  hooks.onEnd();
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
      if (!resolved) return trace(typeof target === 'string' ? target : target.ar, 'none');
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
