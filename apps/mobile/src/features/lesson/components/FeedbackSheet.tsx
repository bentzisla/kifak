import type { ArText, Exercise, Gender } from '@app/content-schema';
import type { Answer, CheckResult, DiffSegment } from '@app/core';
import { useEffect } from 'react';
import { AccessibilityInfo, ScrollView, StyleSheet, Text, View } from 'react-native';
import Animated, { SlideInDown } from 'react-native-reanimated';

import { useArabicAudio } from '@/features/audio';
import { AppText, Button, elevation, space, type, useTheme } from '@/ui';

import { hasArabic, lexiconTranslit } from '../text';
import { ArabicBlock } from './ArabicBlock';
import { AudioButton } from './AudioButton';
import { rowFromRight } from './layout';

const CORRECT_TITLES = ['נכון!', 'בול!', 'מצוין!', 'יפה מאוד!'];
const WRONG_TITLES = ['לא בדיוק', 'כמעט שם', 'עוד נתקן את זה'];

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
  onContinue: () => void;
}

/** Bottom sheet replacing the "בדיקה" button after submit (docs/03 §11.2.2). */
export function FeedbackSheet({ exercise, result, answer, gender, showTranslit, attempts, requeued, onContinue }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  const isPairs = exercise.kind === 'match_pairs';
  const isDialogue = exercise.kind === 'dialogue';
  const v = result.verdict;

  // match_pairs "wrong" = pairs were matched after mistakes: a gentle "done" sheet without the answer.
  const tone: 'correct' | 'almost' | 'wrong' = isPairs && v === 'wrong' ? 'almost' : v;
  const palette = {
    correct: { bg: c.successSoft, fg: c.onSuccessSoft, accent: c.success, onAccent: c.textInverse, button: 'success' as const, icon: '✓' },
    almost: { bg: c.warningSoft, fg: c.onWarningSoft, accent: c.warning, onAccent: c.onWarning, button: 'ember' as const, icon: '!' },
    wrong: { bg: c.errorSoft, fg: c.onErrorSoft, accent: c.error, onAccent: c.textInverse, button: 'danger' as const, icon: '✕' },
  }[tone];

  const lineResults = result.lines ?? [];
  const okLines = lineResults.filter((l) => l.verdict !== 'wrong').length;
  const title = isPairs
    ? v === 'correct'
      ? 'כל הזוגות נכונים!'
      : 'סיימנו!'
    : isDialogue
      ? `${okLines} מתוך ${lineResults.length} שורות נכונות`
      : v === 'correct'
        ? CORRECT_TITLES[attempts % CORRECT_TITLES.length]!
        : v === 'almost'
          ? 'כמעט! שימו לב לכתיב'
          : WRONG_TITLES[attempts % WRONG_TITLES.length]!;

  useEffect(() => {
    try {
      AccessibilityInfo.announceForAccessibility(title);
    } catch {
      // ignore (web)
    }
  }, [title]);

  return (
    <Animated.View
      entering={SlideInDown.duration(240)}
      testID="feedback-sheet"
      accessibilityLiveRegion="assertive"
      style={[styles.sheet, { backgroundColor: palette.bg, borderTopColor: palette.accent }]}
    >
      <View testID={`verdict-${v}`} style={styles.titleRow}>
        <View style={[styles.iconCircle, { backgroundColor: palette.accent }]}>
          <Text style={[styles.icon, { color: palette.onAccent }]}>{palette.icon}</Text>
        </View>
        <AppText variant="heH2" testID="feedback-title" style={{ color: palette.fg }}>
          {title}
        </AppText>
      </View>

      <ScrollView style={styles.body} contentContainerStyle={{ gap: space.s3 }}>
        {v === 'almost' && !isPairs && answer?.kind === 'typed' && (
          <AlmostDiff typed={answer.text} diff={result.diff} correct={result.correctAnswer} fg={palette.fg} />
        )}
        {((v === 'wrong' && !isPairs && !isDialogue) ||
          (v === 'almost' && !isPairs && !isDialogue && answer?.kind !== 'typed')) && (
          <>
            <AppText variant="heSmall" style={{ color: palette.fg, textAlign: 'right' }}>
              התשובה הנכונה:
            </AppText>
            <CorrectAnswer value={result.correctAnswer} gender={gender} showTranslit={showTranslit} fg={palette.fg} />
          </>
        )}
        {isDialogue &&
          lineResults.map((l, i) =>
            l.verdict === 'wrong' ? (
              <View key={i} style={{ gap: space.s2 }}>
                <AppText variant="heSmall" style={{ color: palette.fg, textAlign: 'right' }}>
                  {`שורה ${i + 1}, התשובה הנכונה:`}
                </AppText>
                <CorrectAnswer value={l.correctAnswer} gender={gender} showTranslit={showTranslit} fg={palette.fg} />
              </View>
            ) : null,
          )}
        {requeued && (
          <AppText variant="heSmall" style={{ color: palette.fg, textAlign: 'right' }}>
            עוד ננסה את זה שוב בהמשך
          </AppText>
        )}
      </ScrollView>

      <Button title="המשך" variant={palette.button} fullWidth testID="continue" onPress={onContinue} />
    </Animated.View>
  );
}

