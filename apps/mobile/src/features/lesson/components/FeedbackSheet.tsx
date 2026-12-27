import type { ArText, Exercise, Gender } from '@app/content-schema';
import { correctRunTitle, heG, isCorrectRunMilestone, resolveGender, stripRich, type Answer, type CheckResult, type DiffSegment, type LetterRun, type WordDiff } from '@app/core';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, Easing, PanResponder, Platform, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { useArabicAudio } from '@/features/audio';
import { ReportButton } from '@/features/reports/ReportButton';
import { mkFont, mkLine, mkRadius,  AppText, Button, Icon, fonts, mk, space, type, useReduceMotion, useTheme, type IconName } from '@/ui';

import { lexicon, type CardRef } from '@/data';
import { answerCardLabel, feedbackBodyMaxHeight, feedbackBodyTallHeight, listenMeaning, wordChangeLines } from '../feedbackLayout';
import { dialectNoteLines } from '../dialectNotes';
import { arTextsOf } from '../inlineTranslit';
import { isArabicAnswer, lexiconTranslit } from '../text';
import { activateProps } from './activate';
import { ArabicBlock } from './ArabicBlock';
import { AudioButton } from './AudioButton';
import { ExplainFeedbackIcons } from './CardFeedback';
import { alignStart, rowFromRight } from './layout';
import { StreakBurst } from './StreakBurst';
import { SwipeToContinue } from './SwipeToContinue';
import { RichLine, RichLines, RLM, useRunTranslit } from './TipBody';
import { noteLines } from './tipLines';
import { useSectionTranslit } from './useTranslitFade';

const CORRECT_TITLES = ['נכון!', 'בול!', 'מצוין!', 'יפה מאוד!'];
// Never "כמעט…" here: that word belongs to the amber "almost" verdict (docs/plans/2026-10-ui-redesign.md §6).
const WRONG_TITLES = ['לא בדיוק', 'עוד לא', 'עוד נתקן את זה'];

interface Props {
  exercise: Exercise;
  result: CheckResult;
  answer: Answer | undefined;
  gender: Gender;
  showTranslit: boolean;
  /** Number of submitted answers so far (rotates the title text). */
  attempts: number;
  /** The exercise was re-queued (wrong, not match_pairs). */
  requeued: boolean;
  /** Consecutive correct answers including this one (`SessionState.correctRun`); a milestone swaps the title and adds the burst. */
  correctRun?: number;
  onContinue: () => void;
  /** Opens the problem report sheet (ADR 0011 §2). Absent for a guest: no report icon is shown. */
  onReport?: () => void;
  /** The `explainHe` note as a card (ADR 0018 §5): present when the slot is an authored lesson exercise, which shows "עזר לי" / "לא הבנתי" icons on the note. */
  explainRef?: CardRef;
  /** The production hints the learner took in this exercise (ADR 0020 §5): listed so the cost is clear. */
  hints?: readonly { ar: string; he: string }[];
}

