import type { DialogueLine } from '@app/content-schema';
import { checkAnswer, heG, lineVoices, otherGenderArabic, resolveGender, sayCandidates, scoreOpenTurn, spokenCandidates, type CheckResult, type SimpleAnswer } from '@app/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { characterVoicesOf, course, knownWords, lexicon, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { mkFont, mkLine, mkRadius,  AppText, Button, Icon, fonts, mk, space, useTheme } from '@/ui';

import { ArabicBlock } from '../components/ArabicBlock';
import { ChoiceList } from '../components/ChoiceList';
import { GlossableHebrew, useGloss } from '../components/WordGloss';
import { alignStart, bottomCorner, rowFromRight, textAlignStart } from '../components/layout';
import { BarSlotLink, TopSlot } from '../components/BottomBar';
import { RecallFlow, SpeakFlow } from '../components/SpeakFlow';
import { selfOkAnswer, sttAnswer } from '../components/speakRetry';
import { TileBuilder, type TileSpec } from '../components/TileBuilder';
import { useExerciseFooter } from '../components/useExerciseFooter';
import { judgeLineAttempt } from '../dialogueRetry';
import { correctHaptic, lightHaptic, wrongHaptic } from '../haptics';
import { seededShuffle, translitByWord, words } from '../text';
import { retryTiles, retryTilesNote } from '../retryTiles';
import type { ExerciseProps } from '../types';
import { Avatar, speakerTint, type CharacterLike } from './dialogue/parts';
import { TypingField } from './TypeAnswer';
import { useSectionTranslit } from '../components/useTranslitFade';

const TYPING_MS = 700;

type Colors = ReturnType<typeof useTheme>['theme']['colors'];