function CorrectAnswer({ value, gender, showTranslit, fg }: { value: ArText | string; gender: Gender; showTranslit: boolean; fg: string }) {
  const { play, enabled } = useArabicAudio();
  if (typeof value !== 'string') {
    return (
      <View style={styles.answerRow}>
        <AudioButton size="sm" muted={!enabled} onPress={() => play(value)} />
        <ArabicBlock text={value} gender={gender} showTranslit={showTranslit} size="M" />
      </View>
    );
  }
  if (hasArabic(value)) {
    const tr = showTranslit ? lexiconTranslit(value, gender) : undefined;
    return (
      <View style={styles.answerRow}>
        <AudioButton size="sm" muted={!enabled} onPress={() => play(value)} />
        <View style={{ alignItems: 'center' }}>
          <Text style={[styles.ar, { color: fg }]}>{value}</Text>
          {tr ? <AppText variant="trM" style={{ color: fg }}>{tr}</AppText> : null}
        </View>
      </View>
    );
  }
  return (
    <AppText variant="heBodyStrong" style={{ color: fg, textAlign: 'right' }}>
      {value}
    </AppText>
  );
}

/** "What you typed" over "the correct one", the differing characters bold + underlined (not colour alone). */
function AlmostDiff({ typed, diff, correct, fg }: { typed: string; diff: DiffSegment[] | undefined; correct: ArText | string; fg: string }) {
  const { theme } = useTheme();
  const warn = theme.colors.warning;
  const correctText = typeof correct === 'string' ? correct : correct.ar;
  const line = (skip: DiffSegment['type'], fallback: string) =>
    diff ? (
      <Text style={[hasArabic(fallback) ? styles.ar : styles.he, { color: fg }]}>
        {diff
          .filter((s) => s.type !== skip)
          .map((s, i) =>
            s.type === 'same' ? (
              <Text key={i}>{s.text}</Text>
            ) : (
              <Text key={i} style={{ fontWeight: '800', textDecorationLine: 'underline', textDecorationColor: warn, backgroundColor: warn }}>
                {s.text}
              </Text>
            ),
          )}
      </Text>
    ) : (
      <Text style={[hasArabic(fallback) ? styles.ar : styles.he, { color: fg }]}>{fallback}</Text>
    );
  return (
    <View style={{ gap: space.s2 }}>
      <AppText variant="heSmall" style={{ color: fg, textAlign: 'right' }}>
        מה שכתבתם:
      </AppText>
      {line('added', typed)}
      <AppText variant="heSmall" style={{ color: fg, textAlign: 'right' }}>
        הנכון:
      </AppText>
      {line('removed', correctText)}
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    paddingHorizontal: space.gutter,
    paddingTop: space.s5,
    paddingBottom: space.s5,
    gap: space.s4,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 3,
    shadowColor: elevation.shadowLg.ios.shadowColor,
    shadowOpacity: elevation.shadowLg.ios.shadowOpacity,
    shadowOffset: elevation.shadowLg.ios.shadowOffset,
    shadowRadius: elevation.shadowLg.ios.shadowRadius,
    elevation: elevation.shadowLg.android,
  },
  iconCircle: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: rowFromRight, alignItems: "center", gap: space.s3 },
  icon: { fontSize: 18, lineHeight: 22, fontWeight: '800', textAlign: 'center' },
  body: { maxHeight: 220 },
  answerRow: { flexDirection: 'row', alignItems: 'center', gap: space.s3 },
  ar: { fontFamily: type.arM.fontFamily, fontSize: type.arM.fontSize, lineHeight: type.arM.lineHeight, writingDirection: 'rtl', textAlign: 'right' },
  he: { fontFamily: type.heBody.fontFamily, fontSize: type.heBody.fontSize, lineHeight: type.heBody.lineHeight, writingDirection: 'rtl', textAlign: 'right' },
});