/** Bottom sheet replacing the "בדיקה" button after submit (docs/03 §11.2.2). */
export function FeedbackSheet({ exercise, result, answer, gender, showTranslit, attempts, requeued, correctRun = 0, onContinue, onReport, explainRef, hints }: Props) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const { height: windowHeight } = useWindowDimensions();
  const isPairs = exercise.kind === 'match_pairs';
  const isDialogue = exercise.kind === 'dialogue';
  // translate_select showed its options with both gender forms (open item I12); its correct answer does too.
  const bothForms = exercise.kind === 'translate_select';
  const v = result.verdict;
  const meaning = listenMeaning(exercise, lexicon);
  // Arabic quoted in the "למה?" note gets its transliteration, the exercise's own first (Ben's report 2026-11-03).
  const exerciseTexts = useMemo(() => arTextsOf(exercise), [exercise]);
  const explainTranslit = useRunTranslit(showTranslit, exerciseTexts);
  // The "correct answer" card (D4: also after a correct speak_respond, so its model answer is always seen and heard).
  // The mockup's wrong answer: a typed sentence shown as an edit (struck word, inserted word) already shows the right
  // answer, so it gets no second card; its audio sits beside the edit.
  // The mockup's wrong sheet: the learner's own sentence with the wrong word struck and the right one beside it. A typed
  // answer, or tiles with a wrong, missing or extra tile (core leaves `words` out for tiles only in the wrong order).
  // A correct answer in a spoken variant of the taught form: why it is also right (Ben, 2026-11-06).
  const dialectLines = v === 'correct' ? dialectNoteLines(result.dialect) : [];
  const attempt = answer?.kind === 'typed' ? answer.text : answer?.kind === 'tiles' ? answer.tiles.join(' ') : undefined;
  const editShowsAnswer = v === 'wrong' && !isPairs && attempt !== undefined && !!result.words && typeof result.correctAnswer !== 'string';
  const answerLabel = answerCardLabel({
    kind: exercise.kind,
    verdict: v,
    answerKind: answer?.kind,
    skipped: result.skipped,
    expectedCount: exercise.kind === 'speak_respond' ? exercise.expected.length : undefined,
    matched: result.matched,
    dialect: dialectLines.length > 0,
  });

  // match_pairs "wrong" = pairs were matched after mistakes: a gentle "done" sheet without the answer.
  const tone: 'correct' | 'almost' | 'wrong' = isPairs && v === 'wrong' ? 'almost' : v;
  const palette = {
    correct: { bg: c.successSoft, fg: c.onSuccessSoft, accent: c.success, onAccent: c.textInverse, icon: 'check' as IconName },
    almost: { bg: c.warningSoft, fg: c.onWarningSoft, accent: c.warning, onAccent: c.onWarning, icon: 'almost' as IconName },
    wrong: { bg: c.errorSoft, fg: c.onErrorSoft, accent: c.error, onAccent: c.textInverse, icon: 'close' as IconName },
  }[tone];

  // Only a plain correct answer celebrates; match_pairs and dialogue keep their own titles.
  const runMilestone = v === 'correct' && !result.skipped && !isPairs && !isDialogue && isCorrectRunMilestone(correctRun);
  const lineResults = result.lines ?? [];
  // A speaking line passed after a recognizer miss (`retried`) is not a first-try line: it is not in the count.
  const okLines = lineResults.filter((l) => l.verdict !== 'wrong' && !l.retried).length;
  const title = isPairs
    ? v === 'correct'
      ? 'כל הזוגות נכונים!'
      : 'סיימנו!'
    : isDialogue
      ? `${okLines} מתוך ${lineResults.length} שורות נכונות`
      : v === 'correct'
        ? runMilestone
          ? correctRunTitle(correctRun)
          : CORRECT_TITLES[attempts % CORRECT_TITLES.length]!
        : v === 'almost'
          ? result.addressNumber
            ? 'כמעט. {שים|שימי} לב למי פונים'
            : 'כמעט. {שים|שימי} לב לכתיב'
          : WRONG_TITLES[attempts % WRONG_TITLES.length]!;

  useEffect(() => {
    try {
      AccessibilityInfo.announceForAccessibility(title);
    } catch {
      // ignore (web)
    }
  }, [title]);

  // The motion table's "בדיקה": the check button opens into the sheet (420 ms). A layer behind the content starts as the
  // ink button (inset from the edges, its own height and round ends) and grows to the sheet's full width and height in the
  // verdict's tint; the content fades up after it (the mockup's `.fb` / `.fb.open` / `.fb .in`). React Native's own
  // Animated, never a Reanimated `entering` animation: on Android that can leave the sheet drawn mid-screen with its
  // "המשך" touch target elsewhere (f790b1f7). The sheet itself never moves, so its buttons are where they are drawn.
  const reduceMotion = useReduceMotion();
  const grow = useRef(new Animated.Value(0)).current;
  const enter = useRef(new Animated.Value(0)).current;
  const [sheetH, setSheetH] = useState(0);
  const started = useRef(false);
  const start = (h: number) => {
    if (started.current || h <= 0 || reduceMotion === null) return;
    started.current = true;
    setSheetH(h);
    if (reduceMotion) {
      grow.setValue(1);
      Animated.timing(enter, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      return;
    }
    Animated.timing(grow, { toValue: 1, duration: 420, easing: Easing.bezier(0.2, 0.9, 0.25, 1.05), useNativeDriver: false }).start();
    Animated.timing(enter, { toValue: 1, duration: 300, delay: 250, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  };
  const lastH = useRef(0);
  useEffect(() => {
    if (reduceMotion !== null) start(lastH.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [reduceMotion]);
  const enterStyle = { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [8, 0] }) }] };
  const BTN_H = mk(46);
  // An explanation to read (Ben, 2026-12-27): a swipe instead of the button, and a handle that opens a body cut by its height.
  const explains = !!exercise.explainHe || dialectLines.length > 0;
  const [contentH, setContentH] = useState(0);
  const [atEnd, setAtEnd] = useState(false);
  const low = feedbackBodyMaxHeight(windowHeight);
  const tall = feedbackBodyTallHeight(windowHeight, contentH);
  const [bodyH, setBodyH] = useState<number | undefined>();
  const bodyMax = Math.min(tall, bodyH ?? low);
  const layer = sheetH > 0 && (
    <Animated.View
      pointerEvents="none"
      style={{
        position: 'absolute',
        left: grow.interpolate({ inputRange: [0, 1], outputRange: [space.gutter, 0] }),
        right: grow.interpolate({ inputRange: [0, 1], outputRange: [space.gutter, 0] }),
        bottom: grow.interpolate({ inputRange: [0, 1], outputRange: [space.s5, 0] }),
        height: grow.interpolate({ inputRange: [0, 1], outputRange: [BTN_H, sheetH] }),
        borderTopLeftRadius: grow.interpolate({ inputRange: [0, 1], outputRange: [BTN_H / 2, mk(30)] }),
        borderTopRightRadius: grow.interpolate({ inputRange: [0, 1], outputRange: [BTN_H / 2, mk(30)] }),
        borderBottomLeftRadius: grow.interpolate({ inputRange: [0, 1], outputRange: [BTN_H / 2, 0] }),
        borderBottomRightRadius: grow.interpolate({ inputRange: [0, 1], outputRange: [BTN_H / 2, 0] }),
        backgroundColor: grow.interpolate({ inputRange: [0, 0.35, 1], outputRange: [c.text, palette.bg, palette.bg] }),
        // The mockup's sheet is its tint alone, no shadow; in dark a hairline marks where it meets the exercise.
        ...(colorScheme === 'dark' ? { borderTopWidth: 1, borderColor: c.border } : null),
      }}
    />
  );

  return (
    <View
      testID="feedback-sheet"
      accessibilityLiveRegion="assertive"
      onLayout={(e) => {
        lastH.current = e.nativeEvent.layout.height;
        if (started.current) setSheetH(e.nativeEvent.layout.height);
        else start(e.nativeEvent.layout.height);
      }}
      style={styles.sheet}
    >
      {layer}
      <Animated.View style={[styles.sheetIn, enterStyle]}>
      {tall > low + 1 ? <SheetHandle low={low} tall={tall} height={bodyMax} onHeight={setBodyH} /> : null}
      <View testID={runMilestone ? `correct-run-${correctRun}` : undefined}>
        <View testID={`verdict-${v}`} style={styles.titleRow}>
          <View style={styles.verdict}>
            <View style={[styles.iconCircle, { backgroundColor: palette.accent }]}>
              <Icon name={palette.icon} size={mk(14)} color={palette.onAccent} strokeWidth={3.5} />
            </View>
            {/* A milestone title stays on one line (it shrinks to fit beside the badge), so the celebration never makes the sheet taller. */}
            <AppText
              variant="heH2"
              testID="feedback-title"
              numberOfLines={runMilestone ? 1 : undefined}
              adjustsFontSizeToFit={runMilestone}
              minimumFontScale={0.7}
              // The mockup's `.okh` / `.noh`: 18 pt black, in the verdict's own colour.
              style={{ color: tone === 'almost' ? palette.fg : palette.accent, flexShrink: 1, fontFamily: fonts.fontUi[900], fontSize: mkFont(18), lineHeight: mkLine(25) }}
            >
              {title}
            </AppText>
            {runMilestone && <StreakBurst n={correctRun} />}
          </View>
          {onReport ? <ReportButton onPress={onReport} color={palette.fg} /> : null}
        </View>
      </View>

      <View style={styles.body}>
      <ScrollView
        testID="feedback-body"
        style={[styles.body, { maxHeight: bodyMax }]}
        contentContainerStyle={{ gap: mk(6) }}
        showsVerticalScrollIndicator={false}
        onContentSizeChange={(_w, h) => setContentH(Math.ceil(h))}
        scrollEventThrottle={32}
        onScroll={(e) => {
          const { contentOffset, layoutMeasurement, contentSize } = e.nativeEvent;
          setAtEnd(contentOffset.y + layoutMeasurement.height >= contentSize.height - 8);
        }}
      >
        {v === 'almost' && !isPairs && answer?.kind === 'typed' && (
          <AlmostDiff typed={answer.text} diff={result.diff} words={result.words} correct={result.correctAnswer} gender={gender} showTranslit={showTranslit} />
        )}
        {v === 'wrong' && !isPairs && answer?.kind === 'typed' && (
          <TypedAttempt typed={answer.text} diff={result.typedDiff} words={result.words} correct={editShowsAnswer ? result.correctAnswer : undefined} />
        )}
        {editShowsAnswer && answer?.kind === 'tiles' && (
          <TypedAttempt typed={attempt!} diff={undefined} words={result.words} correct={result.correctAnswer} verb="בחרת" />
        )}
        {dialectLines.length > 0 && (
          <View testID="feedback-dialect" style={styles.explain}>
            <View style={styles.explainHead}>
              <Icon name="lightbulb" size={18} color="primary" />
              <AppText variant="heSmall" color="primary" style={{ flex: 1 }}>
                גם ככה נכון. למה?
              </AppText>
            </View>
            {dialectLines.map((line) => (
              <RichLine key={line} line={RLM + line} variant="heSmall" translit={explainTranslit} />
            ))}
          </View>
        )}
        {answerLabel !== null && !editShowsAnswer && (
          <LabelCard label={answerLabel} tone="good">
            <CorrectAnswer value={result.correctAnswer} gender={gender} showTranslit={showTranslit} bothForms={bothForms} />
          </LabelCard>
        )}
        {meaning ? (
          <View testID="feedback-meaning" style={styles.explain}>
            <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'auto' }}>
              פירוש
            </AppText>
            <AppText variant="heBody" style={{ textAlign: 'auto' }}>
              {meaning}
            </AppText>
          </View>
        ) : null}
        {isDialogue &&
          lineResults.map((l, i) =>
            l.verdict === 'wrong' ? (
              <LabelCard key={i} label={`שורה ${i + 1}, התשובה הנכונה`} tone="good">
                <CorrectAnswer value={l.correctAnswer} gender={gender} showTranslit={showTranslit} />
              </LabelCard>
            ) : null,
          )}
        {hints && hints.length > 0 ? (
          <View testID="feedback-hints" style={styles.explain}>
            <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'auto' }}>
              {hints.length === 1 ? 'רמז שקיבלת' : 'רמזים שקיבלת'} (יחזרו לתרגול מוקדם יותר)
            </AppText>
            {hints.map((h, i) => (
              <View key={`${h.ar}-${i}`} style={styles.hintRow}>
                <Text style={[styles.hintAr, { color: c.text }]} accessibilityLanguage="ar">
                  {h.ar}
                </Text>
                <AppText variant="heSmall" style={{ flexShrink: 1, textAlign: 'auto' }}>
                  {h.he}
                </AppText>
              </View>
            ))}
          </View>
        ) : null}
        {!!exercise.explainHe && (
          <View testID="feedback-explain" style={styles.explain}>
            <View style={styles.explainHead}>
              <Icon name="lightbulb" size={18} color="primary" />
              <AppText variant="heSmall" color="primary" style={{ flex: 1 }}>
                למה?
              </AppText>
              {explainRef ? <ExplainFeedbackIcons cardRef={explainRef} /> : null}
            </View>
            <RichLines lines={noteLines(heG(exercise.explainHe, gender))} variant="heSmall" translit={explainTranslit} />
          </View>
        )}
        {requeued && (
          <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'auto', fontSize: mkFont(11.5), lineHeight: mkLine(16) }}>
            עוד ננסה את זה שוב בהמשך
          </AppText>
        )}
      </ScrollView>
      {contentH > bodyMax + 1 && !atEnd ? <BodyFade color={palette.bg} /> : null}
      </View>

      {explains ? (
        <SwipeToContinue tone={tone === 'correct' ? 'success' : 'ink'} onContinue={onContinue} />
      ) : (
        <Button title={tone === 'correct' ? 'המשך' : 'הבנתי'} variant={tone === 'correct' ? 'success' : 'ink'} fullWidth testID="continue" onPress={onContinue} />
      )}
      </Animated.View>
    </View>
  );
}

