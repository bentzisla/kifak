import {
  checkAnswer,
  heG,
  resolveGender,
  lineVoices,
  storyBuildTiles,
  storyReplyOptions,
  type SimpleAnswer,
} from '@app/core';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { characterVoicesOf, course, lexicon, useAppStore } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { AppText, Button } from '@/ui';

import { CantListenButton } from '../components/CantListenButton';
import { TileBuilder, type TileSpec } from '../components/TileBuilder';
import { useExerciseFooter } from '../components/useExerciseFooter';
import { useGloss } from '../components/WordGloss';
import { correctHaptic, lightHaptic, wrongHaptic } from '../haptics';
import {
  INITIAL_FLOW,
  answerChecks,
  askedKind,
  bottomButton,
  openCheck,
  recordFirst,
  solveOpen,
  stepForward,
  stepToCheck,
  storyRatio,
} from '../storyFlow';
import { translitByWord } from '../text';
import type { ExerciseProps } from '../types';
import { CheckFrame, OptionText, S, StoryIntro, StoryLineRow, StoryOptions, StoryTitle, type OptionMark, type StoryCast } from './story/StoryParts';
import { useSectionTranslit } from '../components/useTranslitFade';
import { StoryText } from './story/StoryText';

type Line = ExerciseProps<'story'>['exercise']['lines'][number];

/**
 * story (ADR 0014): a short scene of two characters, read line by line. The bottom bar holds one button: "מתחילים" on the
 * opening card, then "המשך" (`story-next`), which stops the clip that is playing and shows the next line in the same press;
 * nothing advances by itself. Checks (`meaning` after a line, `reply` before one, `build` on a line that is only heard)
 * open in place; the first attempt of each is the answer, which is submitted once, after the last line. No feedback sheet.
 * A wrong answer never restarts the story: the check stays open and is answered again right there (a `build` also offers
 * "הצגת התשובה"), and the story goes on from that point.
 * The opening card offers "להאזין קודם בלי טקסט" (audit #20 / PED-04): every line plays in turn with no text on screen,
 * nothing graded, so the learner meets the scene by ear before reading it. "מתחילים" stops it.
 * Once a pass has reached the end, "ישר לשאלות" (Ben 2026-10-28) skips the reading: only the checks are asked, each under
 * its line kept hidden with its clip to play again (a `reply` check under the line it answers); a check's line shows once
 * it is answered. The same first attempts are graded; "המשך" goes on to the next check.
 * A `listen` story (ADR 0032, Section 5 on) turns that around: the bottom button plays the whole story with no text and
 * then goes to the questions; reading the text is offered only after one full listen. With sound off it is read like any story.
 */
