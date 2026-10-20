import type { DialogueLine } from '@app/content-schema';
import { checkAnswer, dialogueJiimSpeakers, heG, resolveGender, type CheckResult, type SimpleAnswer } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { course, lexicon } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Button, Icon, ProgressBar, radius, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { ChoiceList } from '../components/ChoiceList';
import { GlossableHebrew } from '../components/WordGloss';
import { alignStart, bottomCorner, rowFromRight, textAlignStart } from '../components/layout';
import { Prompt } from '../components/Prompt';
import { SpeakFlow } from '../components/SpeakFlow';
import { selfOkAnswer, sttAnswer } from '../components/speakRetry';
import { TileBuilder, type TileSpec } from '../components/TileBuilder';
import { useExerciseFooter } from '../components/useExerciseFooter';
import { judgeLineAttempt } from '../dialogueRetry';
import { correctHaptic, lightHaptic, wrongHaptic } from '../haptics';
import { seededShuffle, translitByWord, words } from '../text';
import type { ExerciseProps } from '../types';
import { Avatar, SceneHeader, speakerTint, type CharacterLike } from './dialogue/parts';

const TYPING_MS = 700;

type Colors = ReturnType<typeof useTheme>['theme']['colors'];

/**
 * dialogue: a chat. Each speaker has a name and avatar; successive characters sit on opposite sides so a
 * story is not one person the whole way. Character lines type, then play, and stay until "הבא" (`dialogue-next`).
 * Learner `userTask` lines wait for select / tiles / speak. Each user line gets in-bubble ✓/✗ and also stays
 * until "הבא": nothing moves on by itself, and only the button advances (a tap on a bubble is for reading it).
 * The whole dialogue is graded once at the end.
 */
