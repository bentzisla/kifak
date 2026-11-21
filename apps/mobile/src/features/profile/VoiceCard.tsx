import type { ArText } from '@app/content-schema';
import { heG, voiceCaptureOf, voiceOverview, type VoiceRecording } from '@app/core';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';

import { course, getUnit, useAppStore } from '@/data';
import { voiceStore } from '@/data/voice';
import { useArabicAudio } from '@/features/audio';
import { playLocalFile, stopClipIfOwned } from '@/features/audio/useArabicAudio';
import { CollapseControl } from '@/features/whatsNew/CollapseControl';
import { AppText, Button, Card, useTheme } from '@/ui';

import {
  EARLY_VS_NOW,
  PART_LABEL,
  PLAY_UNIT,
  STOP,
  VOICE_INTRO,
  VOICE_PRIVACY,
  VOICE_TITLE,
  datesLine,
  earlyVsNowLine,
  unitLine,
  unitNumbers,
  type VoicePart,
} from './voiceCopy';

/** Units shown before "show all". */
const COLLAPSED_UNITS = 3;
/** A breath between the clips of one sequence. */
const GAP_MS = 500;

type Step = { part: VoicePart } & ({ model: ArText } | { rec: VoiceRecording });

/** The model answer of a unit's final speak_respond (the clip the learner imitated), resolved for the addressee. */
function modelOf(unitId: string): ArText | undefined {
  const unit = getUnit(unitId);
  const c = unit ? voiceCaptureOf(unit) : undefined;
  const ex = c ? unit!.lessonsData.find((l) => l.id === c.lessonId)?.exercises[c.exerciseIndex] : undefined;
  return ex?.kind === 'speak_respond' ? ex.expected[0] : undefined;
}

/**
 * "הקול שלך" (ADR 0016 §4, §7 answer 4): the units with a kept recording of their final speak_respond. One tap plays the
 * native speaker's answer, then the learner's first and latest recordings; "פעם ועכשיו" plays the first recording of the
 * earliest unit next to the latest one of the latest unit. Everything plays on the one shared player. The recordings
 * stay on the device (data/voice). Hidden with no recordings, with the microphone setting off, or where they cannot be kept.
 */