/**
 * The handle over the verdict: dragged up, the body grows until all of it shows (or the sheet's limit); let go, it settles at
 * the nearer end. A tap, or a screen reader's activation, switches between the two.
 */
function SheetHandle({ low, tall, height, onHeight }: { low: number; tall: number; height: number; onHeight: (h: number) => void }) {
  const { theme } = useTheme();
  const live = useRef({ low, tall, height, onHeight });
  live.current = { low, tall, height, onHeight };
  const from = useRef(0);
  const toggle = () => {
    const l = live.current;
    l.onHeight(l.height > (l.low + l.tall) / 2 ? l.low : l.tall);
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        from.current = live.current.height;
      },
      onPanResponderMove: (_e, g) => {
        const l = live.current;
        l.onHeight(Math.min(l.tall, Math.max(l.low, from.current - g.dy)));
      },
      onPanResponderRelease: (_e, g) => {
        const l = live.current;
        if (Math.abs(g.dy) < 6) toggle();
        else l.onHeight(g.dy < 0 ? l.tall : l.low);
      },
      onPanResponderTerminationRequest: () => false,
    }),
  ).current;
  const open = height > (low + tall) / 2;
  return (
    <View testID="feedback-handle" accessibilityLabel={open ? 'הקטנת ההסבר' : 'הצגת כל ההסבר'} {...activateProps(toggle)} {...pan.panHandlers} style={[styles.handle, webDrag]}>
      <View style={[styles.handleBar, { backgroundColor: theme.colors.outline }]} />
    </View>
  );
}

