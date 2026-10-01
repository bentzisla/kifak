import type { DialogueLine } from '@app/content-schema';
import { checkAnswer, resolveGender, type CheckResult, type SimpleAnswer } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { course, lexicon } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Button, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { AudioButton } from '../components/AudioButton';
import { ChoiceList } from '../components/ChoiceList';
import { alignStart } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { SpeakFlow } from '../components/SpeakFlow';
import { TileBuilder, type TileSpec } from '../components/TileBuilder';
import { correctHaptic, wrongHaptic } from '../haptics';
import { seededShuffle, translitByWord, words } from '../text';
import type { ExerciseProps } from '../types';

const CHARACTER_LINE_MS = 900;
const RIGHT_FEEDBACK_MS = 900;
const WRONG_FEEDBACK_MS = 2200;

/**
 * dialogue: a chat. Character lines appear in sequence (and play), user lines with a `userTask` are answered
 * inline: `select` (tap an option), `tile_build` (own "בדיקה" button, testID `line-check`), `speak` (record &
 * compare flow, `self-ok`). Each user line gets immediate ✓/✗ feedback in its bubble, then the chat moves on
 * (a wrong line shows the correct text and does NOT repeat). Once every line is done the whole dialogue answer
 * is reported (`{kind:'dialogue', lines}`) and the shell grades it once and shows the summary sheet.
 */
export function Dialogue({ exercise, gender, showTranslit, onAnswerChange, disabled, skipSpeaking }: ExerciseProps<'dialogue'>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { play } = useArabicAudio();
  const lines = exercise.lines;
  const [cur, setCur] = useState(0);
  const [answers, setAnswers] = useState<SimpleAnswer[]>([]);
  const [results, setResults] = useState<Record<number, CheckResult | 'skipped'>>({});
  const reported = useRef(false);

  const npc = course.characters.find((ch) => lines.some((l) => l.speaker === ch.id));
  const speakerGenderOf = (speaker: string): 'm' | 'f' | undefined => {
    const g = course.characters.find((ch) => ch.id === speaker)?.gender;
    return g === 'm' || g === 'f' ? g : undefined;
  };
  const nameOf = (speaker: string) =>
    speaker === 'user' ? 'אתם' : (course.characters.find((ch) => ch.id === speaker)?.nameHe ?? speaker);

  const line: DialogueLine | undefined = lines[cur];
  const isTask = !!line && line.speaker === 'user' && line.userTask !== undefined;
  const isDone = cur >= lines.length;

  // Character lines (and user lines without a task) just play and move on.
  useEffect(() => {
    if (!line || isTask) return;
    if (line.speaker !== 'user') play(line.text, { speakerGender: speakerGenderOf(line.speaker) });
    const t = setTimeout(() => setCur((x) => x + 1), CHARACTER_LINE_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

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

  const visible = Math.min(cur, lines.length - 1);
  const answered = (i: number) => results[i] !== undefined;

  return (
    <View style={styles.wrap}>
      <Prompt>{`שיחה עם ${npc ? npc.nameHe : 'דמות'}`}</Prompt>
      {lines.slice(0, visible + 1).map((l, i) => {
        const mine = l.speaker === 'user';
        const isLast = i === visible;
        const pendingTask = mine && l.userTask !== undefined && !answered(i);
        const res = results[i];
        const shownText = mine && l.userTask === 'select' && l.options && l.answer !== undefined ? l.options[l.answer]! : l.text;
        return (
          <View key={i} style={[styles.bubbleWrap, { alignSelf: mine ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart }]}>
            <AppText variant="heCaption" color="textSecondary">
              {nameOf(l.speaker)}
            </AppText>
            <View
              style={[
                styles.bubble,
                {
                  backgroundColor: mine ? c.primarySoft : c.surface,
                  borderColor: res && res !== 'skipped' ? (res.verdict === 'wrong' ? c.error : c.success) : c.border,
                  borderStyle: pendingTask ? 'dashed' : 'solid',
                },
              ]}
            >
              {pendingTask ? (
                <AppText variant="heSmall" color="textSecondary">
                  התור שלכם…
                </AppText>
              ) : (
                <View style={styles.bubbleRow}>
                  <ArabicBlock text={shownText} gender={gender} showTranslit={showTranslit} size={isLast ? 'M' : 'S'} />
                  {!mine && <AudioButton size="sm" onPress={() => play(l.text, { speakerGender: speakerGenderOf(l.speaker) })} />}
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
  bubbleWrap: { maxWidth: '88%', gap: space.s2 },
  bubble: { borderWidth: 2, borderRadius: 18, paddingHorizontal: space.s4, paddingVertical: space.s3, gap: space.s2 },
  bubbleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
});
