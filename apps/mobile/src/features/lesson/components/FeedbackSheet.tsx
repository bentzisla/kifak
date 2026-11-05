import type { ArText, Exercise, Gender } from '@app/content-schema';
import { correctRunTitle, heG, isCorrectRunMilestone, resolveGender, stripRich, type Answer, type CheckResult, type DiffSegment, type WordDiff } from '@app/core';
import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { AccessibilityInfo, Animated, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';

import { useArabicAudio } from '@/features/audio';
import { ReportButton } from '@/features/reports/ReportButton';
import { AppText, Button, Icon, elevation, space, surfaceShadow, type, useReduceMotion, useTheme, type IconName } from '@/ui';

import { lexicon, type CardRef } from '@/data';
import { answerCardLabel, feedbackBodyMaxHeight, listenMeaning, wordChangeLines } from '../feedbackLayout';
import { arTextsOf } from '../inlineTranslit';
import { isArabicAnswer, lexiconTranslit } from '../text';
import { ArabicBlock } from './ArabicBlock';
import { AudioButton } from './AudioButton';
import { ExplainFeedbackIcons } from './CardFeedback';
import { rowFromRight } from './layout';
import { StreakBurst } from './StreakBurst';
import { markArabic, RichLine, RLM, useRunTranslit } from './TipBody';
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
  const editShowsAnswer = v === 'wrong' && !isPairs && answer?.kind === 'typed' && !!result.words && typeof result.correctAnswer !== 'string';
  const answerLabel = answerCardLabel({
    kind: exercise.kind,
    verdict: v,
    answerKind: answer?.kind,
    skipped: result.skipped,
    expectedCount: exercise.kind === 'speak_respond' ? exercise.expected.length : undefined,
    matched: result.matched,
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

  // The sheet rises a little and fades in with React Native's own Animated, never a Reanimated `entering` animation: on
  // Android that can leave the sheet drawn mid-screen with its "המשך" touch target elsewhere (learner reports from a review:
  // the sheet stuck in the middle and could not be dismissed), as it did to the explanation sheet before (f790b1f7). The
  // motion ends at the sheet's own layout position, so a layout change while it runs (the keyboard closing) cannot strand it.
  const reduceMotion = useReduceMotion();
  const enter = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduceMotion) enter.setValue(1);
    else Animated.timing(enter, { toValue: 1, duration: 240, useNativeDriver: true }).start();
  }, [enter, reduceMotion]);
  const enterStyle = { opacity: enter, transform: [{ translateY: enter.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }] };

  return (
    <Animated.View
      testID="feedback-sheet"
      accessibilityLiveRegion="assertive"
      style={[
        styles.sheet,
        { backgroundColor: palette.bg },
        // Light: a soft upward shadow; dark: no shadow, a hairline where the sheet meets the exercise (docs/03 §4.3).
        colorScheme === 'dark' ? { borderTopWidth: 1, borderTopColor: c.border } : surfaceShadow(elevation.shadowLg, colorScheme),
        enterStyle,
      ]}
    >
      <View testID={runMilestone ? `correct-run-${correctRun}` : undefined}>
        <View testID={`verdict-${v}`} style={styles.titleRow}>
          <View style={styles.verdict}>
            <View style={[styles.iconCircle, { backgroundColor: palette.accent }]}>
              <Icon name={palette.icon} size={19} color={palette.onAccent} strokeWidth={3} />
            </View>
            {/* A milestone title stays on one line (it shrinks to fit beside the badge), so the celebration never makes the sheet taller. */}
            <AppText
              variant="heH2"
              testID="feedback-title"
              numberOfLines={runMilestone ? 1 : undefined}
              adjustsFontSizeToFit={runMilestone}
              minimumFontScale={0.7}
              style={{ color: palette.fg, flexShrink: 1 }}
            >
              {title}
            </AppText>
            {runMilestone && <StreakBurst n={correctRun} />}
          </View>
          {onReport ? <ReportButton onPress={onReport} color={palette.fg} /> : null}
        </View>
      </View>

      <ScrollView style={[styles.body, { maxHeight: feedbackBodyMaxHeight(windowHeight) }]} contentContainerStyle={{ gap: space.s3 }} showsVerticalScrollIndicator={false}>
        {v === 'almost' && !isPairs && answer?.kind === 'typed' && (
          <AlmostDiff typed={answer.text} diff={result.diff} words={result.words} correct={result.correctAnswer} gender={gender} showTranslit={showTranslit} />
        )}
        {v === 'wrong' && !isPairs && answer?.kind === 'typed' && (
          <TypedAttempt typed={answer.text} diff={result.typedDiff} words={result.words} correct={editShowsAnswer ? result.correctAnswer : undefined} />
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
            <RichLine line={RLM + markArabic(heG(exercise.explainHe, gender))} variant="heSmall" translit={explainTranslit} />
          </View>
        )}
        {requeued && (
          <AppText variant="heSmall" style={{ color: palette.fg, textAlign: 'auto' }}>
            עוד ננסה את זה שוב בהמשך
          </AppText>
        )}
      </ScrollView>

      <Button title={tone === 'correct' ? 'המשך' : 'הבנתי'} variant={tone === 'correct' ? 'success' : 'ink'} fullWidth testID="continue" onPress={onContinue} />
    </Animated.View>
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
          <ArabicBlock text={value} gender={gender} showTranslit={showTranslit} size="M" bothForms={bothForms} />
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
 */
function WordLine({ words, side, bg, fg, accent }: { words: WordDiff[]; side: 'typed' | 'expected' | 'edit'; bg: string; fg: string; accent: string }) {
  const { theme } = useTheme();
  const c = theme.colors;
  // `edit`: the learner's answer as a suggested edit (docs/plans/2026-11-redesign.md, the wrong-answer sheet): a wrong or
  // extra word struck through, the word that belongs there inserted beside it.
  type Shown = { text: string; mark?: 'marked' | 'struck' | 'inserted' };
  const shown = words.flatMap((w): Shown[] => {
    if (w.type === 'same') return [{ text: side === 'expected' ? w.expected : w.typed }];
    if (side === 'edit') {
      if (w.type === 'changed') return [{ text: w.typed, mark: 'struck' }, { text: w.expected, mark: 'inserted' }];
      if (w.type === 'missing') return [{ text: w.expected, mark: 'inserted' }];
      return [{ text: w.typed, mark: 'struck' }];
    }
    if (w.type === 'changed') return [{ text: side === 'typed' ? w.typed : w.expected, mark: 'marked' }];
    if (w.type === 'missing') return side === 'typed' ? [{ text: '＿', mark: 'marked' }] : [{ text: w.expected, mark: 'marked' }];
    return side === 'typed' ? [{ text: w.typed, mark: 'marked' }] : [];
  });
  const arabic = shown.some((w) => isArabicAnswer(w.text));
  const markStyle = (m: NonNullable<Shown['mark']>) =>
    m === 'struck'
      ? { color: c.error, textDecorationLine: 'line-through' as const, textDecorationStyle: 'solid' as const, textDecorationColor: c.error }
      : m === 'inserted'
        ? { fontWeight: '800' as const, color: c.onSuccessSoft, backgroundColor: c.successSoft }
        : { fontWeight: '800' as const, color: fg, backgroundColor: bg, textDecorationLine: 'underline' as const, textDecorationStyle: 'solid' as const, textDecorationColor: accent };
  return (
    <Text testID={side === 'expected' ? 'feedback-expected' : 'feedback-typed'} style={[arabic ? styles.arL : styles.heL, { color: c.text }]}>
      {shown.map((w, i) => (
        <Text key={i}>
          {i > 0 ? ' ' : ''}
          {w.mark ? (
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
function ChangeLines({ words, diff, color }: { words: WordDiff[] | undefined; diff: DiffSegment[] | undefined; color: string }) {
  let lines: string[];
  if (words) lines = wordChangeLines(words);
  else {
    const missing = diff?.filter((s) => s.type === 'added').map((s) => s.text.trim()).filter(Boolean) ?? [];
    const extra = diff?.filter((s) => s.type === 'removed').map((s) => s.text.trim()).filter(Boolean) ?? [];
    lines = [missing.length ? `החסר: ${missing.join(' ')}` : '', extra.length ? `המיותר: ${extra.join(' ')}` : ''].filter(Boolean);
  }
  if (lines.length === 0) return null;
  return (
    <View testID="feedback-changes" style={{ gap: space.s1 }}>
      {lines.map((l, i) => (
        <AppText key={i} variant="heSmall" style={{ color, textAlign: 'auto' }}>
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
function TypedAttempt({ typed, diff, words, correct }: { typed: string; diff: DiffSegment[] | undefined; words: WordDiff[] | undefined; correct?: ArText | string }) {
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
        <ChangeLines words={words} diff={diff} color={c.textSecondary} />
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
  sheet: {
    flexShrink: 1,
    paddingHorizontal: space.gutter,
    paddingTop: space.s5,
    paddingBottom: space.s5,
    gap: space.s4,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
  },
  iconCircle: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  // Verdict (check + title) at the start edge, the report icon at the opposite corner.
  titleRow: { flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', gap: space.s3 },
  verdict: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, flexShrink: 1 },
  body: { flexShrink: 1 },
  // On the tinted sheet itself (the mockup), no inset white cards.
  labelCard: { gap: space.s1 },
  labelHead: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2 },
  explain: { gap: space.s1 },
  explainHead: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s2 },
  hintRow: { flexDirection: rowFromRight, alignItems: 'center', gap: space.s3, flexWrap: 'wrap' },
  hintAr: { fontFamily: type.arS.fontFamily, fontSize: type.arS.fontSize, lineHeight: type.arS.lineHeight, writingDirection: 'rtl' },
  arL: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize + 6, lineHeight: type.arM.lineHeight + 10, writingDirection: 'rtl', textAlign: 'auto' },
  heL: { fontFamily: type.heBody.fontFamily, fontSize: type.heBody.fontSize + 4, lineHeight: type.heBody.lineHeight + 6, writingDirection: 'rtl', textAlign: 'auto' },
  answerRow: { flexDirection: 'row', alignItems: 'center', alignSelf: 'stretch', gap: space.s3 },
  answerText: { flex: 1, minWidth: 0, alignItems: 'center' },
  ar: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize, lineHeight: type.arM.lineHeight, writingDirection: 'rtl', textAlign: 'auto' },
  he: { fontFamily: type.heBody.fontFamily, fontSize: type.heBody.fontSize, lineHeight: type.heBody.lineHeight, writingDirection: 'rtl', textAlign: 'auto' },
});