const webDrag = Platform.OS === 'web' ? ({ cursor: 'grab', touchAction: 'none' } as object) : null;

/** The body fades into the sheet at its foot while there is more to read below. */
function BodyFade({ color }: { color: string }) {
  return (
    <View pointerEvents="none" style={styles.fade}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id="feedback-fade" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={0} />
            <Stop offset="1" stopColor={color} stopOpacity={1} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#feedback-fade)" />
      </Svg>
    </View>
  );
}

/** A white inset card on the tinted sheet with a small label above its content; the label carries the tone's colour. */
function LabelCard({ label, tone, children }: { label: string; tone: 'good' | 'bad'; children: ReactNode }) {
  return (
    <View style={styles.labelCard}>
      <View style={styles.labelHead}>
        <Icon name={tone === 'good' ? 'check' : 'close'} size={14} color={tone === 'good' ? 'success' : 'error'} strokeWidth={3} />
        <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'auto' }}>
          {label}
        </AppText>
      </View>
      {children}
    </View>
  );
}

function CorrectAnswer({ value, gender, showTranslit, bothForms = false }: { value: ArText | string; gender: Gender; showTranslit: boolean; bothForms?: boolean }) {
  const { play, enabled, hasClip } = useArabicAudio();
  const { theme } = useTheme();
  const plainTranslit = useSectionTranslit(showTranslit);
  const fg = theme.colors.text;
  // AUD-01: no speaker for an answer no clip is keyed by (it would look active and stay silent).
  const audible = hasClip(value);
  if (typeof value !== 'string') {
    return (
      <View style={styles.answerRow}>
        {audible ? <AudioButton size="sm" muted={!enabled} onPress={() => play(value)} testID="feedback-audio" /> : null}
        <View style={styles.answerText}>
          {/* `start`: beside its speaker, under the label. Centred (the block's default), a short answer floated mid-sheet (a learner's report, 2026-12-13). */}
          <ArabicBlock text={value} gender={gender} showTranslit={showTranslit} size="M" align="start" bothForms={bothForms} />
        </View>
      </View>
    );
  }
  // Only an Arabic answer goes to the Arabic face; a Hebrew option or gloss (it may quote Arabic as {ar:…}) is AppText.
  if (isArabicAnswer(value)) {
    const tr = plainTranslit ? lexiconTranslit(value, gender) : undefined;
    return (
      <View style={styles.answerRow}>
        {audible ? <AudioButton size="sm" muted={!enabled} onPress={() => play(value)} testID="feedback-audio" /> : null}
        <View style={styles.answerText}>
          <Text style={[styles.arL, { color: fg }]}>{value}</Text>
          {tr ? <AppText variant="trM" color="textSecondary">{tr}</AppText> : null}
        </View>
      </View>
    );
  }
  return (
    <AppText variant="hePrompt" testID="feedback-answer-he" style={{ textAlign: 'auto' }}>
      {value}
    </AppText>
  );
}

