import type { DialogueLine } from '@app/content-schema';
import { checkAnswer, heG, resolveGender, type CheckResult, type SimpleAnswer } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { course, lexicon } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Button, Icon, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { ChoiceList } from '../components/ChoiceList';
import { alignStart } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { SpeakFlow } from '../components/SpeakFlow';
import { TileBuilder, type TileSpec } from '../components/TileBuilder';
import { correctHaptic, wrongHaptic } from '../haptics';
import { seededShuffle, translitByWord, words } from '../text';
import type { ExerciseProps } from '../types';
import { Avatar, SceneHeader, speakerColor } from './dialogue/parts';

const TYPING_MS = 700;
const RIGHT_FEEDBACK_MS = 900;
const WRONG_FEEDBACK_MS = 2200;
const AUDIO_START_CHECK_MS = 450;
const AUDIO_HARD_CAP_MS = 10000;

/** Minimum time a character line stays on screen: ~1.2 s + 60 ms per Arabic character, capped at 4 s. */
export const readingDelayMs = (arabic: string) => Math.min(4000, 1200 + 60 * arabic.length);

type Colors = ReturnType<typeof useTheme>['theme']['colors'];

/**
 * dialogue: a paced chat. A scene header says who is talking; then ONE line at a time: a character's line shows
 * a "typing…" indicator, appears, plays, and the next line follows once the audio is done and the reading delay
 * has passed, or at once on "הבא" (testID `dialogue-next`) / a tap on the chat area. On the learner's turn
 * (`userTask`) the chat waits: `select` (tap an option), `tile_build` (own "בדיקה" button, testID `line-check`),
 * `speak` (record & compare flow, `self-ok`). Each user line gets immediate ✓/✗ feedback in its bubble, then the
 * chat moves on (a wrong line shows the correct text and does NOT repeat). Once every line is done the whole
 * dialogue answer is reported (`{kind:'dialogue', lines}`) and the shell grades it once and shows the summary sheet.
 */
