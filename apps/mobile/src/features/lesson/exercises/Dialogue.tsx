import type { DialogueLine } from '@app/content-schema';
import { checkAnswer, heG, resolveGender, type CheckResult, type SimpleAnswer } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { course, lexicon } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Button, Icon, ProgressBar, radius, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { ChoiceList } from '../components/ChoiceList';
import { alignStart, rowFromRight } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { SpeakFlow } from '../components/SpeakFlow';
import { TileBuilder, type TileSpec } from '../components/TileBuilder';
import { correctHaptic, wrongHaptic } from '../haptics';
import { seededShuffle, translitByWord, words } from '../text';
import type { ExerciseProps } from '../types';
import { Avatar, SceneHeader, speakerTint, type CharacterLike } from './dialogue/parts';

const TYPING_MS = 700;
const RIGHT_FEEDBACK_MS = 900;
const WRONG_FEEDBACK_MS = 2200;
const AUDIO_START_CHECK_MS = 450;
const AUDIO_HARD_CAP_MS = 10000;

/** Minimum time a character line stays on screen: ~1.2 s + 60 ms per Arabic character, capped at 4 s. */
export const readingDelayMs = (arabic: string) => Math.min(4000, 1200 + 60 * arabic.length);

type Colors = ReturnType<typeof useTheme>['theme']['colors'];

/**
 * dialogue: a two-person chat (learner + one character). Character turns sit at the start edge (right in RTL);
 * the learner's turns sit at the end. Every bubble is labelled with the speaker's name and avatar. A scene
 * header highlights who is speaking. Character lines type, play, then wait for audio + a reading delay, or
 * skip ahead on "הבא" / a tap (`dialogue-next`). Learner `userTask` lines wait for select / tiles / speak.
 * Each user line gets in-bubble ✓/✗; the whole dialogue is graded once at the end.
 */