/**
 * Two labelled cards (what you wrote / the correct answer). The differing characters are bold coloured text on a
 * light tint with a solid underline (never dotted: dots under Arabic read as letter dots, audit LIVE-01; never a dark
 * fill behind text), plus a one-line plain-language hint.
 */
function AlmostDiff({
  typed,
  diff,
  words,
  correct,
  gender,
  showTranslit,
}: {
  typed: string;
  diff: DiffSegment[] | undefined;
  words: WordDiff[] | undefined;
  correct: ArText | string;
  gender: Gender;
  showTranslit: boolean;
}) {
  const { theme } = useTheme();
  const plainTranslit = useSectionTranslit(showTranslit);
  const c = theme.colors;
  // The diff lines are plain Text: a Hebrew answer that quotes Arabic shows its words, not its {ar:…} markup.
  const correctText = stripRich(typeof correct === 'string' ? correct : resolveGender(correct, gender).ar);
  const tr = plainTranslit && isArabicAnswer(correctText) ? lexiconTranslit(typeof correct === 'string' ? correct : correctText, gender) : undefined;
  const line = (skip: DiffSegment['type'], fallback: string, bg: string, fg: string, accent: string) => (
    <Text style={[isArabicAnswer(fallback) ? styles.arL : styles.heL, { color: c.text }]}>
      {diff
        ? diff
            .filter((s) => s.type !== skip)
            .map((s, i) =>
              s.type === 'same' ? (
                // On the "what you wrote" line (skip = 'added') a same run shows the learner's own spelling.
                <Text key={i}>{skip === 'added' ? (s.typed ?? s.text) : s.text}</Text>
              ) : (
                <Text
                  key={i}
                  style={{ fontWeight: '800', color: fg, backgroundColor: bg, textDecorationLine: 'underline', textDecorationStyle: 'solid', textDecorationColor: accent }}
                >
                  {s.text}
                </Text>
              ),
            )
        : fallback}
    </Text>
  );
  // The mockup's sheet: with a word diff, "almost" is the same suggested edit as a wrong answer (learner report 2026-11-06,
  // u29.l2: the two labelled cards did not look like the design).
  if (words && typeof correct !== 'string') {
    return (
      <>
        <TypedAttempt typed={typed} diff={diff} words={words} correct={correct} />
        {tr ? <AppText variant="trM" color="textSecondary" style={{ textAlign: 'auto' }}>{tr}</AppText> : null}
      </>
    );
  }
  return (
    <>
      <LabelCard label="מה שכתבת" tone="bad">
        {words ? (
          <WordLine words={words} side="typed" bg={c.errorSoft} fg={c.onErrorSoft} accent={c.error} />
        ) : (
          line('added', typed, c.errorSoft, c.onErrorSoft, c.error)
        )}
        <ChangeLines words={words} diff={diff} color={c.onWarningSoft} />
      </LabelCard>
      <LabelCard label="התשובה הנכונה" tone="good">
        {words ? (
          <WordLine words={words} side="expected" bg={c.successSoft} fg={c.onSuccessSoft} accent={c.success} />
        ) : (
          line('removed', correctText, c.successSoft, c.onSuccessSoft, c.success)
        )}
        {tr ? <AppText variant="trM" color="textSecondary" style={{ textAlign: 'auto' }}>{tr}</AppText> : null}
      </LabelCard>
    </>
  );
}

