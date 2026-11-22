import type { ArText } from '@app/content-schema';
import { itemsForArabic, resolveGender, textVoices, ttsClipFor, type TtsText } from '@app/core';
import { createAudioPlayer, setAudioModeAsync, type AudioPlayer } from 'expo-audio';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { course, lexicon, useAppStore } from '@/data';
import { localClipUri } from '@/data/packs/store';
import { e2ePlain } from '@/features/lesson/e2e';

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
  /**
   * Gender of the character speaking (dialogue lines): picks that character's voice. Omit for everything else. Dialogues
   * and stories pass what core `lineVoices` gives a speaker (this, `dialogueJiimVoice`, `characterId`).
   */
  speakerGender?: 'm' | 'f';
  /** The character has a line with ج elsewhere in this dialogue: all his lines use the same (Rami) voice. */
  dialogueJiimVoice?: boolean;
  /** In a `characterVoices` unit (ADR 0015 §1a): the speaker's id, so the clip is that character's own (`char:<id>` key). */
  characterId?: string;
  /** Called once when this clip is over: `finished` false when it was cut off (another clip, a stop), true otherwise (also with no clip). */
  onEnd?: (finished: boolean) => void;
}

/**
 * Whether the exercise on screen belongs to a `characterVoices` unit (ADR 0015 §1a): a text's `speaker` (ADR 0015 §1b) is
 * then voiced by that character's own clip. The lesson player provides it from the exercise's lesson id; false elsewhere.
 */
export const CharacterVoicesContext = createContext(false);

const genderOfCharacter = (id: string): 'm' | 'f' | undefined => {
  const g = course.characters.find((c) => c.id === id)?.gender;
  return g === 'm' || g === 'f' ? g : undefined;
};

/**
 * The voice options of a play, best first: what the caller gave (a dialogue or story line), else the text's own `speaker`
 * (core `textVoices`: the rule tools/tts-azure/walk.mjs keys the clip by, in the voice mode of the lesson on screen, then
 * in the other mode for an exercise of another unit played in a warm-up or review), else none.
 */
function voiceOptions(source: TtsText, opts: PlayOptions, characterVoices: boolean): PlayOptions[] {
  if (opts.speakerGender !== undefined || opts.characterId !== undefined || !source.speaker) return [opts];
  return textVoices(source, genderOfCharacter, { characterVoices }).map((v) => ({ ...opts, speakerGender: v.speakerGender, characterId: v.characterId }));
}

/** Rate of the "slow" button on a bundled clip (the clips are already synthesized at -10%). */
const SLOW_RATE = 0.7;

/**
 * Rate of every other play, by the Settings speed (full scan #20, MTH-03): `fast` trains the ear for speech at real speed
 * (the audit's 1.15-1.3), `slow` helps at the start. The "slow" button keeps its own rate.
 */
export const SPEED_RATES = { slow: 0.85, normal: 1, fast: 1.2 } as const;

function playRate(slow: boolean): number {
  return slow ? SLOW_RATE : SPEED_RATES[useAppStore.getState().audioSpeed] ?? 1;
}

/**
 * Every playback request and how it was served, for the e2e (`window.__audioTrace` on web): `downloaded` = an Azure
 * clip from a content pack (native only), `bundled` = the Azure clip bundled in the app, `none` = no clip at all
 * (the device voice is never used: it reads Arabic as MSA). Recorded only in development and under the web e2e
 * harness (`window.__E2E_PLAIN__`), never in a release build.
 */
export const audioTrace: { text: string; via: 'downloaded' | 'bundled' | 'device' | 'none' }[] = [];
const TRACE_ON: boolean = __DEV__ || e2ePlain;
function trace(text: string, via: 'downloaded' | 'bundled' | 'device' | 'none'): void {
  if (!TRACE_ON) return;
  if (audioTrace.length < 5000) audioTrace.push({ text, via });
  if (typeof window !== 'undefined') (window as unknown as { __audioTrace?: typeof audioTrace }).__audioTrace = audioTrace;
}