/**
 * dialogue: a chat. Each speaker has a name and avatar; successive characters sit on opposite sides so a
 * story is not one person the whole way. Character lines type, then play, and stay until "הבא" (`dialogue-next`).
 * Learner `userTask` lines wait for select / tiles / speak / say. Each user line gets in-bubble ✓/✗ and also stays
 * until "הבא": nothing moves on by itself, and only the button advances (a tap on a bubble is for reading it). A speak line
 * skipped because the learner cannot speak now shows its text and waits for "הבא" like any other line.
 * A `say` line (ADR 0021) shows only "איך אומרים בערבית?" and its Hebrew in the pending bubble; the learner says it from memory
 * (the recall flow of `say_he_to_ar`), and any attempt fills the bubble with the Arabic. With speaking off it is typed.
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
  lessonId,
}: ExerciseProps<'dialogue'>) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const taskEdge = colorScheme === 'dark' ? { borderWidth: 1, borderColor: c.border } : { shadowColor: '#000', shadowOpacity: 0.08, shadowRadius: mk(30), shadowOffset: { width: 0, height: mk(-10) }, elevation: 8 };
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
  /** line -> the tiles of its last wrong attempt (`tile_build` lines): they stay, the wrong ones marked. */
  const [missedTiles, setMissedTiles] = useState<Record<number, string[]>>({});
  /** line -> how many wrong tile orders were submitted (`tile_build` lines; also remounts the builder). */
  const [misses, setMisses] = useState<Record<number, number>>({});
  /** `say` lines whose Arabic is shown in the bubble (after any attempt, ADR 0021 §2 step 2). */
  const [revealed, setRevealed] = useState<Record<number, boolean>>({});
  const reported = useRef(false);
  const showNow = useRef<() => void>(() => undefined);
  // Speaking is off: the pref (the engine kept this dialogue only for its `say` lines) or "I can't speak now" in this lesson.
  const micOn = useAppStore((s) => s.prefs.micOn);
  const noSpeaking = !!skipSpeaking || !micOn;

  const characterOf = (speaker: string) => course.characters.find((ch) => ch.id === speaker);
  const speakerGenderOf = (speaker: string): 'm' | 'f' | undefined => {
    const g = characterOf(speaker)?.gender;
    return g === 'm' || g === 'f' ? g : undefined;
  };
  // The voice of each speaker (core `lineVoices`, the same rule as the audio manifest): its own voice in a `characterVoices` unit.
  const characterVoices = characterVoicesOf(lessonId);
  const lineAudio = useMemo(
    () => lineVoices(lines, speakerGenderOf, gender, { characterVoices }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines, gender, characterVoices],
  );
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

  // A word's meaning opened on one line belongs to that line: it closes when the next line comes (Ben's report 2026-10-28,
  // u12.l9: the panel stayed open over the learner's next turn).
  const gloss = useGloss();
  useEffect(() => {
    gloss?.dismiss?.();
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
      if (results[cur] !== undefined) advance();
    } else if (phase === 'typing') showNow.current();
    else advance();
  };

  const nextShown = !!line && !isDone && (!isTask || results[cur] !== undefined);
  useExerciseFooter(setFooter, nextShown ? { label: 'הבא', testID: 'dialogue-next' } : null, onNext);

  useEffect(() => {
    if (isDone && !reported.current) {
      reported.current = true;
      onAnswerChange({ kind: 'dialogue', lines: answers });
    }
  }, [isDone, answers, onAnswerChange]);

  /**
   * A learner line is answered until it is right: a miss keeps the line open (the wrong option or tile is
   * marked, the rest stays) and the dialogue is never replayed. The engine grades the FIRST attempt of each line (`firstResults`), which is
   * also what the bubble reports once the line is done.
   */
  const commit = (answer: SimpleAnswer, skipped = false) => {
    if (!line) return;
    const index = cur;
    const res = checkAnswer(
      { kind: 'dialogue', lines: [line] },
      { kind: 'dialogue', lines: [answer] },
      { addressGender: gender, lexicon, knownWords: knownWords() },
    ).lines![0]!;
    const step = judgeLineAttempt({ hasFirst: firstResults.current[index] !== undefined, verdict: res.verdict, skipped, recall: line.userTask === 'say' });
    if (step.recordAsAnswer) {
      firstResults.current[index] = res;
      setAnswers((a) => [...a, answer]);
    }
    if (!step.resolves) {
      wrongHaptic();
      if (answer.kind === 'choice') setWrongPicks((w) => ({ ...w, [index]: [...(w[index] ?? []), answer.index] }));
      else {
        if (answer.kind === 'tiles') setMissedTiles((t) => ({ ...t, [index]: answer.tiles }));
        setMisses((m) => ({ ...m, [index]: (m[index] ?? 0) + 1 }));
      }
      return;
    }
    const retried = firstResults.current[index] !== res;
    setResults((r) => ({ ...r, [index]: skipped ? 'skipped' : firstResults.current[index]! }));
    if (!skipped) (retried ? lightHaptic : res.verdict === 'wrong' ? wrongHaptic : correctHaptic)();
  };
  /** "הצגת התשובה" after a miss: the line is done as the first attempt graded it, and the correct answer shows in its bubble. */
  const giveUp = () => {
    const index = cur;
    const first = firstResults.current[index];
    if (first) setResults((r) => ({ ...r, [index]: first }));
  };

  useEffect(() => {
    if (isTask && line?.userTask === 'speak' && noSpeaking && results[cur] === undefined) {
      // Not assessed (the engine records no grade, skill outcome or checkpoint score for it): never a fake "I said it right".
      commit({ kind: 'skipped' }, true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cur, noSpeaking]);

  const answered = (i: number) => results[i] !== undefined;
  const shownCount = Math.min(cur + 1, lines.length);
  const typingNow = isCharLine && phase === 'typing' && !isDone;
  const names = cast.map((ch) => ch.nameHe).filter(Boolean);
  const title = names.length <= 1 ? `שיחה עם ${names[0] ?? 'דמות'}` : `שיחה: ${names.join(', ')}`;
  const charPlaying = !!isCharLine && phase === 'shown' && playing;
  const learnerSide = alignStart === 'flex-end' ? 'flex-start' : 'flex-end';
  // A chat: the learner on the other side; the characters on the start side, like a group chat. A scene with no learner line
  // (narration) puts its second character on the other side, as the story chat does.
  const hasUser = lines.some((l) => l.speaker === 'user');
  const sideOf = (speaker: string): 'flex-start' | 'flex-end' => {
    if (speaker === 'user') return learnerSide;
    if (hasUser) return alignStart;
    const idx = cast.findIndex((ch) => ch.id === speaker);
    return (idx < 0 ? 0 : idx) % 2 === 0 ? alignStart : learnerSide;
  };
  const lineNo = Math.min(lines.length, isDone ? lines.length : cur + 1);
  // A run of lines by one speaker shows the name and face once, at its first line.
  const firstOfRun = lines.slice(0, shownCount).map((l, i) => i === 0 || lines[i - 1]!.speaker !== l.speaker);

  return (
    <View style={styles.wrap}>
      {/* Pinned above the scrolling chat, so the line count stays in view (Ben's report 2026-10-24). */}
      <TopSlot>
        <ChatHeader title={title} line={lineNo} total={lines.length} />
      </TopSlot>
      <View style={styles.chat}>
        {lines.slice(0, shownCount).map((l, i) => {
          const mine = l.speaker === 'user';
          const isLast = i === cur;
          if (isLast && typingNow) {
            return <TypingRow key={i} id={l.speaker} name={nameOf(l.speaker)} first={firstOfRun[i]!} colors={c} />;
          }
          const pendingTask = mine && l.userTask !== undefined && !answered(i);
          // The mockup: your turn is asked in the sheet under the chat ("תורך" and what to say), not in an empty bubble. A
          // `say` line keeps its bubble, where its Arabic appears once revealed.
          if (pendingTask && l.userTask !== 'say') return null;
          const res = results[i];
          const shownText = mine && l.userTask === 'select' && l.options && l.answer !== undefined ? l.options[l.answer]! : l.text;
          const live = isLast && !mine && charPlaying;
          return (
            <Turn
              key={i}
              index={i}
              mine={mine}
              atEnd={sideOf(l.speaker) !== alignStart}
              first={firstOfRun[i]!}
              current={isLast}
              name={nameOf(l.speaker)}
              showName={cast.length > 1}
              speakerId={l.speaker}
              pending={pendingTask}
              hintHe={pendingTask ? l.hintHe : undefined}
              recall={pendingTask && l.userTask === 'say' ? { revealed: !!revealed[i], ...(l.open ? { open: true } : {}) } : undefined}
              gender={gender}
              showTranslit={showTranslit}
              text={shownText}
              playing={live}
              result={res}
              colors={c}
              onReplay={!mine && !silent ? () => play(l.text, lineAudio(l.speaker)) : undefined}
              onReplaySlow={!mine && !silent ? () => play(l.text, { ...lineAudio(l.speaker), slow: true }) : undefined}
            />
          );
        })}
      </View>
      {/* The turn sheet sits at the foot of the screen while the chat is short (the mockup's `.turn`). */}
      <View style={{ flexGrow: 1 }} />
      {isTask && line && !answered(cur) && (
        // Your turn's tool, in a card under the chat (where a chat app has its input).
        <View style={[styles.task, { backgroundColor: colorScheme === 'dark' ? c.surface : c.bg }, taskEdge]} testID="dialogue-task">
          {/* The mockup's `.turn`: a sheet that rises under the chat, "תורך" on top. */}
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center', fontSize: mkFont(11.5), lineHeight: mkLine(16) }}>
            תורך
          </AppText>
          {line.userTask !== 'say' && line.hintHe ? (
            // The mockup's `.q`. ADR 0020 §5: a word of it opens its Arabic in this line, as a hint that costs that item.
            <View testID={`dialogue-hint-${cur}`} style={{ alignSelf: 'stretch' }}>
              <GlossableHebrew
                text={heG(line.hintHe, gender)}
                variant="heBodyStrong"
                style={{ textAlign: 'center', fontFamily: fonts.fontUi[800], fontSize: mkFont(15), lineHeight: mkLine(21) }}
                arabic={[resolveGender(line.text, gender).ar]}
              />
            </View>
          ) : null}
          <TaskArea
            key={cur}
            line={line}
            gender={gender}
            showTranslit={showTranslit}
            disabled={disabled}
            onCommit={commit}
            onReveal={() => setRevealed((r) => ({ ...r, [cur]: true }))}
            revealed={!!revealed[cur]}
            skipSpeaking={noSpeaking}
            onCantSpeak={onCantSpeak}
            wrongPicks={wrongPicks[cur] ?? []}
            misses={misses[cur] ?? 0}
            missedTiles={missedTiles[cur]}
            onGiveUp={giveUp}
          />
        </View>
      )}
    </View>
  );
}

/**
 * The chat's header, the mockup's `.dh`: the conversation's name and the line count ("3/6"), over a hairline. What is
 * happening now is in the chat itself (the typing dots, the "תורך" sheet).
 */
function ChatHeader({ title, line, total }: { title: string; line: number; total: number }) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <View style={[styles.header, { borderBottomColor: c.border }]} testID="dialogue-scene">
      <AppText variant="heBodyStrong" style={{ flex: 1, minWidth: 0, textAlign: textAlignStart, fontFamily: fonts.fontUi[800], fontSize: mkFont(14), lineHeight: mkLine(20) }}>
        {title}
      </AppText>
      <AppText
        variant="heCaption"
        color="textSecondary"
        testID="dialogue-progress"
        accessibilityLabel={`שורה ${line} מתוך ${total}`}
        style={{ fontSize: mkFont(11.5), lineHeight: mkLine(16), writingDirection: 'ltr' }}
      >
        {`${line}/${total}`}
      </AppText>
    </View>
  );
}