/**
 * One side of a word diff (`CheckResult.words`): the learner's words (`typed`) or the answer's (`expected`), each word that
 * differs marked whole (Ben, 2026-11-02: a letter marked inside a sentence, or a missing letter not marked at all, was
 * hard to find). A word the other side lacks is marked too; on the learner's side a missing word shows as a marked gap.
 * A near miss (`WordLetters`) marks only its letters that differ (learner report 2026-12-20, بوخعني for بوجعني: "mark only
 * the wrong letters"), in colour alone: a weight or a background inside a word would break the joining of its Arabic
 * letters. A side with no differing letter of its own (a letter left out) marks the word whole, as before.
 */
function WordLine({ words, side, bg, fg, accent }: { words: WordDiff[]; side: 'typed' | 'expected' | 'edit'; bg: string; fg: string; accent: string }) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  // `edit`: the learner's answer as a suggested edit (docs/plans/2026-11-redesign.md, the wrong-answer sheet): a wrong or
  // extra word struck through, the word that belongs there inserted beside it. A word split in two (or two run together)
  // is struck as written, the answer's spelling inserted beside it.
  type Shown = { text: string; mark?: 'marked' | 'struck' | 'inserted'; runs?: LetterRun[] };
  const shown = words.flatMap((w): Shown[] => {
    if (w.type === 'same') return [{ text: side === 'expected' ? w.expected : w.typed }];
    if (w.type === 'missing') return side === 'typed' ? [{ text: '＿', mark: 'marked' }] : [{ text: w.expected, mark: side === 'edit' ? 'inserted' : 'marked' }];
    if (w.type === 'extra') return side === 'expected' ? [] : [{ text: w.typed, mark: side === 'edit' ? 'struck' : 'marked' }];
    const letters = w.type === 'changed' ? w.letters : undefined;
    const own = (runs: LetterRun[] | undefined) => (runs?.some((r) => r.changed) ? runs : undefined);
    if (side === 'edit') return [{ text: w.typed, mark: 'struck', runs: own(letters?.typed) }, { text: w.expected, mark: 'inserted', runs: own(letters?.expected) }];
    return [{ text: side === 'typed' ? w.typed : w.expected, mark: 'marked', runs: own(side === 'typed' ? letters?.typed : letters?.expected) }];
  });
  const arabic = shown.some((w) => isArabicAnswer(w.text));
  if (side === 'edit') {
    // Each word its own box in a wrapping row: a nested Text's background on Android fills the whole (tall) line box, which
    // drew the inserted word as a big green block (learner report 2026-11-06, "the wrong page is a mess").
    const face = arabic ? styles.arL : styles.heL;
    // A near miss colours only its letters that differ: red in the struck word, green in the inserted one, the rest in
    // the text colour.
    const spelled = (w: Shown, color: string) =>
      w.runs
        ? w.runs.map((r, k) => (
            <Text key={k} testID={r.changed ? 'diff-letter' : undefined} style={r.changed ? { color } : undefined}>
              {r.text}
            </Text>
          ))
        : w.text;
    return (
      <View testID="feedback-typed" style={styles.editRow} accessibilityLabel={shown.map((w) => w.text).join(' ')}>
        {shown.map((w, i) =>
          w.mark === 'inserted' ? (
            <View key={i} testID="diff-inserted" style={[styles.inserted, { backgroundColor: colorScheme === 'dark' ? 'rgba(76,200,140,0.18)' : 'rgba(19,128,79,0.18)' }]}>
              <Text style={[face, styles.editWord, { color: w.runs ? c.text : c.success, fontFamily: arabic ? fonts.fontAr[700] : fonts.fontUi[700] }]}>{spelled(w, c.success)}</Text>
            </View>
          ) : (
            <Text
              key={i}
              testID={w.mark === 'struck' ? 'diff-struck' : undefined}
              style={[face, styles.editWord, { color: w.mark === 'struck' && !w.runs ? c.error : c.text }, w.mark === 'struck' ? { textDecorationLine: 'line-through', textDecorationColor: c.error } : null]}
            >
              {spelled(w, c.error)}
            </Text>
          ),
        )}
      </View>
    );
  }
  const markStyle = (m: NonNullable<Shown['mark']>) =>
    m === 'struck'
      ? { color: c.error, textDecorationLine: 'line-through' as const, textDecorationStyle: 'solid' as const, textDecorationColor: c.error }
      : m === 'inserted'
        ? { fontWeight: '700' as const, color: c.success, backgroundColor: colorScheme === 'dark' ? 'rgba(76,200,140,0.18)' : 'rgba(19,128,79,0.18)', borderRadius: 8 }
        : { fontWeight: '800' as const, color: fg, backgroundColor: bg, textDecorationLine: 'underline' as const, textDecorationStyle: 'solid' as const, textDecorationColor: accent };
  return (
    <Text testID={side === 'expected' ? 'feedback-expected' : 'feedback-typed'} style={[arabic ? styles.arL : styles.heL, { color: c.text }]}>
      {shown.map((w, i) => (
        <Text key={i}>
          {i > 0 ? ' ' : ''}
          {w.mark && w.runs ? (
            w.runs.map((r, k) => (
              <Text key={k} testID={r.changed ? 'diff-letter' : undefined} style={r.changed ? { color: accent } : undefined}>
                {r.text}
              </Text>
            ))
          ) : w.mark ? (
            <Text testID={w.mark === 'marked' ? undefined : `diff-${w.mark}`} style={markStyle(w.mark)}>
              {w.mark === 'inserted' ? `\u00A0${w.text}\u00A0` : w.text}
            </Text>
          ) : (
            w.text
          )}
        </Text>
      ))}
    </Text>
  );
}

