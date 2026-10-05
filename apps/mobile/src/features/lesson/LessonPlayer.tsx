import type { Lesson } from '@app/content-schema';
import { lessonOrder } from '@app/content-schema';
import {
  advance,
  choiceAnswerGloss,
  glossConcealFor,
  lookupHebrewGloss,
  heG,
  introducedByLesson,
  introducedIdsAt,
  lookupWordGloss,
  skipListeningFromHere,
  skipSpeakingFromHere,
  createSession,
  current,
  finishSession,
  isFinished,
  isReviewLessonId,
  progress,
  submit,
  unitIdOfLessonId,
  type Answer,
  type CheckResult,
  type SessionState,
  type SessionSummary,
  type WordGloss,
} from '@app/core';
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';

import { course, getUnit, lexicon, useAppStore } from '@/data';
import { AppText, Button, Screen, space, useTheme } from '@/ui';

import { ExerciseView } from './exercises';
import { ExitDialog } from './components/ExitDialog';
import { FeedbackSheet } from './components/FeedbackSheet';
import { LessonHeader } from './components/LessonHeader';
import { GlossProvider, WordGlossHint } from './components/WordGloss';
import { almostHaptic, correctHaptic, lightHaptic, wrongHaptic } from './haptics';
import { useLastResult } from './result';

/** Kinds whose own UI completes the answer: no "בדיקה" button, feedback appears as soon as an answer exists. */
const AUTO_SUBMIT = new Set(['match_pairs', 'speak', 'speak_respond', 'dialogue']);
/** Kinds that offer "לא יודע" (docs/screens/lesson-player.md §3 E / E2). */
const DONT_KNOW = new Set(['type_translit', 'type_ar', 'listen_type']);

interface Props {
  lesson: Lesson;
  stepIndex: number;
  /**
   * Called with the summary when the session ends (reviews). When omitted the player records the lesson result
   * on the path and opens the lesson-complete screen, as before.
   */
  onFinish?: (summary: SessionSummary) => Promise<void> | void;
}

/**
 * Thin shell over the core engine: createSession -> current -> submit -> advance -> finishSession.
 * All grading happens in `submit`; this file only wires UI state, feedback and navigation.
 */