function TypingRow({ id, name, first, colors }: { id: string; name: string; first: boolean; colors: Colors }) {
  const paper = useTheme().colorScheme === 'dark' ? colors.surface : colors.bgSunken;
  return (
    <View style={[styles.turn, { alignSelf: alignStart }]} testID="dialogue-typing" accessibilityLabel={`${name}, מקליד`}>
      <View style={styles.charRow}>
        {first ? <Avatar id={id} label={name} size={mk(30)} talking round /> : <View style={{ width: mk(30) }} />}
        <View style={[styles.bubble, { backgroundColor: paper, flexDirection: rowFromRight, gap: 5, paddingVertical: space.s4 }]}>
          {[0, 1, 2].map((k) => (
            <View key={k} style={{ width: 7, height: 7, borderRadius: 4, backgroundColor: colors.textTertiary, opacity: 0.7 }} />
          ))}
        </View>
      </View>
    </View>
  );
}

/**
 * One line of the dialogue as a chat message: a character on the start side in a white card, with their face and name at the
 * start of a run; the learner ("you") on the other side in a deep sea bubble, with no face (as in any chat). Your open turn is
 * a dashed bubble with the hint. The newest character line gets the play and slow buttons; older ones a small replay icon.
 */
function Turn({
  index,
  mine,
  atEnd,
  first,
  current,
  name,
  showName,
  speakerId,
  pending,
  hintHe,
  recall,
  gender,
  showTranslit,
  text,
  playing,
  result,
  colors,
  onReplay,
  onReplaySlow,
}: {
  index: number;
  mine: boolean;
  atEnd: boolean;
  first: boolean;
  current: boolean;
  name: string;
  /** The speaker's name above a run: only when more than one character talks (the face says who otherwise). */
  showName: boolean;
  speakerId: string;
  pending: boolean;
  hintHe?: string;
  /**
   * A pending `say` line (ADR 0021): the bubble asks for the Arabic of `hintHe`, and shows it once `revealed`. `open`: an
   * unscripted checkpoint turn (I44), answered in the learner's own words; the line is then only an example.
   */
  recall?: { revealed: boolean; open?: boolean };
  gender: ExerciseProps['gender'];
  showTranslit: boolean;
  text: DialogueLine['text'];
  playing: boolean;
  result: CheckResult | 'skipped' | undefined;
  colors: Colors;
  onReplay?: () => void;
  onReplaySlow?: () => void;
}) {
  // Sunken paper in light; in dark the sunken tone is darker than the page, so the bubble takes the raised surface.
  const paper = useTheme().colorScheme === 'dark' ? colors.surface : colors.bgSunken;
  const side = atEnd ? (alignStart === 'flex-end' ? 'flex-start' : 'flex-end') : alignStart;
  const verdict = result && result !== 'skipped' ? result.verdict : undefined;
  // The learner's own lines (and a second speaker of a narrated scene) sit on the other side, in the soft unit tint.
  const filled = atEnd && !pending;
  const corner = { [bottomCorner(atEnd ? 'left' : 'right')]: mk(4) };
  const label = mine && pending ? 'התור שלך' : name;
  const bubble = pending && recall ? (
    <View style={[styles.bubble, styles.pending, { borderColor: colors.primary, gap: space.s2 }, corner]} testID={`dialogue-say-${index}`}>
      <AppText variant="heCaption" color="textSecondary">
        {recall.open ? '{ענה|עני} במילים שלך, בערבית' : 'איך אומרים בערבית?'}
      </AppText>
      {/* ADR 0020 §5: a word of the meaning opens its Arabic in this line, as a hint that costs that item. */}
      <View testID={`dialogue-hint-${index}`}>
        <GlossableHebrew text={heG(hintHe ?? '', gender)} variant="heH3" style={{ textAlign: 'auto' }} arabic={recall.open ? [] : [resolveGender(text, gender).ar]} />
      </View>
      {recall.revealed ? (
        <View testID={`dialogue-say-answer-${index}`} style={{ paddingTop: space.s1 }}>
          {recall.open ? (
            <AppText variant="heCaption" color="textSecondary">
              למשל:
            </AppText>
          ) : null}
          <ArabicBlock text={text} gender={gender} showTranslit={showTranslit} size="S" align="start" />
        </View>
      ) : null}
    </View>
  ) : (
    <View
      style={[
        styles.bubble,
        // The mockup's chat: characters on the sunken paper, your own lines on a soft tint of the unit colour, both in ink.
        { backgroundColor: filled ? colors.primarySoft : paper },
        corner,
      ]}
    >
      <ArabicBlock
        text={text}
        gender={gender}
        showTranslit={showTranslit}
        size="M"
        align="start"
        // Your own line is not glossed (you just said it).
        glossable={!filled}
      />
      {verdict ? (
        // A missed line shows the right line in the bubble: its note says so plainly, with no ✕ on a right answer (Ben's report,
        // 2026-11-06: "למה יש x על התשובה הנכונה?").
        <AppText variant="heSmall" style={{ color: verdict === 'wrong' ? colors.textSecondary : colors.success, fontFamily: fonts.fontUi[600] }}>
          {verdict === 'wrong' ? 'כך אומרים את זה' : '✓ נכון!'}
        </AppText>
      ) : null}
      {result === 'skipped' ? (
        <AppText variant="heSmall" testID={`dialogue-skipped-${index}`} style={{ color: colors.textSecondary }}>
          {'דילגת על הדיבור'}
        </AppText>
      ) : null}
      {/* The mockup's chat bubble has no buttons under it: the replay (and, on the line now playing, the slow one) is a
          quiet icon inside the bubble. */}
      {onReplay ? (
        <View style={{ flexDirection: rowFromRight, gap: space.s4, alignSelf: 'flex-start', paddingTop: space.s1 }}>
          <Pressable onPress={onReplay} accessibilityRole="button" accessibilityLabel={`השמעה, ${name}`} hitSlop={12} testID={`dialogue-replay-${index}`}>
            <Icon name="speaker" size={16} color={playing ? 'primary' : 'textTertiary'} />
          </Pressable>
          {current && onReplaySlow ? (
            <Pressable onPress={onReplaySlow} accessibilityRole="button" accessibilityLabel="השמעה איטית" hitSlop={12} testID={`dialogue-replay-slow-${index}`}>
              <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(11), lineHeight: 16, color: colors.textTertiary, writingDirection: 'ltr' }}>×0.7</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
  const face = mine ? null : first ? <Avatar id={speakerId} label={name} size={mk(30)} talking={playing} round /> : <View style={{ width: mk(30) }} />;
  return (
    <View
      style={[styles.turn, { alignSelf: side }]}
      testID={`dialogue-turn-${index}`}
      accessibilityLabel={`${name}${pending ? ', התור שלך' : ''}`}
    >
      {(first && showName && !mine) || (pending && !recall) ? (
        <AppText
          variant="heCaption"
          testID={`dialogue-speaker-${index}`}
          style={[styles.name, { color: mine ? colors.primary : speakerTint(speakerId, colors), textAlign: atEnd ? 'left' : textAlignStart, marginHorizontal: mine ? 4 : mk(38) }]}
        >
          {label}
        </AppText>
      ) : null}
      <View style={[styles.charRow, atEnd ? { flexDirection: rowFromRight === 'row' ? 'row-reverse' : 'row' } : null]}>
        {face}
        {bubble}
      </View>
    </View>
  );
}

interface TaskProps {
  line: DialogueLine;
  /** `say` line: its Arabic is shown in the bubble (after an attempt). */
  revealed: boolean;
  onReveal: () => void;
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
  /** The tiles of the last wrong attempt. */
  missedTiles?: readonly string[];
  onGiveUp: () => void;
}

/** Shown while a missed line is open again. Gender-neutral. */
function RetryNote({ text = 'לא בדיוק. {נסה|נסי} שוב' }: { text?: string }) {
  const { theme } = useTheme();
  return (
    <AppText variant="heSmall" testID="dialogue-retry-note" style={{ color: theme.colors.error, textAlign: textAlignStart }}>
      {text}
    </AppText>
  );
}

function TaskArea({ line, gender, showTranslit, disabled, skipSpeaking, onCantSpeak, onCommit, wrongPicks, misses, missedTiles, onGiveUp, revealed, onReveal }: TaskProps) {
  if (line.userTask === 'say') {
    // ADR 0021 §2: the recall flow of `say_he_to_ar` (no phrase hints, record & compare, no mic), or typing with speaking off.
    if (skipSpeaking) return <SayTyped gender={gender} disabled={disabled} onCommit={onCommit} />;
    // An unscripted turn (I44) has no sentence to compare with: the transcript is scored by itself (core `scoreOpenTurn`).
    const expected = line.open ? [] : [line.text, ...(line.alsoAccept ?? [])].map((t) => resolveGender(t, gender).ar);
    return (
      <View style={{ alignSelf: 'stretch' }} testID="line-say">
        <RecallFlow
          holdForClip
          nativeAudio={line.text}
          expected={expected}
          {...(line.open ? { scorer: (t: string) => scoreOpenTurn(t, knownWords()) } : { score: sayCandidates(expected, { lexicon, addressGender: gender }) })}
          rivals={otherGenderArabic([line.text, ...(line.alsoAccept ?? [])], gender)}
          disabled={disabled}
          revealed={revealed}
          onReveal={onReveal}
          onCantSpeak={onCantSpeak}
          onStt={(transcript) => onCommit({ kind: 'stt', transcript })}
          onSelf={(ok) => onCommit({ kind: 'self', ok })}
          onDontKnow={() => {
            onReveal();
            onCommit({ kind: 'dont_know' });
          }}
        />
      </View>
    );
  }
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
        <LineTiles key={`tiles-${misses}`} missedTiles={missedTiles} line={line} gender={gender} showTranslit={showTranslit} disabled={disabled} onCommit={onCommit} />
        {misses > 0 ? <Button title="הצגת התשובה" variant="ghost" size="sm" fullWidth disabled={disabled} testID="line-give-up" onPress={onGiveUp} /> : null}
      </View>
    );
  }
  if (skipSpeaking) return null;
  return (
    <SpeakFlow
      nativeAudio={line.text}
      expected={[line.text, ...(line.alsoAccept ?? [])].map((t) => resolveGender(t, gender).ar)}
      score={spokenCandidates([line.text, ...(line.alsoAccept ?? [])].map((t) => resolveGender(t, gender).ar), lexicon)}
      rivals={otherGenderArabic([line.text, ...(line.alsoAccept ?? [])], gender)}
      disabled={disabled}
      onCantSpeak={onCantSpeak}
      onSelfOk={(priorMisses) => onCommit(selfOkAnswer(priorMisses))}
      onStt={(transcript, priorMisses) => onCommit(sttAnswer(transcript, priorMisses))}
    />
  );
}

/** A `say` line with speaking off (ADR 0021 §2 step 4): the same recall, typed in Arabic or transliteration, as `type_ar`. */
function SayTyped({ gender, disabled, onCommit }: { gender: ExerciseProps['gender']; disabled: boolean; onCommit: (a: SimpleAnswer) => void }) {
  const [draft, setDraft] = useState<SimpleAnswer | undefined>();
  const check = () => {
    if (draft && !disabled) onCommit(draft);
  };
  return (
    <View style={{ gap: space.s4, alignSelf: 'stretch' }} testID="line-say-typed">
      <AppText variant="heSmall" color="textSecondary" style={{ textAlign: textAlignStart }}>
        {heG('{כתוב|כתבי} בערבית', gender)}
      </AppText>
      {/* Every say line can be checked in transliteration: its answers carry their heTranslit (core `sayHeToArAsTypeAr`). */}
      <TypingField allowModes disabled={disabled} onAnswerChange={(a) => setDraft(a?.kind === 'typed' ? a : undefined)} onSubmit={check} />
      <Button title="בדיקה" fullWidth disabled={!draft || disabled} testID="line-check" onPress={check} />
      {!disabled ? <BarSlotLink label={heG('לא {יודע|יודעת}', gender)} testID="dont-know" onPress={() => onCommit({ kind: 'dont_know' })} /> : null}
    </View>
  );
}

function LineTiles({ line, missedTiles, gender, showTranslit, disabled, onCommit }: Omit<TaskProps, 'skipSpeaking' | 'onCantSpeak' | 'wrongPicks' | 'misses' | 'onGiveUp' | 'revealed' | 'onReveal'>) {
  const target = resolveGender(line.text, gender);
  const distractors = useMemo(() => line.distractors ?? [], [line.distractors]);
  // The note about the marked word goes with the first change.
  const [touched, setTouched] = useState(false);
  const onTiles = (next: string[] | undefined) => {
    setTouched(true);
    setPlaced(next);
  };
  // Fixed for this showing: a new miss mounts a new builder.
  const [retry] = useState(() => (missedTiles ? retryTiles(missedTiles, words(target.ar)) : undefined));
  const [placed, setPlaced] = useState<string[] | undefined>();
  const tilesTranslit = useSectionTranslit(showTranslit);
  const tiles = useMemo<TileSpec[]>(() => {
    const tr = translitByWord(target, gender, distractors);
    return seededShuffle([...words(target.ar), ...distractors], target.ar).map((text) => ({ text, translit: tilesTranslit ? tr.get(text) : undefined }));
  }, [target, gender, distractors, tilesTranslit]);
  return (
    <View style={{ gap: space.s4, alignSelf: 'stretch' }}>
      {retry && !touched ? <RetryNote text={retryTilesNote(retry)} /> : null}
      <TileBuilder tiles={tiles} script="ar" disabled={disabled} onChange={onTiles} compact retry={retry} />
      <Button title="בדיקה" fullWidth disabled={!placed || disabled} testID="line-check" onPress={() => placed && onCommit({ kind: 'tiles', tiles: placed })} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.s3, alignSelf: 'stretch', flexGrow: 1 },
  header: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(10), paddingTop: 2, paddingBottom: mk(8), borderBottomWidth: 1, alignSelf: 'stretch' },
  chat: { gap: mk(10), alignSelf: 'stretch', paddingTop: mk(4) },
  turn: { maxWidth: '88%', minWidth: 0, gap: 3 },
  name: { fontFamily: fonts.fontUi[700] },
  charRow: { flexDirection: rowFromRight, alignItems: 'flex-end', gap: mk(8), maxWidth: '100%', minWidth: 0 },
  // The mockup's `.msg .b`.
  bubble: {
    flexShrink: 1,
    minWidth: 0,
    maxWidth: '100%',
    borderRadius: mkRadius(18),
    paddingHorizontal: mk(12),
    paddingVertical: mk(7),
    gap: 2,
  },
  pending: { borderWidth: 2, borderStyle: 'dashed', backgroundColor: 'transparent' },
  // Edge to edge, out to the screen's sides and down to the bar under it (the lesson body's gutter and bottom padding).
  task: {
    gap: mk(10),
    borderTopLeftRadius: mkRadius(28),
    borderTopRightRadius: mkRadius(28),
    paddingTop: mk(14),
    paddingHorizontal: mk(16),
    paddingBottom: mk(16),
    marginTop: mk(16),
    marginHorizontal: -space.gutter,
    marginBottom: -space.s7,
  },
});