export function Dialogue({ exercise, gender, showTranslit, onAnswerChange, disabled, skipSpeaking }: ExerciseProps<'dialogue'>) {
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

  const cast = useMemo(() => {
    const ids: string[] = [];
    for (const l of lines) if (l.speaker !== 'user' && !ids.includes(l.speaker)) ids.push(l.speaker);
    return ids.map((id) => course.characters.find((ch) => ch.id === id) ?? { id, nameHe: id, descriptionHe: '' });
  }, [lines]);

  const line: DialogueLine | undefined = lines[cur];
  const isTask = !!line && line.speaker === 'user' && line.userTask !== undefined;
  const isDone = cur >= lines.length;
  const isCharLine = !!line && line.speaker !== 'user';

  // Pace the current non-task line: typing -> shown (+audio) -> wait for audio and reading delay -> advance.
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
          else setAudioDone(true); // no audio (muted / no clip): nothing to wait for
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
    if (line && !isTask && phase === 'shown' && minDone && audioDone) advance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, minDone, audioDone, cur]);

  const onNext = () => {
    if (!line || isTask) return;
    if (phase === 'typing') showNow.current();
    else advance();
  };

  // Whole dialogue answered.
  useEffect(() => {
    if (isDone && !reported.current) {
      reported.current = true;
      onAnswerChange({ kind: 'dialogue', lines: answers });
    }
  }, [isDone, answers, onAnswerChange]);

  const commit = (answer: SimpleAnswer, skipped = false) => {
    if (!line) return;
    const index = cur;
    // Core grading of this single line (wrapped as a one-line dialogue): the UI never grades itself.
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

  // "I can't speak now": speak lines count as said.
  useEffect(() => {
    if (isTask && line?.userTask === 'speak' && skipSpeaking && results[cur] === undefined) {
      commit({ kind: 'self', ok: true }, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, skipSpeaking]);

  const answered = (i: number) => results[i] !== undefined;
  // Lines up to and including the current one are on screen; the current character line is a typing tag first.
  const shownCount = Math.min(cur + 1, lines.length);
  const typingNow = isCharLine && phase === 'typing' && !isDone;
  const firstName = cast[0]?.nameHe;

  return (
    <View style={styles.wrap}>
      <Prompt>{`שיחה עם ${firstName ?? 'דמות'}`}</Prompt>
      <SceneHeader cast={cast} learnerLabel={learnerLabel} borderColor={c.border} bg={c.surface} />
      <Pressable onPress={onNext} accessibilityLabel="הבא" style={styles.chat} disabled={!line || isTask}>
        {lines.slice(0, shownCount).map((l, i) => {
          const mine = l.speaker === 'user';
          const isLast = i === cur;
          if (isLast && typingNow) return <SpeakerTag key={i} id={l.speaker} name={nameOf(l.speaker)} mine={false} typing c={c} />;
          const pendingTask = mine && l.userTask !== undefined && !answered(i);
          const res = results[i];
          const shownText = mine && l.userTask === 'select' && l.options && l.answer !== undefined ? l.options[l.answer]! : l.text;
          const newSpeaker = i === 0 || lines[i - 1]!.speaker !== l.speaker;
          const side = mine ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart;
          const color = speakerColor(l.speaker);
          return (
            <View key={i} style={[styles.bubbleWrap, { alignSelf: side }]}>
              {newSpeaker && <SpeakerTag id={l.speaker} name={nameOf(l.speaker)} mine={mine} c={c} />}
              <View
                style={[
                  styles.bubble,
                  {
                    backgroundColor: mine ? c.primarySoft : c.surface,
                    borderColor: res && res !== 'skipped' ? (res.verdict === 'wrong' ? c.error : c.success) : mine ? c.border : color,
                    borderStyle: pendingTask ? 'dashed' : 'solid',
                  },
                ]}
              >
                {pendingTask ? (
                  <View style={{ gap: space.s2 }}>
                    <AppText variant="heSmall" color="textSecondary">
                      התור שלכם…
                    </AppText>
                    {l.hintHe ? (
                      <AppText variant="heBody" testID={`dialogue-hint-${i}`}>
                        {heG(l.hintHe, gender)}
                      </AppText>
                    ) : null}
                  </View>
                ) : (
                  <View style={styles.bubbleRow}>
                    <View style={{ flexShrink: 1 }}>
                      <ArabicBlock text={shownText} gender={gender} showTranslit={showTranslit} size={isLast ? 'M' : 'S'} glossable />
                    </View>
                    {!mine && (
                      <Pressable
                        onPress={() => play(l.text, { speakerGender: speakerGenderOf(l.speaker) })}
                        accessibilityRole="button"
                        accessibilityLabel="השמעה"
                        hitSlop={10}
                        testID={`dialogue-replay-${i}`}
                      >
                        <Icon name="speaker" size={20} color={color} />
                      </Pressable>
                    )}
                  </View>
                )}
                {res && res !== 'skipped' && (
                  <AppText variant="heSmall" style={{ color: res.verdict === 'wrong' ? c.error : c.success }}>
                    {res.verdict === 'wrong' ? '✕ זו התשובה הנכונה' : '✓ נכון!'}
                  </AppText>
                )}
              </View>
            </View>
          );
        })}
      </Pressable>
      {line && !isTask && !isDone && <Button title="הבא" variant="secondary" onPress={onNext} testID="dialogue-next" />}
      {isTask && line && !answered(cur) && (
        <TaskArea
          key={cur}
          line={line}
          gender={gender}
          showTranslit={showTranslit}
          disabled={disabled}
          onCommit={commit}
          skipSpeaking={!!skipSpeaking}
        />
      )}
    </View>
  );
}

function SpeakerTag({ id, name, mine, typing, c }: { id: string; name: string; mine: boolean; typing?: boolean; c: Colors }) {
  const side = mine ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart;
  return (
    <View style={[styles.tag, { alignSelf: side }]} testID={typing ? 'dialogue-typing' : undefined}>
      <Avatar id={id} label={name} size={24} />
      <AppText variant="heCaption" style={{ color: speakerColor(id), fontWeight: '700' }}>
        {name}
      </AppText>
      {typing && (
        <AppText variant="heCaption" color="textSecondary">
          מקליד…
        </AppText>
      )}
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
  chat: { gap: space.s3, alignSelf: 'stretch' },
  tag: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  bubbleWrap: { maxWidth: '88%', gap: space.s2 },
  bubble: { borderWidth: 2, borderRadius: 18, paddingHorizontal: space.s4, paddingVertical: space.s3, gap: space.s2 },
  bubbleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
});
