import type { ArText } from '@app/content-schema';
import { itemsForArabic, phoneticArabicFromTranslit, resolveGender } from '@app/core';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

import { lexicon, useAppStore } from '@/data';

/** What can be played: an authored Arabic text, or a lexicon item id ("c.marhaba"). */
export type AudioTarget = ArText | string;

export interface PlayOptions {
  slow?: boolean;
}

/** Resolve a target to `{ itemId?, text }` for the addressee gender. Unknown item ids resolve to undefined. */
function resolveTarget(
  target: AudioTarget,
  gender: 'm' | 'f',
): { itemId?: string; text: string; heTranslit?: string } | undefined {
  if (typeof target === 'string') {
    const item = lexicon[target];
    if (!item) return undefined;
    const r = resolveGender(item.text, gender);
    return { itemId: target, text: r.ar, heTranslit: r.heTranslit };
  }
  const r = resolveGender(target, gender);
  return { itemId: itemsForArabic([r.ar], lexicon)[0], text: r.ar, heTranslit: r.heTranslit };
}

/**
 * PLACEHOLDER audio backend.
 *
 * No recorded audio ships in the repo yet. Until it does, every clip is synthesized on the device with
 * expo-speech (language 'ar'; rate 0.5 for "slow"). This is the ONE function to replace later: look up the
 * bundled file for `itemId` (+ speed) and play it with expo-audio, falling back to TTS only when an item
 * has no recording (and then mark it "קול סינתטי", docs/screens/lesson-player.md §4.3).
 */
function stopSpeech(): void {
  try {
    void Promise.resolve(Speech.stop()).catch(() => undefined);
  } catch {
    // ignore: nothing was speaking / unsupported
  }
}

function playClip(
  _itemId: string | undefined,
  text: string,
  heTranslit: string | undefined,
  slow: boolean,
  hooks: { onStart: () => void; onEnd: () => void },
): void {
  stopSpeech();
  try {
    // STOPGAP until native recordings (ADR 0002 / 02-architecture audio row): the device voice reads Arabic script as
    // MSA (maʿa as-salāmah, q, final -at). `heTranslit` encodes the dialect, so speak a phonetic respelling of it.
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
      playClip(resolved.itemId, resolved.text, resolved.heTranslit, opts?.slow ?? false, { onStart: () => set(true), onEnd: () => set(false) });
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