export function Story({ exercise, gender, showTranslit, onAnswerChange, onIntraProgress, setFooter, scrollToEnd, skipListening, onCantListen, lessonId }: ExerciseProps<'story'>) {
  const { play, stop, playing } = useArabicAudio();
  const gloss = useGloss();
  const lines = exercise.lines;
  /** Sound is off (the preference, or "I can't listen now"): no playback, no replay, no `build` check. */
  const silent = !!skipListening;
  const audioOn = useAppStore((st) => st.prefs.audioOn);
  /** Until the learner taps a word in a story, the newest readable line carries a bubble saying words can be tapped. */
  const storyTapSeen = useAppStore((st) => st.storyTapSeen);
  const markStoryTapSeen = useAppStore((st) => st.markStoryTapSeen);
  /** ADR 0032: the story is heard first, with no text, and then its checks are asked. */
  const listenMode = exercise.listen === true && !silent && audioOn;

  const [started, setStarted] = useState(false);
  /** "ישר לשאלות": the lines are not read one by one, only the checks are asked. */
  const [questionsOnly, setQuestionsOnly] = useState(false);
  const [flow, setFlow] = useState(INITIAL_FLOW);
  const [done, setDone] = useState(false);
  /** line -> the wrong option indexes picked so far. */
  const [wrongPicks, setWrongPicks] = useState<Record<number, number[]>>({});
  /** line -> how its `build` check went. */
  const [builds, setBuilds] = useState<Record<number, 'right' | 'wrong'>>({});
  /** line -> how many wrong tile orders were submitted to its `build` check (the check stays open for another try). */
  const [buildMisses, setBuildMisses] = useState<Record<number, number>>({});
  const attempts = useRef<Record<number, SimpleAnswer>>({});
  const submitted = useRef(false);

  const characterOf = (id: string) => course.characters.find((ch) => ch.id === id);
  const genderOf = (speaker: string): 'm' | 'f' | undefined => {
    const g = characterOf(speaker)?.gender;
    return g === 'm' || g === 'f' ? g : undefined;
  };
  // The voice of each speaker (core `lineVoices`, the same rule as the audio manifest): the narrator by ADR 0014 §4, or each
  // character and the narrator with its own voice in a `characterVoices` unit (ADR 0015 §1a).
  const characterVoices = characterVoicesOf(lessonId);
  const lineAudio = useMemo(
    () => lineVoices(lines, genderOf, gender, { story: true, characterVoices }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [lines, gender, characterVoices],
  );

  // The characters (two; up to four in a long story, ADR 0032), in order of appearance. Each is told by their portrait:
  // every line starts at the same edge (the story is read down one column, not as a chat of two sides).
  const cast = useMemo<StoryCast[]>(() => {
    const ids: string[] = [];
    for (const l of lines) if (l.speaker !== 'narrator' && !ids.includes(l.speaker)) ids.push(l.speaker);
    return ids.slice(0, 4).map((id) => {
      const ch = course.characters.find((x) => x.id === id);
      return { id, nameHe: ch?.nameHe ?? id, descriptionHe: ch?.descriptionHe ?? '', gender: ch?.gender ?? 'm' };
    });
  }, [lines]);
  const castOf = (speaker: string) => cast.find((x) => x.id === speaker);

  // ---- stepping ---------------------------------------------------------------------------------------
  const open = openCheck(lines, flow, silent);
  const finish = useCallback(() => {
    if (submitted.current) return;
    submitted.current = true;
    setDone(true);
    onAnswerChange({ kind: 'story', checks: answerChecks(attempts.current) });
  }, [onAnswerChange]);

  // ---- listening first (audit PED-04) ----------------------------------------------------------------
  /** The line playing in the listen-first pass, or null; `heard` once a pass has reached the end. */
  const [listening, setListening] = useState<number | null>(null);
  const [heard, setHeard] = useState(false);
  const listenFrom = (i: number) => {
    if (i >= lines.length) {
      setListening(null);
      setHeard(true);
      return;
    }
    const l = lines[i]!;
    setListening(i);
    play(l.text, { ...lineAudio(l.speaker), onEnd: (finished) => (finished ? listenFrom(i + 1) : setListening(null)) });
  };
  const stopListening = () => {
    setListening(null);
    stop();
  };

  /** Reading from the first line (the only way in for a story that is not `listen`). */
  const startReading = () => {
    if (listening !== null) stopListening();
    setStarted(true);
    setFlow(stepForward(lines, INITIAL_FLOW, silent).flow);
  };

  const onContinue = () => {
    if (!started && listenMode) {
      // ADR 0032: listen to the end, then the questions. A press while it plays stops it.
      if (listening !== null) stopListening();
      else if (!heard) listenFrom(0);
      else startQuestions();
      return;
    }
    if (!started) {
      startReading();
      return;
    }
    if (open) return;
    // One press moves on: the clip that is still playing is stopped, and the next line (or check) appears at once.
    stop();
    const next = (questionsOnly ? stepToCheck : stepForward)(lines, flow, silent);
    if (next.finished) finish();
    else setFlow(next.flow);
  };

  const startQuestions = () => {
    if (listening !== null) stopListening();
    const next = stepToCheck(lines, INITIAL_FLOW, silent);
    setQuestionsOnly(true);
    setStarted(true);
    if (next.finished) finish();
    else setFlow(next.flow);
  };

  const button = bottomButton(started, !!open);
  const startLabel = listenMode ? (listening !== null ? 'עצירה' : heard ? 'לשאלות' : 'האזנה') : button.label;
  useExerciseFooter(
    setFooter,
    // While a `build` check is open its own "בדיקה" is the only button: a greyed "המשך" under it read as a second,
    // broken button (Ben, 2026-12-14).
    done || open?.kind === 'build' ? null : { label: started ? button.label : startLabel, disabled: button.disabled, testID: started ? 'story-next' : 'story-start' },
    onContinue,
  );

  // A line's clip plays when the line appears (a `reply` line: after the right pick).
  const playRef = useRef<() => void>(() => undefined);
  playRef.current = () => {
    const l = lines[flow.shown - 1];
    if (l && !silent) play(l.text, lineAudio(l.speaker));
  };
  useEffect(() => {
    if (started && flow.shown > 0) playRef.current();
  }, [started, flow.shown]);

  // The phrase marked in a line belongs to the line that was current when it was tapped: it goes when the story moves on.
  useEffect(() => {
    gloss?.dismiss?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [flow.shown, flow.open]);

  // Scroll when a line or a check is added, and when a miss adds its note under a check.
  const retryMarks = Object.values(wrongPicks).reduce((n, w) => n + w.length, 0) + Object.values(buildMisses).reduce((n, m) => n + m, 0);
  useEffect(() => {
    if (!started) return;
    const t = setTimeout(() => scrollToEnd?.(), 80);
    return () => clearTimeout(t);
  }, [started, flow.shown, flow.open, retryMarks, scrollToEnd]);

  useEffect(() => {
    onIntraProgress?.(storyRatio(lines, flow, silent, done));
  }, [lines, flow, silent, done, onIntraProgress]);

  // ---- checks -----------------------------------------------------------------------------------------
  const correctIndexOf = (i: number): number => {
    const ch = lines[i]!.check!;
    return ch.kind === 'meaning' ? ch.answer : storyReplyOptions(lines[i]!).correct;
  };

  const pick = (i: number, index: number) => {
    if (flow.open !== i) return;
    attempts.current = recordFirst(attempts.current, i, { kind: 'choice', index });
    if (index === correctIndexOf(i)) {
      (wrongPicks[i]?.length ? lightHaptic : correctHaptic)();
      setFlow((f) => solveOpen(lines, f));
    } else {
      wrongHaptic();
      setWrongPicks((w) => ({ ...w, [i]: [...(w[i] ?? []), index] }));
    }
  };

  const submitBuild = (i: number, tiles: string[]) => {
    const answer: SimpleAnswer = { kind: 'tiles', tiles };
    const res = checkAnswer(exercise, { kind: 'story', checks: [{ line: i, answer }] }, { addressGender: gender, lexicon }).lines![0]!;
    attempts.current = recordFirst(attempts.current, i, answer);
    const ok = res.verdict !== 'wrong';
    if (!ok) {
      // A miss keeps the check open: the learner builds the line again right here (the first attempt is what is graded).
      wrongHaptic();
      setBuildMisses((m) => ({ ...m, [i]: (m[i] ?? 0) + 1 }));
      return;
    }
    const retried = (buildMisses[i] ?? 0) > 0;
    (retried ? lightHaptic : correctHaptic)();
    setBuilds((b) => ({ ...b, [i]: retried ? 'wrong' : 'right' }));
    setFlow((f) => solveOpen(lines, f));
  };

  /** "הצגת התשובה" after a miss: the line shows as it is and the story goes on; the first attempt (wrong) stays the grade. */
  const giveUpBuild = (i: number) => {
    setBuilds((b) => ({ ...b, [i]: 'wrong' }));
    setFlow((f) => solveOpen(lines, f));
  };

  // ---- phrase translation -----------------------------------------------------------------------------
  const phraseId = (i: number, p: number) => `story:${i}:${p}`;
  const activePhraseOf = (i: number): number | null => {
    const prefix = `story:${i}:`;
    const id = gloss?.activeId;
    return id && id.startsWith(prefix) ? Number(id.slice(prefix.length)) : null;
  };
  const onPhrase = (i: number, p: number) => {
    if (!storyTapSeen) void markStoryTapSeen();
    const phrase = lines[i]!.phrases[p]!;
    gloss?.toggle(phraseId(i, p), phrase.ar, { itemId: 'story.phrase', ar: phrase.ar, he: phrase.he });
  };

  // ---- render -----------------------------------------------------------------------------------------
  const nameOf = (speaker: string) => castOf(speaker)?.nameHe ?? speaker;
  const speakerLabel = (speaker: string) => (speaker === 'narrator' ? 'קריין' : nameOf(speaker));

  const meaningOrReply = (i: number, line: Line) => {
    const ch = line.check!;
    const solved = flow.solved.includes(i);
    const wrong = wrongPicks[i] ?? [];
    const correct = correctIndexOf(i);
    const firstTryRight = attempts.current[i]?.kind === 'choice' && attempts.current[i]!.index === correct;
    const opts = ch.kind === 'meaning' ? ch.optionsHe : storyReplyOptions(line).options;
    const nodes = opts.map((o, k) =>
      typeof o === 'string' ? (
        <OptionText key={k}>{o}</OptionText>
      ) : (
        // The same Arabic and transliteration as the line it will become (no taps: a tap picks the tile).
        <StoryText key={k} text={resolveGender(o, gender)} phrases={[]} showTranslit={showTranslit} activePhrase={null} onPhrase={() => undefined} />
      ),
    );
    const marks: OptionMark[] = opts.map((_, k) => (k === correct && (solved || wrong.length > 0) ? 'right' : wrong.includes(k) ? 'wrong' : undefined));
    const who = castOf(line.speaker);
    const prompt =
      ch.kind === 'meaning'
        ? (ch.promptHe ?? 'מה נאמר כאן?')
        : `מה ${nameOf(line.speaker)} ${who?.gender === 'f' ? 'תענה' : 'יענה'}?`;
    const note = solved
      ? { text: firstTryRight ? 'נכון!' : 'זו התשובה הנכונה', ok: true }
      : wrong.length > 0
        ? { text: heG('לא בדיוק. {בחר|בחרי} בתשובה הירוקה', gender), ok: false }
        : undefined;
    return (
      <CheckFrame key={`check-${i}`} line={i} prompt={prompt} note={note}>
        <StoryOptions nodes={nodes} marks={marks} locked={solved} onPick={(k) => pick(i, k)} />
      </CheckFrame>
    );
  };

  // The tap bubble sits over the newest line that can be read (not a hidden `build` line), so it is always in view.
  let coachLine = -1;
  for (let k = flow.shown - 1; k >= 0 && !questionsOnly; k--) {
    if (!(askedKind(lines[k], silent) === 'build' && builds[k] === undefined)) {
      coachLine = k;
      break;
    }
  }
  const lineRow = (i: number, hidden: boolean, hiddenLabel?: string) => {
    const line = lines[i]!;
    const kind = askedKind(line, silent);
    return (
      <StoryLineRow
        key={`line-${i}`}
        index={i}
        speaker={line.speaker === 'narrator' ? undefined : castOf(line.speaker)}
        current={questionsOnly ? hidden : i === flow.shown - 1}
        text={line.text}
        phrases={line.phrases}
        hidden={hidden}
        hiddenLabel={hiddenLabel}
        mark={kind === 'build' ? builds[i] : undefined}
        playing={playing && i === flow.shown - 1}
        showTranslit={showTranslit}
        activePhrase={activePhraseOf(i)}
        onPhrase={(p) => onPhrase(i, p)}
        onReplay={silent ? undefined : () => play(line.text, lineAudio(line.speaker))}
        onReplaySlow={silent ? undefined : () => play(line.text, { ...lineAudio(line.speaker), slow: true })}
        coach={!storyTapSeen && !hidden && i === coachLine ? heG('{לחץ|לחצי} על מילה כדי לראות את התרגום', gender) : undefined}
      />
    );
  };

  const buildRow = (i: number, line: Line) => (
    <CheckFrame
      key={`check-${i}`}
      line={i}
      prompt="{בנה|בני} את מה ששמעת"
      note={(buildMisses[i] ?? 0) > 0 ? { text: 'לא בדיוק. {נסה|נסי} שוב', ok: false } : undefined}
    >
      <BuildCheck
        key={`build-${buildMisses[i] ?? 0}`}
        line={line}
        gender={gender}
        showTranslit={showTranslit}
        missed={(buildMisses[i] ?? 0) > 0}
        onSubmit={(tiles) => submitBuild(i, tiles)}
        onGiveUp={() => giveUpBuild(i)}
        onCantListen={onCantListen}
        onReady={scrollToEnd}
      />
    </CheckFrame>
  );

  const rows: ReactNode[] = [];
  if (questionsOnly) {
    // Only the checks, each under the line it asks about: hidden while the check is open, read once it is answered.
    const heardLabel = 'הקשיבו שוב…';
    const placed = new Set<number>();
    const push = (i: number, hidden: boolean, label?: string) => {
      if (placed.has(i)) return;
      placed.add(i);
      rows.push(lineRow(i, hidden, label));
    };
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!;
      const kind = askedKind(line, silent);
      if (!kind) continue;
      const solved = flow.solved.includes(i);
      const isOpen = open?.line === i;
      if (!solved && !isOpen && !(kind === 'build' && builds[i] !== undefined)) continue;
      if (kind === 'reply') {
        if (isOpen && i > 0) push(i - 1, true, heardLabel);
        rows.push(meaningOrReply(i, line));
        if (solved) push(i, false);
      } else if (kind === 'meaning') {
        push(i, isOpen, heardLabel);
        rows.push(meaningOrReply(i, line));
      } else {
        push(i, builds[i] === undefined);
        if (isOpen) rows.push(buildRow(i, line));
      }
    }
  }
  for (let i = 0; !questionsOnly && i < flow.shown + (open?.kind === 'reply' && open.line === flow.shown ? 1 : 0); i++) {
    const line = lines[i]!;
    const kind = askedKind(line, silent);
    const shown = i < flow.shown;
    // A reply check sits in front of its line (it is asked before the line is shown).
    if (kind === 'reply' && (flow.solved.includes(i) || open?.line === i)) rows.push(meaningOrReply(i, line));
    if (!shown) continue;
    const hidden = kind === 'build' && builds[i] === undefined;
    rows.push(lineRow(i, hidden));
    if (kind === 'meaning' && (flow.solved.includes(i) || open?.line === i)) rows.push(meaningOrReply(i, line));
    if (kind === 'build' && open?.line === i) rows.push(buildRow(i, line));
  }

  return (
    <View style={styles.wrap}>
      {started ? (
        <StoryTitle titleHe={exercise.titleHe} sceneHe={exercise.sceneHe} />
      ) : (
        <StoryIntro titleHe={exercise.titleHe} sceneHe={exercise.sceneHe} cast={cast} speaking={listening !== null ? lines[listening]!.speaker : null} />
      )}
      {!started && listenMode ? (
        <View style={styles.start}>
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }} testID="story-listen-status">
            {listening !== null
              ? `${speakerLabel(lines[listening]!.speaker)} · ${listening + 1} מתוך ${lines.length}`
              : heard
                ? heG('שמעת הכול. עכשיו לשאלות. אם היה קשה, אפשר להאזין שוב או לקרוא את הטקסט', gender)
                : heG('הסיפור הזה להאזנה, בלי טקסט. {הקשב|הקשיבי} עד הסוף, ואז יבואו השאלות', gender)}
          </AppText>
          {heard && listening === null ? (
            <>
              <Button testID="story-listen-first" title="להאזין שוב" variant="secondary" onPress={() => listenFrom(0)} fullWidth />
              <Button testID="story-read-text" title="לקרוא את הטקסט" variant="ghost" size="sm" onPress={startReading} fullWidth />
            </>
          ) : null}
        </View>
      ) : null}
      {!started && !listenMode && !silent && audioOn ? (
        <View style={styles.start}>
          <Button
            testID="story-listen-first"
            title={listening !== null ? 'עצירה' : heard ? 'להאזין שוב' : 'להאזין קודם, בלי טקסט'}
            variant="secondary"
            onPress={() => (listening !== null ? stopListening() : listenFrom(0))}
            fullWidth
          />
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }} testID="story-listen-status">
            {listening !== null
              ? `${speakerLabel(lines[listening]!.speaker)} · ${listening + 1} מתוך ${lines.length}`
              : heard
                ? heG('שמעת את כל הסיפור. עכשיו {קרא|קראי} אותו, או {עבור|עברי} ישר לשאלות', gender)
                : heG('{נסה|נסי} להבין את הסיפור באוזן לפני שקוראים', gender)}
          </AppText>
          {heard && listening === null ? (
            <Button testID="story-questions-only" title="ישר לשאלות" variant="secondary" onPress={startQuestions} fullWidth />
          ) : null}
        </View>
      ) : null}
      {started ? <View style={styles.lines}>{rows}</View> : null}
    </View>
  );
}