export function Dialogue({ exercise, gender, showTranslit, onAnswerChange, disabled, skipSpeaking, onIntraProgress }: ExerciseProps<'dialogue'>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { play, playing } = useArabicAudio();
  const lines = exercise.lines;
  const [cur, setCur] = useState(0);
  const [phase, setPhase] = useState<'typing' | 'shown'>('typing');
  const [minDone, setMinDone] = useState(false);
  const [audioDone, setAudioDone] = useState(false);
  const [answers, setAnswers] = useState<SimpleAnswer[]>([]);
  const [results, setResults] = useState<Record<number, CheckResult | 'skipped'>>({});
  const reported = useRef(false);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const audioStarted = useRef(false);
  const showNow = useRef<() => void>(() => undefined);

  const characterOf = (speaker: string) => course.characters.find((ch) => ch.id === speaker);
  const speakerGenderOf = (speaker: string): 'm' | 'f' | undefined => {
    const g = characterOf(speaker)?.gender;
    return g === 'm' || g === 'f' ? g : undefined;
  };
  const learnerLabel = heG('{אתה|את}', gender);
  const nameOf = (speaker: string) => (speaker === 'user' ? learnerLabel : (characterOf(speaker)?.nameHe ?? speaker));

  const cast = useMemo<CharacterLike[]>(() => {
    const ids: string[] = [];
    for (const l of lines) if (l.speaker !== 'user' && !ids.includes(l.speaker)) ids.push(l.speaker);
    return ids.map((id) => {
      const ch = course.characters.find((x) => x.id === id);
      return ch ?? { id, nameHe: id, descriptionHe: '', gender: 'm' as const };
    });
  }, [lines]);

  const line: DialogueLine | undefined = lines[cur];
  const isTask = !!line && line.speaker === 'user' && line.userTask !== undefined;
  const isDone = cur >= lines.length;
  const isCharLine = !!line && line.speaker !== 'user';
  const currentSpeaker = isDone ? undefined : line?.speaker;

  useEffect(() => {
    setMinDone(false);
    setAudioDone(false);
    audioStarted.current = false;
    if (!line || isTask) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let shown = false;
    const show = () => {
      if (shown) return;
      shown = true;
      setPhase('shown');
      if (line.speaker !== 'user') play(line.text, { speakerGender: speakerGenderOf(line.speaker) });
      timers.push(setTimeout(() => setMinDone(true), readingDelayMs(resolveGender(line.text, gender).ar)));
      timers.push(
        setTimeout(() => {
          if (playingRef.current) audioStarted.current = true;
          else setAudioDone(true);
        }, AUDIO_START_CHECK_MS),
      );
      timers.push(setTimeout(() => setAudioDone(true), AUDIO_HARD_CAP_MS));
    };
    showNow.current = show;
    if (isCharLine) {
      setPhase('typing');
      timers.push(setTimeout(show, TYPING_MS));
    } else show();
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

  useEffect(() => {
    if (!playing && audioStarted.current) setAudioDone(true);
  }, [playing]);

  const advance = () => setCur((x) => x + 1);

  useEffect(() => {
    const ratio = lines.length === 0 ? 1 : Math.min(1, (isDone ? lines.length : cur + 1) / lines.length);
    onIntraProgress?.(ratio);
  }, [cur, isDone, lines.length, onIntraProgress]);

  useEffect(() => {
    if (line && !isTask && phase === 'shown' && minDone && audioDone) advance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, minDone, audioDone, cur]);

  const onNext = () => {
    if (!line || isTask) return;
    if (phase === 'typing') showNow.current();
    else advance();
  };

  useEffect(() => {
    if (isDone && !reported.current) {
      reported.current = true;
      onAnswerChange({ kind: 'dialogue', lines: answers });
    }
  }, [isDone, answers, onAnswerChange]);

  const commit = (answer: SimpleAnswer, skipped = false) => {
    if (!line) return;
    const index = cur;
    const res = checkAnswer(
      { kind: 'dialogue', lines: [line] },
      { kind: 'dialogue', lines: [answer] },
      { addressGender: gender, lexicon },
    ).lines![0]!;
    setAnswers((a) => [...a, answer]);
    setResults((r) => ({ ...r, [index]: skipped ? 'skipped' : res }));
    if (!skipped) (res.verdict === 'wrong' ? wrongHaptic : correctHaptic)();
    setTimeout(() => setCur((x) => x + 1), skipped ? 300 : res.verdict === 'wrong' ? WRONG_FEEDBACK_MS : RIGHT_FEEDBACK_MS);
  };

  useEffect(() => {
    if (isTask && line?.userTask === 'speak' && skipSpeaking && results[cur] === undefined) {
      commit({ kind: 'self', ok: true }, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, skipSpeaking]);

  const answered = (i: number) => results[i] !== undefined;
  const shownCount = Math.min(cur + 1, lines.length);
  const typingNow = isCharLine && phase === 'typing' && !isDone;
  const firstName = cast[0]?.nameHe;
  const charPlaying = !!isCharLine && phase === 'shown' && playing;

  return (
    <View style={styles.wrap}>
      <Prompt>{`שיחה עם ${firstName ?? 'דמות'}`}</Prompt>
      <View style={styles.progress} testID="dialogue-progress">
        <ProgressBar ratio={lines.length === 0 ? 1 : Math.min(1, (isDone ? lines.length : cur + 1) / lines.length)} variant="thin" />
        <AppText variant="heCaption" color="textSecondary">
          {`${Math.min(lines.length, isDone ? lines.length : cur + 1)} מתוך ${lines.length}`}
        </AppText>
      </View>
      <SceneHeader cast={cast} learnerLabel={learnerLabel} currentSpeaker={currentSpeaker} />
      <Pressable onPress={onNext} accessibilityLabel="הבא" style={styles.chat} disabled={!line || isTask}>
        {lines.slice(0, shownCount).map((l, i) => {
          const mine = l.speaker === 'user';
          const isLast = i === cur;
          if (isLast && typingNow) {
            return (
              <TypingRow
                key={i}
                id={l.speaker}
                name={nameOf(l.speaker)}
                gender={speakerGenderOf(l.speaker)}
                colors={c}
              />
            );
          }
          const pendingTask = mine && l.userTask !== undefined && !answered(i);
          const res = results[i];
          const shownText = mine && l.userTask === 'select' && l.options && l.answer !== undefined ? l.options[l.answer]! : l.text;
          const live = isLast && !mine && charPlaying;
          return (
            <Turn
              key={i}
              index={i}
              mine={mine}
              name={nameOf(l.speaker)}
              speakerId={l.speaker}
              pending={pendingTask}
              hintHe={pendingTask ? l.hintHe : undefined}
              gender={gender}
              showTranslit={showTranslit}
              text={shownText}
              compact={!isLast}
              playing={live}
              result={res}
              colors={c}
              onReplay={!mine ? () => play(l.text, { speakerGender: speakerGenderOf(l.speaker) }) : undefined}
            />
          );
        })}
      </Pressable>
      {line && !isTask && !isDone && <Button title="הבא" variant="secondary" onPress={onNext} testID="dialogue-next" />}
      {isTask && line && !answered(cur) && (
        <View style={styles.task} testID="dialogue-task">
          <TaskArea
            key={cur}
            line={line}
            gender={gender}
            showTranslit={showTranslit}
            disabled={disabled}
            onCommit={commit}
            skipSpeaking={!!skipSpeaking}
          />
        </View>
      )}
    </View>
  );
}

function TypingRow({ id, name, gender, colors }: { id: string; name: string; gender?: 'm' | 'f'; colors: Colors }) {
  const typing = gender === 'f' ? 'מקלידה…' : 'מקליד…';
  return (
    <View style={[styles.turn, { alignSelf: alignStart }]} testID="dialogue-typing">
      <View style={styles.charRow}>
        <Avatar id={id} label={name} size={36} talking />
        <View style={[styles.bubble, styles.typingBubble, { backgroundColor: colors.bgSunken, borderColor: colors.border }]}>
          <AppText variant="heCaption" style={{ color: speakerTint(id, colors), fontWeight: '700' }}>
            {name}
          </AppText>
          <AppText variant="heCaption" color="textSecondary">
            {typing}
          </AppText>
        </View>
      </View>
    </View>
  );
}

function Turn({
  index,
  mine,
  name,
  speakerId,
  pending,
  hintHe,
  gender,
  showTranslit,
  text,
  compact,
  playing,
  result,
  colors,
  onReplay,
}: {
  index: number;
  mine: boolean;
  name: string;
  speakerId: string;
  pending: boolean;
  hintHe?: string;
  gender: ExerciseProps['gender'];
  showTranslit: boolean;
  text: DialogueLine['text'];
  compact: boolean;
  playing: boolean;
  result: CheckResult | 'skipped' | undefined;
  colors: Colors;
  onReplay?: () => void;
}) {
  const tint = speakerTint(speakerId, colors);
  const side = mine ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart;
  const verdict = result && result !== 'skipped' ? result.verdict : undefined;
  const border =
    verdict === 'wrong' ? colors.error : verdict === 'correct' ? colors.success : pending ? colors.outline : playing ? colors.primary : tint;
  const bg = mine ? colors.primarySoft : playing ? colors.primarySoft : colors.surface;
  const inner = (
    <View
      style={[
        styles.bubble,
        {
          backgroundColor: bg,
          borderColor: border,
          borderStyle: pending ? 'dashed' : 'solid',
          borderStartWidth: mine ? 2 : 4,
          borderEndWidth: mine ? 4 : 2,
        },
      ]}
    >
      <AppText variant="heCaption" testID={`dialogue-speaker-${index}`} style={{ color: tint, fontWeight: '700' }}>
        {name}
      </AppText>
      {pending ? (
        <View style={{ gap: space.s2 }}>
          <AppText variant="heSmall" color="textSecondary">
            התור שלכם…
          </AppText>
          {hintHe ? (
            <AppText variant="heBody" testID={`dialogue-hint-${index}`}>
              {heG(hintHe, gender)}
            </AppText>
          ) : null}
        </View>
      ) : (
        <View style={{ gap: space.s2 }}>
          <ArabicBlock text={text} gender={gender} showTranslit={showTranslit} size={compact ? 'S' : 'M'} align="start" glossable />
          {onReplay ? (
            <Pressable
              onPress={onReplay}
              accessibilityRole="button"
              accessibilityLabel={`השמעה, ${name}`}
              hitSlop={10}
              testID={`dialogue-replay-${index}`}
              style={styles.replay}
            >
              <Icon name="speaker" size={22} color={playing ? 'primary' : tint} />
              <AppText variant="heCaption" color="textSecondary">
                השמעה
              </AppText>
            </Pressable>
          ) : null}
        </View>
      )}
      {verdict && (
        <AppText variant="heSmall" style={{ color: verdict === 'wrong' ? colors.error : colors.success }}>
          {verdict === 'wrong' ? '✕ זו התשובה הנכונה' : '✓ נכון!'}
        </AppText>
      )}
    </View>
  );

  return (
    <View
      style={[styles.turn, { alignSelf: side }]}
      testID={`dialogue-turn-${index}`}
      accessibilityLabel={`${name}${pending ? ', התור שלכם' : ''}`}
    >
      <View style={mine ? styles.userRow : styles.charRow}>
        {!mine && <Avatar id={speakerId} label={name} size={36} talking={playing} />}
        {inner}
        {mine && <Avatar id={speakerId} label={name} size={36} talking={pending} />}
      </View>
    </View>
  );
}

interface TaskProps {
  line: DialogueLine;
  gender: ExerciseProps['gender'];
  showTranslit: boolean;
  disabled: boolean;
  skipSpeaking: boolean;
  onCommit: (a: SimpleAnswer) => void;
}

function TaskArea({ line, gender, showTranslit, disabled, skipSpeaking, onCommit }: TaskProps) {
  if (line.userTask === 'select') {
    return (
      <ChoiceList
        items={(line.options ?? []).map((o, i) => ({
          key: String(i),
          audio: o,
          node: <ArabicBlock text={o} gender={gender} showTranslit={showTranslit} size="S" />,
        }))}
        disabled={disabled}
        onChange={(index) => onCommit({ kind: 'choice', index })}
      />
    );
  }
  if (line.userTask === 'tile_build') return <LineTiles line={line} gender={gender} showTranslit={showTranslit} disabled={disabled} onCommit={onCommit} />;
  if (skipSpeaking) return null;
  return (
    <SpeakFlow
      nativeAudio={line.text}
      expected={[resolveGender(line.text, gender).ar]}
      disabled={disabled}
      onSelfOk={() => onCommit({ kind: 'self', ok: true })}
      onStt={(transcript) => onCommit({ kind: 'stt', transcript })}
    />
  );
}

function LineTiles({ line, gender, showTranslit, disabled, onCommit }: Omit<TaskProps, 'skipSpeaking'>) {
  const target = resolveGender(line.text, gender);
  const distractors = line.distractors ?? [];
  const [placed, setPlaced] = useState<string[] | undefined>();
  const tiles = useMemo<TileSpec[]>(() => {
    const tr = translitByWord(target, gender, distractors);
    return seededShuffle([...words(target.ar), ...distractors], target.ar).map((text) => ({ text, translit: showTranslit ? tr.get(text) : undefined }));
  }, [target, gender, distractors, showTranslit]);
  return (
    <View style={{ gap: space.s4, alignSelf: 'stretch' }}>
      <TileBuilder tiles={tiles} script="ar" disabled={disabled} onChange={setPlaced} />
      <Button title="בדיקה" fullWidth disabled={!placed || disabled} testID="line-check" onPress={() => placed && onCommit({ kind: 'tiles', tiles: placed })} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s4, alignSelf: 'stretch' },
  progress: { gap: space.s2, alignSelf: 'stretch' },
  chat: { gap: space.s4, alignSelf: 'stretch' },
  turn: { maxWidth: '92%', gap: space.s2 },
  charRow: { flexDirection: rowFromRight, alignItems: 'flex-end', gap: space.s2 },
  userRow: { flexDirection: rowFromRight, alignItems: 'flex-end', gap: space.s2 },
  bubble: {
    flexShrink: 1,
    borderWidth: 2,
    borderRadius: radius.md,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
    gap: space.s2,
  },
  typingBubble: { minWidth: 96 },
  replay: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2, alignSelf: 'flex-start', minHeight: 48 },
  task: { gap: space.s3, alignSelf: 'stretch' },
});