/** Resolve a target to `{ itemId?, text }` for the addressee gender. Unknown item ids resolve to undefined. */
function resolveTarget(
  target: AudioTarget,
  gender: 'm' | 'f',
): { itemId?: string; text: string; heTranslit?: string; source: TtsText; noAudio?: boolean } | undefined {
  if (typeof target === 'string') {
    // An item id, or (feedback "correct answer") a bare Arabic string: map it to its lexicon item so the bundled clip is found.
    const id = lexicon[target] ? target : itemsForArabic([target], lexicon)[0];
    const item = id ? lexicon[id] : undefined;
    if (!item) return { text: target, source: { ar: target, heTranslit: '' } };
    const r = resolveGender(item.text, gender);
    return { itemId: id, text: r.ar, heTranslit: r.heTranslit, source: item.text };
  }
  const r = resolveGender(target, gender);
  // `audio: none` (ADR 0031 §4): an answer that ships without a clip; when no clip is found that is not a gap.
  return { itemId: itemsForArabic([r.ar], lexicon)[0], text: r.ar, heTranslit: r.heTranslit, source: target, ...(target.audio === 'none' ? { noAudio: true } : {}) };
}

/**
 * Audio backend: the pre-generated Azure neural-TTS mp3, a downloaded one (content packs, `localClipUri`) or else the
 * one bundled in the app (`ttsAssets`), both keyed by `ttsClipFor`, the same key tools/tts-azure/manifest.mjs
 * generates, played with expo-audio. There is no device-voice fallback. The phone's Arabic voice reads script as
 * Modern Standard Arabic, so a missing clip stays silent instead of inventing that pronunciation.
 */
/**
 * ONE player for the whole app, reused for every clip (`replace`). A player per clip leaks a native AudioTrack each
 * time (`remove()` only drops the JS registry entry): after ~30 clips Android refuses new tracks and all audio goes silent.
 */
let sharedPlayer: AudioPlayer | null = null;
let audioPlayersCreated = 0; // e2e asserts this stays 1 (a player per clip leaks native AudioTracks)
let currentHooks: ClipHooks | null = null;