export function VoiceCard() {
  const { theme } = useTheme();
  const micOn = useAppStore((s) => s.prefs.micOn);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const { play, stop: stopModel } = useArabicAudio();
  const [list, setList] = useState<VoiceRecording[]>([]);
  const [open, setOpen] = useState(false);
  const [playing, setPlaying] = useState<{ id: string; part: VoicePart } | null>(null);
  /** The running sequence; a new tap or leaving the screen bumps it, which ends the old one. */
  const run = useRef(0);
  const own = useRef<{ onStart: () => void; onEnd: (finished?: boolean) => void } | null>(null);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      if (voiceStore.available()) void voiceStore.list().then((l) => !cancelled && setList(l));
      return () => {
        cancelled = true;
        run.current++;
        stopModel();
        stopClipIfOwned(own.current);
        setPlaying(null);
      };
    }, [stopModel]),
  );
  useEffect(() => () => stopClipIfOwned(own.current), []);
  // A reset (or a store switch that wipes one) empties the list while Profile is open.
  useEffect(
    () =>
      voiceStore.onChange(() => {
        void voiceStore.list().then(setList);
      }),
    [],
  );

  const numbers = useMemo(() => unitNumbers(course.course.sections), []);
  const order = useMemo(() => [...numbers.keys()], [numbers]);
  const overview = useMemo(() => voiceOverview(list, order), [list, order]);

  if (!micOn || !voiceStore.available()) return null;
  // The screen opens from Me before anything was recorded: say what will be here instead of an empty page (UX audit 2026-11-21).
  if (overview.units.length === 0) {
    return (
      <Card variant="soft" testID="voice-empty">
        <AppText variant="heBody">עוד אין כאן הקלטות.</AppText>
        <AppText variant="heSmall" color="textSecondary" style={{ marginTop: theme.space.s2 }}>
          {heG('בתרגילי הדיבור נשמר מה שאמרת. כאן {תוכל|תוכלי} לשמוע את עצמך לצד ההקלטה המקורית, יחידה אחרי יחידה.', gender)}
        </AppText>
      </Card>
    );
  }

  const titleOf = (unitId: string) => unitLine(numbers.get(unitId), getUnit(unitId)?.titleHe ?? unitId);
  const shortOf = (unitId: string) => {
    const n = numbers.get(unitId);
    return n === undefined ? (getUnit(unitId)?.titleHe ?? unitId) : `יחידה ${n}`;
  };

  const playStep = (step: Step): Promise<boolean> =>
    new Promise((resolve) => {
      if ('model' in step) {
        play(step.model, { onEnd: resolve });
        return;
      }
      void voiceStore.uriOf(step.rec).then((uri) => {
        if (!uri) return resolve(true);
        const hooks = { onStart: () => {}, onEnd: (finished?: boolean) => resolve(finished ?? true) };
        own.current = hooks;
        if (!playLocalFile(uri, hooks)) resolve(true);
      });
    });

  const start = async (id: string, steps: Step[]) => {
    const mine = ++run.current;
    for (const [i, step] of steps.entries()) {
      if (run.current !== mine) return;
      if (i > 0) await new Promise((r) => setTimeout(r, GAP_MS));
      if (run.current !== mine) return;
      setPlaying({ id, part: step.part });
      const finished = await playStep(step);
      if (!finished) break;
    }
    if (run.current === mine) setPlaying(null);
  };
  const stop = () => {
    run.current++;
    stopModel();
    stopClipIfOwned(own.current);
    setPlaying(null);
  };
  const toggle = (id: string, steps: Step[]) => (playing?.id === id ? stop() : void start(id, steps));

  const units = [...overview.units].reverse(); // latest unit first
  const shown = open ? units : units.slice(0, COLLAPSED_UNITS);
  const evn = overview.earlyVsNow;

  return (
    <Card variant="raised" testID="profile-voice" style={{ gap: theme.space.s4 }}>
      <AppText variant="heH3" accessibilityRole="header">
        {VOICE_TITLE}
      </AppText>
      <AppText variant="heSmall" color="textSecondary">
        {VOICE_INTRO}
      </AppText>

      {evn ? (
        <View style={{ gap: theme.space.s2 }}>
          <Button
            testID="voice-early-vs-now"
            title={playing?.id === 'early-vs-now' ? STOP : EARLY_VS_NOW}
            size="sm"
            onPress={() =>
              toggle('early-vs-now', [
                { part: 'early', rec: evn.early },
                { part: 'now', rec: evn.now },
              ])
            }
          />
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>
            {playing?.id === 'early-vs-now' ? PART_LABEL[playing.part] : earlyVsNowLine(shortOf(evn.early.unitId), shortOf(evn.now.unitId))}
          </AppText>
        </View>
      ) : null}

      <View style={{ gap: theme.space.s4 }}>
        {shown.map((u) => {
          const model = modelOf(u.unitId);
          const steps: Step[] = [
            ...(model ? [{ part: 'model' as const, model }] : []),
            { part: 'first' as const, rec: u.first },
            ...(u.latest ? [{ part: 'latest' as const, rec: u.latest }] : []),
          ];
          const active = playing?.id === u.unitId;
          return (
            <View key={u.unitId} testID={`voice-unit-${u.unitId}`} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s4 }}>
              <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="heBodyStrong">{titleOf(u.unitId)}</AppText>
                <AppText variant="heSmall" color="textSecondary">
                  {active ? PART_LABEL[playing!.part] : datesLine(u.first.recordedAt, u.latest?.recordedAt)}
                </AppText>
              </View>
              <Button
                testID={`voice-play-${u.unitId}`}
                title={active ? STOP : PLAY_UNIT}
                variant="secondary"
                size="sm"
                accessibilityLabel={`${active ? STOP : PLAY_UNIT}: ${titleOf(u.unitId)}`}
                onPress={() => toggle(u.unitId, steps)}
              />
            </View>
          );
        })}
      </View>

      {units.length > COLLAPSED_UNITS ? (
        <CollapseControl title={open ? 'פחות יחידות' : `כל היחידות (${units.length})`} open={open} onToggle={() => setOpen((v) => !v)} testID="voice-more" variant="heBodyStrong" />
      ) : null}

      <AppText variant="heSmall" color="textSecondary" testID="voice-privacy">
        {VOICE_PRIVACY}
      </AppText>
    </Card>
  );
}