/** What changed, in words (`wordChangeLines`); without a word diff, the older "missing / extra letters" line. */
function ChangeLines({ words, diff, color, verb }: { words: WordDiff[] | undefined; diff: DiffSegment[] | undefined; color: string; verb?: 'כתבת' | 'בחרת' }) {
  let lines: string[];
  if (words) lines = wordChangeLines(words, verb);
  else {
    const missing = diff?.filter((s) => s.type === 'added').map((s) => s.text.trim()).filter(Boolean) ?? [];
    const extra = diff?.filter((s) => s.type === 'removed').map((s) => s.text.trim()).filter(Boolean) ?? [];
    lines = [missing.length ? `החסר: ${missing.join(' ')}` : '', extra.length ? `המיותר: ${extra.join(' ')}` : ''].filter(Boolean);
  }
  if (lines.length === 0) return null;
  return (
    <View testID="feedback-changes" style={{ gap: space.s1 }}>
      {lines.map((l, i) => (
        <AppText key={i} variant="heSmall" style={{ color, textAlign: 'auto', fontSize: mkFont(12.5), lineHeight: mkLine(18) }}>
          {l}
        </AppText>
      ))}
    </View>
  );
}

/**
 * A wrong typed answer as the learner wrote it, the parts that differ from the nearest accepted answer marked, and what is
 * missing or extra (Ben, 2026-10-26: after 1.9.81 narrowed "almost", a wrong answer showed only the right one). The right
 * answer follows in its own card, with its audio.
 */