/** A `build` check: tiles of the line the learner just heard; "בדיקה" grades the first attempt. */
function BuildCheck({
  line,
  gender,
  showTranslit,
  missed,
  onSubmit,
  onGiveUp,
  onCantListen,
  onReady,
}: {
  line: Line;
  gender: ExerciseProps['gender'];
  showTranslit: boolean;
  /** An earlier order was wrong: the tiles are fresh again and "הצגת התשובה" is offered. */
  missed: boolean;
  onSubmit: (tiles: string[]) => void;
  onGiveUp: () => void;
  onCantListen?: () => void;
  /** Every tile is placed: bring "בדיקה" into view (Ben's report 2026-12-07: the card was taller than the screen). */
  onReady?: () => void;
}) {
  const [placed, setPlaced] = useState<string[] | undefined>();
  const lineWords = line.text.ar.split(/\s+/).filter(Boolean).length;
  const full = !!placed && placed.length >= lineWords;
  useEffect(() => {
    if (!full) return;
    const t = setTimeout(() => onReady?.(), 80);
    return () => clearTimeout(t);
  }, [full, onReady]);
  const tilesTranslit = useSectionTranslit(showTranslit);
  const tiles = useMemo<TileSpec[]>(() => {
    const check = line.check;
    const distractors = check?.kind === 'build' ? (check.distractors ?? []) : [];
    const tr = translitByWord(line.text, gender, distractors);
    return storyBuildTiles(line).map((text) => ({ text, translit: tilesTranslit ? tr.get(text) : undefined }));
  }, [line, gender, tilesTranslit]);
  return (
    // Compact like a dialogue turn (Ben, 2026-12-09: "צריך לצמצם את הגודל"): smaller tiles and lines, a small button.
    <View style={{ gap: 8, alignSelf: 'stretch' }}>
      <TileBuilder tiles={tiles} script="ar" disabled={false} onChange={setPlaced} compact />
      <Button title="בדיקה" size="sm" fullWidth disabled={!placed} testID="story-build-check" onPress={() => placed && onSubmit(placed)} />
      {missed ? <Button title="הצגת התשובה" variant="ghost" size="sm" fullWidth testID="story-build-give-up" onPress={onGiveUp} /> : null}
      <CantListenButton onPress={onCantListen} disabled={false} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 24, alignSelf: 'stretch' },
  lines: { gap: S.line, alignSelf: 'stretch' },
  start: { gap: 8, alignSelf: 'stretch' },
});