export function Dialogue({
  exercise,
  gender,
  showTranslit,
  onAnswerChange,
  disabled,
  skipSpeaking,
  onCantSpeak,
  onIntraProgress,
  setFooter,
  scrollToEnd,
  skipListening,
}: ExerciseProps<'dialogue'>) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { play: playClip, stop, playing } = useArabicAudio();
  // Sound off: the dialogue is read as text, with no playback and no replay controls (ADR 0014 §6).
  const silent = !!skipListening;
  const play: typeof playClip = (...a) => {
    if (!silent) playClip(...a);
  };
  const lines = exercise.lines;
  const [cur, setCur] = useState(0);
  const [phase, setPhase] = useState<'typing' | 'shown'>('typing');
  const [answers, setAnswers] = useState<SimpleAnswer[]>([]);
  const [results, setResults] = useState<Record<number, CheckResult | 'skipped'>>({});
  /** line -> the result of its first attempt (what the engine grades), kept while the learner tries again. */
  const firstResults = useRef<Record<number, CheckResult>>({});
  /** line -> the option indexes picked wrong so far (`select` lines). */
  const [wrongPicks, setWrongPicks] = useState<Record<number, number[]>>({});
  /** line -> how many wrong tile orders were submitted (`tile_build` lines; also remounts the builder). */
  const [misses, setMisses] = useState<Record<number, number>>({});
  const reported = useRef(false);
  const showNow = useRef<() => void>(() => undefined);
  const skipTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const characterOf = (speaker: string) => course.characters.find((ch) => ch.id === speaker);
  const speakerGenderOf = (speaker: string): 'm' | 'f' | undefined => {
    const g = characterOf(speaker)?.gender;
    return g === 'm' || g === 'f' ? g : undefined;
  };
  const jiimSpeakers = useMemo(() => dialogueJiimSpeakers(lines, speakerGenderOf, gender), [lines, gender]);
  const lineAudio = (speaker: string) => ({ speakerGender: speakerGenderOf(speaker), dialogueJiimVoice: jiimSpeakers.has(speaker) });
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
    if (!line || isTask) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let shown = false;
    const show = () => {
      if (shown) return;
      shown = true;
      setPhase('shown');
      if (line.speaker !== 'user') play(line.text, lineAudio(line.speaker));
    };
    showNow.current = show;
    if (isCharLine) {
      setPhase('typing');
      timers.push(setTimeout(show, TYPING_MS));
    } else show();
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur]);

  // The playing clip is stopped before the next line starts (a line without a clip would otherwise talk over it).
  const advance = () => {
    stop();
    setCur((x) => x + 1);
  };

  // The screen follows the newest line: when a line is added, when it turns from "typing" into the full bubble (taller), when
  // the learner's answer or a retry note is added under it. The shell keeps following while the content settles.
  const answeredCount = Object.keys(results).length;
  const retryCount = Object.values(wrongPicks).reduce((n, w) => n + w.length, 0) + Object.values(misses).reduce((n, m) => n + m, 0);
  useEffect(() => {
    if (cur === 0 && phase === 'typing') return;
    const t = setTimeout(() => scrollToEnd?.(), 80);
    return () => clearTimeout(t);
  }, [cur, phase, answeredCount, retryCount, scrollToEnd]);

  useEffect(() => {
    const ratio = lines.length === 0 ? 1 : Math.min(1, (isDone ? lines.length : cur + 1) / lines.length);
    onIntraProgress?.(ratio);
  }, [cur, isDone, lines.length, onIntraProgress]);

  const onNext = () => {
    if (!line) return;
    if (isTask) {
      if (results[cur] !== undefined && results[cur] !== 'skipped') advance();
    } else if (phase === 'typing') showNow.current();
    else advance();
  };

  const nextShown = !!line && !isDone && (!isTask || (results[cur] !== undefined && results[cur] !== 'skipped'));
  useExerciseFooter(setFooter, nextShown ? { label: 'הבא', testID: 'dialogue-next' } : null, onNext);

  useEffect(() => {
    if (isDone && !reported.current) {
      reported.current = true;
      onAnswerChange({ kind: 'dialogue', lines: answers });
    }
  }, [isDone, answers, onAnswerChange]);

  /**
   * A learner line is answered until it is right: a miss keeps the line open (the wrong option is marked, the tiles are
   * cleared) and the dialogue is never replayed. The engine grades the FIRST attempt of each line (`firstResults`), which is
   * also what the bubble reports once the line is done.
   */
  const commit = (answer: SimpleAnswer, skipped = false) => {
    if (!line) return;
    const index = cur;
    const res = checkAnswer(
      { kind: 'dialogue', lines: [line] },
      { kind: 'dialogue', lines: [answer] },
      { addressGender: gender, lexicon },
    ).lines![0]!;
    const step = judgeLineAttempt({ hasFirst: firstResults.current[index] !== undefined, verdict: res.verdict, skipped });
    if (step.recordAsAnswer) {
      firstResults.current[index] = res;
      setAnswers((a) => [...a, answer]);
    }
    if (!step.resolves) {
      wrongHaptic();
      if (answer.kind === 'choice') setWrongPicks((w) => ({ ...w, [index]: [...(w[index] ?? []), answer.index] }));
      else setMisses((m) => ({ ...m, [index]: (m[index] ?? 0) + 1 }));
      return;
    }
    const retried = firstResults.current[index] !== res;
    setResults((r) => ({ ...r, [index]: skipped ? 'skipped' : firstResults.current[index]! }));
    if (!skipped) (retried ? lightHaptic : res.verdict === 'wrong' ? wrongHaptic : correctHaptic)();
    if (skipped) {
      if (skipTimer.current) clearTimeout(skipTimer.current);
      skipTimer.current = setTimeout(advance, 300);
    }
  };
  /** "הצגת התשובה" after a miss: the line is done as the first attempt graded it, and the correct answer shows in its bubble. */
  const giveUp = () => {
    const index = cur;
    const first = firstResults.current[index];
    if (first) setResults((r) => ({ ...r, [index]: first }));
  };

  // Leaving the exercise cancels a pending advance (it would otherwise run after the next screen's clip started).
  useEffect(
    () => () => {
      if (skipTimer.current) clearTimeout(skipTimer.current);
    },
    [],
  );

  useEffect(() => {
    if (isTask && line?.userTask === 'speak' && skipSpeaking && results[cur] === undefined) {
      // Not assessed (the engine records no grade, skill outcome or checkpoint score for it): never a fake "I said it right".
      commit({ kind: 'skipped' }, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, skipSpeaking]);

  const answered = (i: number) => results[i] !== undefined;
  const shownCount = Math.min(cur + 1, lines.length);
  const typingNow = isCharLine && phase === 'typing' && !isDone;
  const names = cast.map((ch) => ch.nameHe).filter(Boolean);
  const title = names.length <= 1 ? `שיחה עם ${names[0] ?? 'דמות'}` : `שיחה: ${names.join(', ')}`;
  const charPlaying = !!isCharLine && phase === 'shown' && playing;
  const learnerSide = alignStart === 'flex-end' ? 'flex-start' : 'flex-end';
  const sideOf = (speaker: string): 'flex-start' | 'flex-end' => {
    if (speaker === 'user') return learnerSide;
    const idx = cast.findIndex((ch) => ch.id === speaker);
    return (idx < 0 ? 0 : idx) % 2 === 0 ? alignStart : learnerSide;
  };

  return (
    <View style={styles.wrap}>
      <Prompt>{title}</Prompt>
      <View style={styles.progress} testID="dialogue-progress">
        <ProgressBar ratio={lines.length === 0 ? 1 : Math.min(1, (isDone ? lines.length : cur + 1) / lines.length)} variant="thin" />
        <AppText variant="heCaption" color="textSecondary">
          {`${Math.min(lines.length, isDone ? lines.length : cur + 1)} מתוך ${lines.length}`}
        </AppText>
      </View>
      <SceneHeader cast={cast} learnerLabel={learnerLabel} currentSpeaker={currentSpeaker} />
      <View style={styles.chat}>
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
              atEnd={sideOf(l.speaker) !== alignStart}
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
              onReplay={!mine && !silent ? () => play(l.text, lineAudio(l.speaker)) : undefined}
            />
          );
        })}
      </View>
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
            onCantSpeak={onCantSpeak}
            wrongPicks={wrongPicks[cur] ?? []}
            misses={misses[cur] ?? 0}
            onGiveUp={giveUp}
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
  atEnd,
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
  atEnd: boolean;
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
  const side = atEnd ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart;
  const verdict = result && result !== 'skipped' ? result.verdict : undefined;
  // A hairline edge; colour only for a state (verdict, the learner's pending turn, the line being played). The corner next to
  // the portrait is the bubble's tail (R7: no coloured side bar).
  const border =
    verdict === 'wrong' ? colors.error : verdict === 'correct' ? colors.success : pending ? colors.outline : playing ? colors.primary : colors.border;
  const bg = mine ? colors.primarySoft : colors.surface;
  const inner = (
    <View
      style={[
        styles.bubble,
        {
          backgroundColor: bg,
          borderColor: border,
          borderStyle: pending ? 'dashed' : 'solid',
          borderWidth: verdict || pending || playing ? 1.5 : 1,
          [bottomCorner(atEnd ? 'left' : 'right')]: radius.sm / 2,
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
            // ADR 0020 §5: a word of the hint opens its Arabic in this line, as a hint that costs that item.
            <View testID={`dialogue-hint-${index}`}>
              <GlossableHebrew text={heG(hintHe, gender)} variant="heBody" style={{ textAlign: 'auto' }} arabic={[resolveGender(text, gender).ar]} />
            </View>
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
      <View style={atEnd ? styles.userRow : styles.charRow}>
        {!atEnd && <Avatar id={speakerId} label={name} size={36} talking={playing || (mine && pending)} />}
        {inner}
        {atEnd && <Avatar id={speakerId} label={name} size={36} talking={playing || (mine && pending)} />}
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
  onCantSpeak?: () => void;
  onCommit: (a: SimpleAnswer) => void;
  /** Options of a `select` line picked wrong so far. */
  wrongPicks: readonly number[];
  /** Wrong tile orders of a `tile_build` line so far. */
  misses: number;
  onGiveUp: () => void;
}

/** Shown while a missed line is open again. Gender-neutral. */
function RetryNote() {
  const { theme } = useTheme();
  return (
    <AppText variant="heSmall" testID="dialogue-retry-note" style={{ color: theme.colors.error, textAlign: textAlignStart }}>
      לא בדיוק. נסו שוב
    </AppText>
  );
}

function TaskArea({ line, gender, showTranslit, disabled, skipSpeaking, onCantSpeak, onCommit, wrongPicks, misses, onGiveUp }: TaskProps) {
  if (line.userTask === 'select') {
    return (
      <View style={{ gap: space.s3, alignSelf: 'stretch' }}>
        {wrongPicks.length > 0 ? <RetryNote /> : null}
        <ChoiceList
          items={(line.options ?? []).map((o, i) => ({
            key: String(i),
            audio: o,
            node: <ArabicBlock text={o} gender={gender} showTranslit={showTranslit} size="S" />,
          }))}
          disabled={disabled}
          wrongIndexes={wrongPicks.length > 0 ? wrongPicks : undefined}
          onChange={(index) => onCommit({ kind: 'choice', index })}
        />
      </View>
    );
  }
  if (line.userTask === 'tile_build') {
    return (
      <View style={{ gap: space.s3, alignSelf: 'stretch' }}>
        {misses > 0 ? <RetryNote /> : null}
        <LineTiles key={`tiles-${misses}`} line={line} gender={gender} showTranslit={showTranslit} disabled={disabled} onCommit={onCommit} />
        {misses > 0 ? <Button title="הצגת התשובה" variant="ghost" size="sm" fullWidth disabled={disabled} testID="line-give-up" onPress={onGiveUp} /> : null}
      </View>
    );
  }
  if (skipSpeaking) return null;
  return (
    <SpeakFlow
      nativeAudio={line.text}
      expected={[resolveGender(line.text, gender).ar]}
      disabled={disabled}
      onCantSpeak={onCantSpeak}
      onSelfOk={(priorMisses) => onCommit(selfOkAnswer(priorMisses))}
      onStt={(transcript, priorMisses) => onCommit(sttAnswer(transcript, priorMisses))}
    />
  );
}

function LineTiles({ line, gender, showTranslit, disabled, onCommit }: Omit<TaskProps, 'skipSpeaking' | 'onCantSpeak' | 'wrongPicks' | 'misses' | 'onGiveUp'>) {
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
  turn: { maxWidth: '92%', minWidth: 0, gap: space.s2 },
  charRow: { flexDirection: rowFromRight, alignItems: 'flex-end', gap: space.s2, maxWidth: '100%', minWidth: 0 },
  userRow: { flexDirection: rowFromRight, alignItems: 'flex-end', gap: space.s2, maxWidth: '100%', minWidth: 0 },
  bubble: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    borderWidth: 1,
    borderRadius: radius.md,
    paddingHorizontal: space.s4,
    paddingVertical: space.s3,
    gap: space.s2,
  },
  typingBubble: { minWidth: 96 },
  replay: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2, alignSelf: 'flex-start', minHeight: 48 },
  task: { gap: space.s3, alignSelf: 'stretch' },
});