function getPlayer(): AudioPlayer {
  if (!sharedPlayer) {
    const p = createAudioPlayer(null);
    audioPlayersCreated++;
    if (TRACE_ON && typeof window !== 'undefined') (window as unknown as { __audioPlayers?: number }).__audioPlayers = audioPlayersCreated;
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
  h?.onEnd(true);
}

/** Once per app run: bundled clips must play with the iPhone silent switch on and after a mic recording. */
let audioModeSet = false;
/** Resolves when the mode is set (at once when it already was). Never rejects. */
function ensurePlaybackMode(): Promise<void> {
  if (audioModeSet) return Promise.resolve();
  audioModeSet = true;
  try {
    return Promise.resolve(setAudioModeAsync({ allowsRecording: false, playsInSilentMode: true })).catch(() => {
      audioModeSet = false;
    });
  } catch {
    audioModeSet = false;
    return Promise.resolve();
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
  h.onEnd(false);
}

function stopSpeech(): void {
  stopClip();
}

/**
 * The hooks object of whoever started the clip now playing; a component stops only a clip it started itself. `onEnd` gets
 * true when the clip played to its end, false when it was cut off.
 */
type ClipHooks = { onStart: () => void; onEnd: (finished?: boolean) => void };

/** Stop the playing clip only when `hooks` started it (an unmounting component must not cut another one's clip). */
export function stopClipIfOwned(hooks: ClipHooks | null): void {
  if (hooks && currentHooks === hooks) stopClip();
}

/**
 * Put the playback audio mode back (after a mic recording was cut short, e.g. by leaving the exercise): the next clip
 * sets it again. On iOS `allowsRecording: true` would otherwise leave later clips quiet and on the earpiece.
 */
export function restorePlaybackMode(): Promise<void> {
  audioModeSet = false;
  return ensurePlaybackMode();
}

/**
 * Plays a local file (the learner's own recording) on the ONE shared player, like every clip: a player per press leaks a
 * native AudioTrack each time. Returns false when it could not start.
 */
export function playLocalFile(uri: string, hooks: ClipHooks): boolean {
  stopClip();
  ensurePlaybackMode();
  try {
    const p = getPlayer();
    currentHooks = hooks;
    p.replace(uri);
    p.setPlaybackRate(1, 'high');
    hooks.onStart();
    p.play();
    return true;
  } catch {
    currentHooks = null;
    return false;
  }
}

/** The listening earcons (docs/03-design-system.md §8 sfx.micOn / sfx.micOff; written by tools/sfx/earcons.mjs). */
const EARCONS = {
   
  on: require('../../../assets/sfx/mic-on.wav') as number,
   
  off: require('../../../assets/sfx/mic-off.wav') as number,
};
/** An earcon lasts 110 ms; this caps the wait for its end (a player that never reports it must not hold up the microphone). */
const EARCON_WAIT_MS = 600;

/**
 * Plays a listening earcon on the ONE shared player (it stops a clip still playing: the microphone must not record it).
 * Resolves when it has finished, at once with `prefs.audioOn` off. Never rejects.
 */
export function playEarcon(kind: 'on' | 'off'): Promise<void> {
  const done = new Promise<void>((resolve) => {
    if (!useAppStore.getState().prefs.audioOn) {
      // No earcon, but the mode still goes back to playback before the next clip (see `afterListening`).
      if (kind === 'off') return void restorePlaybackMode().then(resolve);
      return resolve();
    }
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(cap);
      resolve();
    };
    const cap = setTimeout(finish, EARCON_WAIT_MS);
    stopClip();
    const hooks: ClipHooks = { onStart: () => {}, onEnd: finish };
    currentHooks = hooks;
    const start = () => {
      // A clip started meanwhile wins: the earcon is not played over it.
      if (currentHooks !== hooks) return;
      try {
        const p = getPlayer();
        p.replace(EARCONS[kind]);
        p.setPlaybackRate(1, 'high');
        p.play();
      } catch {
        currentHooks = null;
        finish();
      }
    };
    // After listening, iOS may still be in the recording session (quiet, earpiece): put playback back first, and wait for it.
    // Android switches the audio route when the mode is set; doing it under a playing clip cut that clip (Ben, 2026-10-26).
    if (kind === 'off') void restorePlaybackMode().then(start);
    else void ensurePlaybackMode().then(start);
  });
  if (kind === 'off') {
    listenEnd = done.then(() => new Promise<void>((r) => setTimeout(r, LISTEN_SETTLE_MS)));
  }
  return done;
}

/** After the end earcon: time for the recognizer (another process on Android) to let go of the audio before a clip plays. */
const LISTEN_SETTLE_MS = 250;
let listenEnd: Promise<void> = Promise.resolve();

/**
 * Resolves once the last listening has fully ended: its end earcon played and the audio settled (at once when nothing is
 * pending). A clip that answers the learner's attempt starts after it, so the earcon, the audio-mode switch and the
 * recognizer letting go of the audio cannot stop or swallow it (Ben, 2026-10-26: the replay after speaking sometimes did
 * not play and sometimes was cut off). Never rejects.
 */
export function afterListening(): Promise<void> {
  return listenEnd;
}

/**
 * Plays the clip for `source`: a downloaded one if the content store has it, else the one bundled in the app. Returns how
 * it was served, or undefined (nothing started) when there is no clip or the player cannot be used.
 */
/** The clip key of `source` in one voice (`PlayOptions` as `voiceOptions` gives them). */
function keyFor(source: TtsText, gender: 'm' | 'f', v: PlayOptions): string {
  return ttsClipFor(source, gender, v.speakerGender, v.dialogueJiimVoice ?? false, v.characterId).key;
}

function playBundled(source: TtsText, gender: 'm' | 'f', slow: boolean, voices: readonly PlayOptions[], hooks: ClipHooks): 'downloaded' | 'bundled' | undefined {
  const candidates: { via: 'downloaded' | 'bundled'; asset: string | number }[] = [];
  for (const v of voices) {
    const key = keyFor(source, gender, v);
    const downloaded = localClipUri(key);
    if (downloaded !== undefined) candidates.push({ via: 'downloaded', asset: downloaded });
    const bundled = ttsAssets[key];
    if (bundled !== undefined) candidates.push({ via: 'bundled', asset: bundled });
  }
  if (candidates.length === 0) return undefined;
  ensurePlaybackMode();
  for (const { via, asset } of candidates) {
    try {
      const p = getPlayer();
      currentHooks = hooks;
      p.replace(asset);
      p.setPlaybackRate(playRate(slow), 'high');
      hooks.onStart();
      p.play();
      return via;
    } catch {
      // the downloaded file could not be played: try the bundled clip
      currentHooks = null;
    }
  }
  return undefined;
}

/**
 * Whether `play(target, opts)` would find a clip (downloaded or bundled) for the learner's gender, with the voice it would
 * use. AUD-01: a speaker button for a text no clip is keyed by (a typed answer sentence) is hidden instead of silent.
 */
function clipExists(target: AudioTarget, gender: 'm' | 'f', opts: PlayOptions, characterVoices: boolean): boolean {
  const resolved = resolveTarget(target, gender);
  if (!resolved) return false;
  return voiceOptions(resolved.source, opts, characterVoices).some((v) => {
    const key = keyFor(resolved.source, gender, v);
    return localClipUri(key) !== undefined || ttsAssets[key] !== undefined;
  });
}

function playClip(
  resolved: { text: string; heTranslit?: string; source: TtsText; noAudio?: boolean },
  gender: 'm' | 'f',
  voices: readonly PlayOptions[],
  hooks: ClipHooks,
): void {
  stopSpeech();
  const slow = voices[0]?.slow ?? false;
  const via = playBundled(resolved.source, gender, slow, voices, hooks);
  if (via) return trace(resolved.text, via);
  if (!resolved.noAudio) trace(resolved.text, 'none');
  hooks.onEnd(true);
}

/**
 * `play(text | itemId, { slow })`. Respects `prefs.audioOn` (no-op when off). Never throws, also on web.
 * `playing` is true while a clip started by this hook instance is audible.
 */
export function useArabicAudio() {
  const audioOn = useAppStore((s) => s.prefs.audioOn);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const characterVoices = useContext(CharacterVoicesContext);
  const [playing, setPlaying] = useState(false);
  const mounted = useRef(true);
  /** The clip this hook instance started last (see `stopClipIfOwned`). */
  const own = useRef<ClipHooks | null>(null);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      stopClipIfOwned(own.current);
    };
  }, []);

  const play = useCallback(
    (target: AudioTarget, opts?: PlayOptions) => {
      if (!audioOn) return opts?.onEnd?.(true);
      const resolved = resolveTarget(target, gender);
      if (!resolved) {
        trace(typeof target === 'string' ? target : target.ar, 'none');
        return opts?.onEnd?.(true);
      }
      const set = (v: boolean) => mounted.current && setPlaying(v);
      const hooks: ClipHooks = {
        onStart: () => set(true),
        onEnd: (finished) => {
          set(false);
          opts?.onEnd?.(finished ?? true);
        },
      };
      own.current = hooks;
      playClip(resolved, gender, voiceOptions(resolved.source, opts ?? {}, characterVoices), hooks);
    },
    [audioOn, gender, characterVoices],
  );

  const stop = useCallback(() => {
    stopClipIfOwned(own.current);
    if (mounted.current) setPlaying(false);
  }, []);

  /** Whether `play(target, opts)` has a clip to play (see `clipExists`); independent of `prefs.audioOn`. */
  const hasClip = useCallback(
    (target: AudioTarget, opts?: PlayOptions) => clipExists(target, gender, opts ?? {}, characterVoices),
    [gender, characterVoices],
  );

  /**
   * An answer that ships without a clip on purpose (`audio: none`, ADR 0031 §4) and has none from another line either:
   * its speaker buttons are left out.
   */
  const silentByDesign = useCallback(
    (target: AudioTarget, opts?: PlayOptions) => typeof target !== 'string' && target.audio === 'none' && !clipExists(target, gender, opts ?? {}, characterVoices),
    [gender, characterVoices],
  );

  return { play, stop, playing, enabled: audioOn, hasClip, silentByDesign };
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