function TypedAttempt({
  typed,
  diff,
  words,
  correct,
  verb,
}: {
  typed: string;
  diff: DiffSegment[] | undefined;
  words: WordDiff[] | undefined;
  correct?: ArText | string;
  /** "בחרת" for tiles; "כתבת" by default. */
  verb?: 'כתבת' | 'בחרת';
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const { play, enabled, hasClip } = useArabicAudio();
  if (words && correct !== undefined) {
    // The mockup: the sentence as an edit straight on the sheet (no card, no label), what changed under it.
    return (
      <View style={{ gap: space.s2 }}>
        <View style={styles.answerRow}>
          <View style={{ flex: 1, minWidth: 0 }}>
            <WordLine words={words} side="edit" bg={c.errorSoft} fg={c.onErrorSoft} accent={c.error} />
          </View>
          {hasClip(correct) ? <AudioButton size="sm" muted={!enabled} onPress={() => play(correct)} testID="feedback-audio" /> : null}
        </View>
        <ChangeLines words={words} diff={diff} color={c.text} verb={verb} />
      </View>
    );
  }
  return (
    <LabelCard label="מה שכתבת" tone="bad">
      {words ? (
        <WordLine words={words} side="edit" bg={c.errorSoft} fg={c.onErrorSoft} accent={c.error} />
      ) : (
        <Text testID="feedback-typed" style={[isArabicAnswer(typed) ? styles.arL : styles.heL, { color: c.text }]}>
          {diff
            ? diff
                .filter((s) => s.type !== 'added')
                .map((s, i) =>
                  s.type === 'same' ? (
                    <Text key={i}>{s.typed ?? s.text}</Text>
                  ) : (
                    <Text
                      key={i}
                      style={{ fontWeight: '800', color: c.onErrorSoft, backgroundColor: c.errorSoft, textDecorationLine: 'underline', textDecorationStyle: 'solid', textDecorationColor: c.error }}
                    >
                      {s.text}
                    </Text>
                  ),
                )
            : typed}
        </Text>
      )}
      <ChangeLines words={words} diff={diff} color={c.textSecondary} />
    </LabelCard>
  );
}

const styles = StyleSheet.create({
  // The mockup's `.sheet` / `.fb.open`: 30 pt top corners, 18 pt inset.
  sheet: { flexShrink: 1 },
  sheetIn: { flexShrink: 1, paddingHorizontal: mk(18), paddingTop: mk(18), paddingBottom: mk(22), gap: mk(8) },
  iconCircle: { width: mk(26), height: mk(26), borderRadius: mkRadius(13), alignItems: 'center', justifyContent: 'center' },
  // Verdict (check + title) at the start edge, the report icon at the opposite corner.
  titleRow: { flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', gap: space.s3 },
  verdict: { flexDirection: rowFromRight, alignItems: 'center', gap: mk(8), flexShrink: 1 },
  body: { flexShrink: 1 },
  // A tall touch area around a small bar, inside the sheet's own top padding.
  handle: { alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center', height: 36, marginTop: -mk(18), marginBottom: -mk(10) },
  handleBar: { width: 44, height: 5, borderRadius: 3 },
  fade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 40 },
  // On the tinted sheet itself (the mockup), no inset white cards.
  labelCard: { gap: space.s1 },
  labelHead: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2 },
  explain: { gap: space.s1 },
  explainHead: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2 },
  hintRow: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, flexWrap: 'wrap' },
  hintAr: { fontFamily: type.arS.fontFamily, fontSize: type.arS.fontSize, lineHeight: type.arS.lineHeight, writingDirection: 'rtl' },
  // The mockup's `.diff`: 24 pt Arabic with room for the marks (line height 2.1).
  // `alignSelf: 'stretch'`: the line spans its column, never its own measured width (see ArabicText: a shrink-wrapped
  // line could lose its last word on Android). 22 in Noto Sans Arabic is as wide as 24 was in Noto Naskh.
  arL: { fontFamily: type.arM.fontFamily, fontSize: mkFont(22), lineHeight: mkLine(22 * 1.9), writingDirection: 'rtl', textAlign: 'auto', alignSelf: 'stretch' },
  heL: { fontFamily: type.heBody.fontFamily, fontSize: type.heBody.fontSize + 4, lineHeight: type.heBody.lineHeight + 6, writingDirection: 'rtl', textAlign: 'auto' },
  answerRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: space.s3 },
  // The mockup's `.diff`: words a space apart, the inserted one on a soft green chip (radius 8, 0 6 padding).
  editRow: { flexDirection: rowFromRight, flexWrap: 'wrap', alignItems: 'center', columnGap: mk(6), rowGap: mk(4) },
  editWord: { lineHeight: Math.round(mk(24) * 1.5) },
  inserted: { borderRadius: 8, paddingHorizontal: mk(6) },
  answerText: { flex: 1, minWidth: 0, alignItems: alignStart },
  ar: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize, lineHeight: type.arM.lineHeight, writingDirection: 'rtl', textAlign: 'auto' },
  he: { fontFamily: type.heBody.fontFamily, fontSize: type.heBody.fontSize, lineHeight: type.heBody.lineHeight, writingDirection: 'rtl', textAlign: 'auto' },
});