export function LessonPlayer({ lesson, stepIndex, onFinish }: Props) {
  const { theme } = useTheme();
  const prefs = useAppStore((s) => s.prefs);
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  // A review has no unit of its own: use the unit of the learner's current path step.
  const pathStep = steps[Math.min(nextIndex, steps.length - 1)];
  const unitId =
    unitIdOfLessonId(lesson.id) ??
    (isReviewLessonId(lesson.id) && pathStep
      ? pathStep.kind === 'lesson'
        ? unitIdOfLessonId(pathStep.lessonId)
        : pathStep.unitId
      : undefined);
  const unitSection = getUnit(unitId ?? '')?.section ?? 1;
  // Global transliteration switch; null = the section default (on in sections 0-2, docs/03 §10.1).
  const showTranslit = prefs.translit ?? unitSection <= 2;
  const gender = prefs.addressGender;

  const [session, setSession] = useState<SessionState>(() =>
    createSession(lesson, { skipSpeaking: !prefs.micOn, skipListening: !prefs.audioOn }),
  );
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [answer, setAnswer] = useState<Answer | undefined>();
  const answerRef = useRef<Answer | undefined>(undefined);
  /** Session-level "I can't speak now": speak exercises are answered `self ok` automatically for the rest of the lesson. */
  const [skipSpeaking, setSkipSpeaking] = useState(false);
  const [exitOpen, setExitOpen] = useState(false);
  const [intra, setIntra] = useState(0);
  const [intraCursor, setIntraCursor] = useState(session.cursor);
  if (intraCursor !== session.cursor) {
    setIntraCursor(session.cursor);
    setIntra(0);
  }
  const finishing = useRef(false);
  const scroll = useRef<ScrollView>(null);

  // Arabic shared by several lexicon items is graded as the one this lesson has already introduced (BUG-06).
  const ctx = useMemo(
    () => ({ addressGender: gender, lexicon, introducedBefore: introducedByLesson(lexicon, lessonOrder(course), lesson.id) }),
    [gender, lesson.id],
  );
  const cur = current(session);
  const feedback = session.phase === 'feedback' ? session.lastResult : undefined;
  const exerciseIndex = cur?.authoredIndex ?? -1;

  const introducedIds = useMemo(
    () =>
      introducedIdsAt({
        lexicon,
        lessonOrder: lessonOrder(course),
        lessonId: lesson.id,
        exercises: lesson.exercises,
        exerciseIndex,
      }),
    [lesson, exerciseIndex],
  );
  const conceal = useMemo(
    () => (cur ? glossConcealFor(cur.exercise, gender) : { meanings: [], translits: [] }),
    [cur, gender],
  );
  const lookupGloss = useCallback(
    (token: string) =>
      lookupWordGloss({ token, lexicon, introducedIds, gender, conceal }) ??
      lookupHebrewGloss({ token, lexicon, introducedIds, gender, conceal }) ??
      choiceAnswerGloss({ exercise: cur?.exercise, token, lexicon, gender }),
    [introducedIds, gender, conceal, cur],
  );
  const [hint, setHint] = useState<{ token: string; gloss: WordGloss } | null>(null);
  const hintRef = useRef(hint);
  hintRef.current = hint;
  const toggleGloss = useCallback(
    (token: string) => {
      const g = lookupGloss(token);
      if (!g) {
        setHint(null);
        return;
      }
      if (hintRef.current?.token === token) {
        setHint(null);
        return;
      }
      setHint({ token, gloss: g });
      lightHaptic();
    },
    [lookupGloss],
  );
  const dismissGloss = useCallback(() => setHint(null), []);
  useEffect(() => {
    setHint(null);
  }, [session.cursor, session.phase]);
  const glossApi = useMemo(
    () => ({ lookup: lookupGloss, activeToken: hint?.token ?? null, toggle: toggleGloss }),
    [lookupGloss, hint, toggleGloss],
  );

  // ---- engine wiring -------------------------------------------------------------------------------
  const doSubmit = useCallback(
    (a: Answer | undefined): CheckResult | undefined => {
      const s = sessionRef.current;
      if (!a || s.phase !== 'answering' || !current(s)) return undefined;
      const { state, result } = submit(s, a, ctx);
      sessionRef.current = state;
      setSession(state);
      (result.verdict === 'correct' ? correctHaptic : result.verdict === 'almost' ? almostHaptic : wrongHaptic)();
      return result;
    },
    [ctx],
  );

  const handleAnswerChange = useCallback(
    (a: Answer | undefined) => {
      answerRef.current = a;
      setAnswer(a);
      const kind = current(sessionRef.current)?.exercise.kind;
      if (a && kind && AUTO_SUBMIT.has(kind)) doSubmit(a);
    },
    [doSubmit],
  );

  const handleCheck = useCallback(() => doSubmit(answerRef.current), [doSubmit]);
  const handleDontKnow = useCallback(() => doSubmit({ kind: 'dont_know' }), [doSubmit]);

  const goNext = useCallback(() => {
    const next = advance(sessionRef.current);
    sessionRef.current = next;
    answerRef.current = undefined;
    setAnswer(undefined);
    setSession(next);
  }, []);

  const handleCantSpeak = useCallback(() => {
    setSkipSpeaking(true);
    // Remaining speak exercises leave the queue (they don't count toward accuracy); dialogues skip their own speak lines.
    const next = skipSpeakingFromHere(sessionRef.current);
    sessionRef.current = next;
    answerRef.current = undefined;
    setAnswer(undefined);
    setSession(next);
  }, []);

  const handleCantListen = useCallback(() => {
    const next = skipListeningFromHere(sessionRef.current);
    sessionRef.current = next;
    answerRef.current = undefined;
    setAnswer(undefined);
    setSession(next);
  }, []);

  // ---- finish ---------------------------------------------------------------------------------------
  useEffect(() => {
    if (!isFinished(session) || finishing.current) return;
    finishing.current = true;
    const summary = finishSession(session, lesson);
    void (async () => {
      if (onFinish) {
        try {
          await onFinish(summary);
        } catch (e) {
          console.warn('[lesson] onFinish failed', e);
        }
        return;
      }
      try {
        await useAppStore.getState().recordLessonResult({ lessonId: lesson.id, stepIndex, result: summary, now: new Date() });
      } catch (e) {
        console.warn('[lesson] could not persist the result', e);
      }
      useLastResult.getState().set({ lessonId: lesson.id, summary, stepIndex });
      router.replace('/lesson-complete');
    })();
  }, [session, lesson, stepIndex, onFinish]);

  // ---- exit -----------------------------------------------------------------------------------------
  useEffect(() => {
    if (Platform.OS === 'web') return; // BackHandler is Android-only
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setExitOpen(true);
      return true;
    });
    return () => sub.remove();
  }, []);

  const leave = () => {
    setExitOpen(false);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };

  // ---- render ---------------------------------------------------------------------------------------
  const kind = cur?.exercise.kind;
  const graded = kind !== undefined && kind !== 'intro_card' && kind !== 'grammar_tip' && kind !== 'tip_card';
  const auto = kind !== undefined && AUTO_SUBMIT.has(kind);
  const requeued = !!feedback && feedback.verdict === 'wrong' && kind !== 'match_pairs';

  return (
    <GlossProvider api={glossApi}>
    <Screen gutter={false}>
      <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <LessonHeader
          ratio={progress(session, session.phase === 'answering' ? intra : 0)}
          onClose={() => setExitOpen(true)}
        />
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => kind === 'dialogue' && scroll.current?.scrollToEnd({ animated: true })}
        >
          {cur ? (
            <ExerciseView
              key={`${session.cursor}`}
              exercise={cur.exercise}
              gender={gender}
              showTranslit={showTranslit}
              onAnswerChange={handleAnswerChange}
              disabled={session.phase === 'feedback'}
              result={feedback}
              onSubmit={handleCheck}
              lessonId={lesson.id}
              skipSpeaking={skipSpeaking}
              onCantSpeak={handleCantSpeak}
              onCantListen={handleCantListen}
              onIntraProgress={setIntra}
            />
          ) : (
            <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
              שומרים…
            </AppText>
          )}
        </ScrollView>

        {session.phase === 'answering' && hint ? (
          <View style={styles.hint}>
            <WordGlossHint gloss={hint.gloss} onDismiss={dismissGloss} />
          </View>
        ) : null}

        {cur && feedback ? (
          <FeedbackSheet
            exercise={cur.exercise}
            result={feedback}
            answer={answer}
            gender={gender}
            showTranslit={showTranslit}
            attempts={session.attempts}
            requeued={requeued}
            onContinue={goNext}
          />
        ) : cur && !graded ? (
          <View style={styles.bar}>
            <Button title="המשך" fullWidth testID="continue" onPress={goNext} />
          </View>
        ) : cur && !auto ? (
          <View style={[styles.bar, { backgroundColor: theme.colors.bg }]}>
            {kind && DONT_KNOW.has(kind) && (
              <Button title={heG('לא {יודע|יודעת}', gender)} variant="ghost" size="sm" fullWidth testID="dont-know" onPress={handleDontKnow} />
            )}
            <Button title="בדיקה" fullWidth disabled={!answer} testID="check" onPress={handleCheck} />
          </View>
        ) : null}
      </KeyboardAvoidingView>
      <ExitDialog visible={exitOpen} hasProgress={session.completedGraded > 0} onStay={() => setExitOpen(false)} onLeave={leave} />
    </Screen>
    </GlossProvider>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  body: { flexGrow: 1, paddingHorizontal: space.gutter, paddingTop: space.s5, paddingBottom: space.s7 },
  bar: { paddingHorizontal: space.gutter, paddingTop: space.s3, paddingBottom: space.s5, gap: space.s2 },
  hint: { paddingHorizontal: space.gutter, paddingBottom: space.s2 },
});
