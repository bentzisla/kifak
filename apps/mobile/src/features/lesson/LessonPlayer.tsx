import type { Exercise, Lesson } from '@app/content-schema';
import { extraLessonOrder, lessonOrder } from '@app/content-schema';
import {
  advance,
  exerciseGlosses,
  glossTap,
  hintSubmitOptions,
  inGlossSpan,
  isRevealedAt,
  kindTraits,
  revealedHint,
  withRevealed,
  heG,
  introducedByLesson,
  introducedIdsAt,
  activeSecondsOf,
  skipListeningFromHere,
  skipSpeakingFromHere,
  skippedKinds,
  startActiveClock,
  tickActiveClock,
  createSession,
  current,
  finishSession,
  isCorrectRunMilestone,
  isFinished,
  isReviewLessonId,
  lessonFingerprint,
  opensNoFeedbackSheet,
  progress,
  snapshotOf,
  submit,
  unitIdOfLessonId,
  voiceCaptureOf,
  type Answer,
  type CheckResult,
  type InputMode,
  type GlossHint,
  type GlossPlace,
  type RevealedHint,
  type SessionSnapshot,
  type SessionState,
  type SessionSummary,
  type WordGloss,
} from '@app/core';
import { router, useNavigation } from 'expo-router';
import { usePreventRemove, type NavigationAction } from 'expo-router/react-navigation';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { characterVoicesOf, clearLessonSnapshot, course, getUnit, knownWords, lexicon, saveLessonSnapshot, useAppStore } from '@/data';
import { CharacterVoicesContext } from '@/features/audio';
import { exerciseFacts } from '@/features/reports/facts';
import { registerLessonContext } from '@/features/reports/registry';
import { routeTracker } from '@/features/reports/routes';
import { openExerciseReport } from '@/features/reports/store';
import { useReportsAvailable } from '@/features/reports/useReportsAvailable';
import { AccentProvider, AppText, accentForUnit, Button, PillButton, Screen, Tag, dismissKeyboard, space, useKeyboardHeight, useReduceMotion, useTheme } from '@/ui';

import { cardRefOf, explainRefOf } from './cardRef';
import { ExerciseView } from './exercises';
import { retryDraft } from './retryDraft';
import type { ExerciseFooter } from './types';
import { BarHost, BarLink, BarProvider, TopHost, TopProvider, createBarStore } from './components/BottomBar';
import { ExerciseEnter } from './components/ExerciseEnter';
import { ExitDialog } from './components/ExitDialog';
import { FeedbackSheet } from './components/FeedbackSheet';
import { ExplanationSheet } from './components/ExplanationSheet';
import { LessonHeader } from './components/LessonHeader';
import { alignStart } from './components/layout';
import { GlossProvider, WordGlossHint, type GlossWhere } from './components/WordGloss';
import { promptAids } from './readingDrill';
import { TranslitSectionContext } from './components/useTranslitFade';
import { isNewWord, newWordKeys } from './newWords';
import { e2ePlain } from './e2e';
import { backChipLabel, explanationToRemember, showBackChip, type LastExplanation } from './explanation';
import { followUntil, isNearEnd, shouldFollow } from './autoScroll';
import { almostHaptic, correctHaptic, lightHaptic, streakHaptic, wrongHaptic } from './haptics';
import { lessonKeyboardPadding } from './keyboardPadding';
import { recordAndHandOff } from './result';

interface Props {
  lesson: Lesson;
  stepIndex: number;
  /**
   * Called with the summary when the session ends (reviews). When omitted the player records the lesson result
   * on the path and opens the lesson-complete screen, as before.
   */
  onFinish?: (summary: SessionSummary, state: SessionState) => Promise<void> | void;
  /** A deep-lesson chapter (ADR 0026): its own header and teaching beats around the ordinary exercises. */
  deep?: DeepPlayerParts;
  /** A lesson the app lost midway, picked up where it stopped (I36): its session instead of a new one. */
  resume?: SessionSnapshot;
}

/** What a deep-lesson chapter adds to the player (`app/deep.tsx`). */
export interface DeepPlayerParts {
  /** The path lesson the chapter covers: its unit, its introduced words and its glosses are the chapter's. */
  contextLessonId: string;
  /** The header (chapter name, time left, one tick per step), given the slot on screen. */
  header: (p: { authoredIndex: number; onClose: () => void }) => ReactNode;
  /** The beat to draw instead of the `tip_card` at this index, with its button; undefined = an ordinary exercise. */
  beat: (authoredIndex: number) => { body: ReactNode; button: { label: string; disabled?: boolean; onPress?: () => boolean } } | undefined;
}

/**
 * Thin shell over the core engine: createSession -> current -> submit -> advance -> finishSession.
 * All grading happens in `submit`; this file only wires UI state, feedback and navigation.
 */
/** The lesson player in its unit's colour (one accent per unit, docs/plans/2026-11-redesign.md §2). */
export function LessonPlayer(props: Props) {
  return (
    <AccentProvider accent={accentForUnit(props.deep?.contextLessonId ?? props.lesson.id)}>
      <LessonPlayerInner {...props} />
    </AccentProvider>
  );
}

function LessonPlayerInner({ lesson, stepIndex, onFinish, deep, resume }: Props) {
  // The lesson whose unit and words the screen uses: a deep chapter's covered lesson (ADR 0026), else the lesson itself.
  const contextId = deep?.contextLessonId ?? lesson.id;
  const { theme } = useTheme();
  // Keeps the bottom bar and the feedback sheet above the on-screen keyboard (typing exercises), like the report sheet:
  // iOS lets KeyboardAvoidingView pad; elsewhere the player pads by what the window did not already give back.
  const keyboardHeight = useKeyboardHeight();
  const bottomInset = useSafeAreaInsets().bottom;
  const [bodyHeights, setBodyHeights] = useState({ base: 0, now: 0 });
  const onBodyLayout = useCallback((e: LayoutChangeEvent) => {
    const h = e.nativeEvent.layout.height;
    setBodyHeights((prev) => (prev.now === h && prev.base >= h ? prev : { base: Math.max(prev.base, h), now: h }));
  }, []);
  const prefs = useAppStore((s) => s.prefs);
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  // A review has no unit of its own: use the unit of the learner's current path step.
  const pathStep = steps[Math.min(nextIndex, steps.length - 1)];
  const unitId =
    unitIdOfLessonId(contextId) ??
    (isReviewLessonId(lesson.id) && pathStep
      ? pathStep.kind === 'lesson'
        ? unitIdOfLessonId(pathStep.lessonId)
        : pathStep.unitId
      : undefined);
  const unitSection = getUnit(unitId ?? '')?.section ?? 1;
  // Global transliteration switch; null = "auto": shown, and faded per text by `useTranslitFade` (single items once
  // known, in every section; sentences from section 3; docs/03 §10.1, audit PED-03).
  const showTranslit = prefs.translit ?? true;
  const gender = prefs.addressGender;

  // The challenge engine's inputs (ADR 0008 §3-§5): challenge levels, the warm-up of due reviews, the learner's median
  // answer times. The e2e harness plays the authored list, so it asks for none of them and keeps the authored order (see ./e2e).
  // QA-01: a fresh seed per lesson run shows choice options in a new order (core reads no clock); the e2e list keeps them as authored.
  const [session, setSession] = useState<SessionState>(() =>
    resume?.state ??
    createSession(
      lesson,
      { skipSpeaking: !prefs.micOn, skipListening: !prefs.audioOn },
      // A deep chapter is played as the tutor wrote it: no warm-up, remedy or transform (ADR 0026 §7).
      e2ePlain ? { authoredOrder: true } : deep ? { authoredOrder: true, seed: Date.now() } : { ...useAppStore.getState().sessionOptionsFor(lesson), seed: Date.now() },
    ),
  );
  const keyboardPadding =
    Platform.OS === 'ios' || Platform.OS === 'web'
      ? 0
      : lessonKeyboardPadding({
          keyboardHeight,
          baseHeight: bodyHeights.base,
          height: bodyHeights.now,
          bottomInset,
          answering: session.phase === 'answering',
        });
  const sessionRef = useRef(session);
  sessionRef.current = session;
  const [answer, setAnswer] = useState<Answer | undefined>();
  const answerRef = useRef<Answer | undefined>(undefined);
  /** The answer that was graded (the draft above is cleared by "לא יודע" and by auto-submitting kinds); for a problem report. */
  const submittedRef = useRef<Answer | undefined>(undefined);
  const reportsOn = useReportsAvailable();
  /** Session-level "I can't speak now": speak exercises are answered `self ok` automatically for the rest of the lesson. */
  const [skipSpeaking, setSkipSpeaking] = useState(resume?.skipSpeaking ?? false);
  /** Sound is off for the session: the preference, or "I can't listen now" pressed in this lesson. */
  const [cantListen, setCantListen] = useState(resume?.cantListen ?? false);
  const skipListening = !prefs.audioOn || cantListen;
  const [exitOpen, setExitOpen] = useState(false);
  /** The last ungraded card the learner passed; reopened read-only in a sheet (engine state is untouched). */
  const [lastExplanation, setLastExplanation] = useState<LastExplanation | null>(null);
  const [explanationOpen, setExplanationOpen] = useState(false);
  const closeExplanation = useCallback(() => setExplanationOpen(false), []);
  const [intra, setIntra] = useState(0);
  const [intraCursor, setIntraCursor] = useState(session.cursor);
  if (intraCursor !== session.cursor) {
    setIntraCursor(session.cursor);
    setIntra(0);
  }
  const finishing = useRef(false);
  const scroll = useRef<ScrollView>(null);
  // A request to scroll to the end also follows the growth of the content for a moment (see ./autoScroll).
  const followTo = useRef(0);
  const scrollToEnd = useCallback(() => {
    followTo.current = followUntil(Date.now());
    scroll.current?.scrollToEnd({ animated: true });
  }, []);
  // The bottom bar of a paced exercise appears, disappears and changes (dialogue "הבא", story "המשך"): the scroll view then
  // becomes shorter or taller with no scroll event, so a view that was at the end is put back at the end.
  const pacedRef = useRef(false);
  const nearEnd = useRef(true);
  const onScroll = useCallback((e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = e.nativeEvent;
    nearEnd.current = isNearEnd(contentSize.height, contentOffset.y, layoutMeasurement.height);
  }, []);
  const onScrollLayout = useCallback(() => {
    if (pacedRef.current && nearEnd.current) scroll.current?.scrollToEnd({ animated: false });
  }, []);
  const onContentSizeChange = useCallback(() => {
    if (shouldFollow(Date.now(), followTo.current)) scroll.current?.scrollToEnd({ animated: false });
  }, []);
  // The keyboard just took the lower part of the screen: keep the answer field (the end of the exercise) in view.
  useEffect(() => {
    if (keyboardPadding <= 0) return;
    const t = setTimeout(scrollToEnd, 80);
    return () => clearTimeout(t);
  }, [keyboardPadding, scrollToEnd]);

  // A reading drill (ADR 0025 §6) hides the prompt's aids until answered and grades a one-letter slip wrong.
  const readingDrill = !!getUnit(unitId ?? '')?.readingDrill;
  // An extension word (ADR 0035 §3) counts outside the extension lessons of its own unit only once the learner has learned
  // it, which is when it has a card: a warm-up reviews it inside a later lesson, and a tap shows its meaning there.
  const cardStability = useAppStore((s) => s.cardStability);
  const learned = useCallback((itemId: string) => cardStability[itemId] !== undefined, [cardStability]);
  // Arabic shared by several lexicon items is graded as the one this lesson has already introduced (BUG-06).
  const ctx = useMemo(
    () => ({
      addressGender: gender,
      lexicon,
      knownWords: knownWords(),
      introducedBefore: introducedByLesson(lexicon, lessonOrder(course), contextId, { extraLessons: extraLessonOrder(course), learned }),
      strictLetters: readingDrill,
    }),
    [gender, contextId, readingDrill, learned],
  );
  const cur = current(session);
  const feedback = session.phase === 'feedback' ? session.lastResult : undefined;
  // The feedback sheet takes the bottom of the screen: bring the end of the exercise (its options, the answer line) above it,
  // or on a short phone the picked option and the right one were hidden under the sheet (UX audit 2026-11-21, 360×640).
  const sheetUp = !!feedback;
  useEffect(() => {
    if (!sheetUp) return;
    const t = setTimeout(scrollToEnd, 60);
    return () => clearTimeout(t);
  }, [sheetUp, scrollToEnd]);

  const exerciseIndex = cur?.authoredIndex ?? -1;

  // When the current slot was put on screen: the latency of an answer is `answeredAt - shownAt` (ADR 0008 §5). A new
  // cursor is a new showing (a re-queued exercise comes back at a later cursor); `skipSpeakingFromHere` can also swap
  // the slot under the same cursor.
  const shownAt = useRef(Date.now());
  const showing = `${session.cursor}:${cur?.slot ?? -1}`;
  useEffect(() => {
    shownAt.current = Date.now();
  }, [showing]);

  // ADR 0029 §1: the lesson's active time. Ticked on every step the learner takes (a new slot, a step inside an
  // exercise, a draft answer, the feedback sheet); a gap over a minute counts as a minute. A lesson resumed from a
  // snapshot was not timed from its start, so it is not measured at all.
  const activeClock = useRef(resume ? undefined : startActiveClock(Date.now()));
  useEffect(() => {
    if (activeClock.current) activeClock.current = tickActiveClock(activeClock.current, Date.now());
  }, [showing, intra, answer, session.phase]);

  const introducedIds = useMemo(
    () =>
      introducedIdsAt({
        lexicon,
        lessonOrder: lessonOrder(course),
        extraLessons: extraLessonOrder(course),
        lessonId: contextId,
        exercises: lesson.exercises,
        exerciseIndex,
        learned,
      }),
    [lesson, exerciseIndex, contextId, learned],
  );
  const order = useMemo(() => lessonOrder(course), []);
  // The unit's final speak_respond keeps the learner's recording on the device (ADR 0016 §4); a review or a checkpoint has none.
  const capture = useMemo(() => {
    const unit = getUnit(unitIdOfLessonId(lesson.id) ?? '');
    const c = unit ? voiceCaptureOf(unit) : undefined;
    return c?.lessonId === lesson.id ? c : undefined;
  }, [lesson.id]);
  // What a tapped word shows and which gloss is a hint (ADR 0020): core's `exerciseGlosses`. Once the answer is checked,
  // nothing is left to give away, so the revealed Arabic and the options gloss freely.
  const glosses = useMemo(
    () => exerciseGlosses({ exercise: cur?.exercise, answered: !!feedback, gender, lexicon, introducedIds, lessonOrder: order }),
    [cur, feedback, gender, introducedIds, order],
  );
  const hintMode = glosses.hintMode;
  const hintable = hintMode !== 'none';
  const lookupGloss = glosses.lookup;
  const tapGloss = useCallback((_token: string, where: GlossWhere) => glosses.tap(where), [glosses]);
  // A hint taken in this showing (ADR 0020 §2): the answer grades `hard`. Keyed by the showing, so it never carries over.
  const [hintedAt, setHintedAt] = useState<string | null>(null);
  const hinted = hintedAt === showing;
  const hintedRef = useRef(hinted);
  hintedRef.current = hinted;
  // The production hints shown in this showing (ADR 0020 §5): their words keep a mark, the feedback lists them, and the
  // items they showed grade `hard`.
  const [revealedState, setRevealedState] = useState<{ showing: string; list: RevealedHint[] }>({ showing: '', list: [] });
  const revealed = useMemo(() => (revealedState.showing === showing ? revealedState.list : []), [revealedState, showing]);
  const revealedRef = useRef(revealed);
  revealedRef.current = revealed;
  const hintModeRef = useRef(hintMode);
  hintModeRef.current = hintMode;
  const recordReveal = useCallback(
    (r: RevealedHint | undefined) => {
      if (r) setRevealedState({ showing, list: withRevealed(revealedRef.current, r) });
    },
    [showing],
  );
  // The bottom-bar button of a paced exercise (dialogue, story). Keyed by the showing, so a button left over from the
  // previous exercise is never shown for the next one.
  // The exercise's own actions in the bottom bar (`BarSlot`), so they never float mid-screen (R7).
  const barStore = useMemo(() => createBarStore(), []);
  // What an exercise pins above its scrolling body (TopSlot: the dialogue's chat header and line count).
  const topStore = useMemo(() => createBarStore(), []);
  // Known after the first moment: until then the first exercise just appears (motion never starts and then stops).
  const reduceMotion = useReduceMotion();
  const [footerState, setFooterState] = useState<{ showing: string; footer: ExerciseFooter | null }>({ showing: '', footer: null });
  const setFooter = useCallback((footer: ExerciseFooter | null) => setFooterState({ showing, footer }), [showing]);
  const footer = footerState.showing === showing ? footerState.footer : null;
  const [hint, setHint] = useState<GlossHint | null>(null);
  const hintRef = useRef(hint);
  hintRef.current = hint;
  const toggleGloss = useCallback(
    (id: string, token: string, fixed?: WordGloss, where?: GlossWhere) => {
      const shown = glosses.glossesOf(token, fixed, where);
      const tap = glossTap({
        open: hintRef.current,
        id,
        ...shown,
        where,
        hintMode: hintModeRef.current,
        hinted: hintedRef.current,
        hintCostSeen: useAppStore.getState().hintCostSeen,
      });
      setHint(tap.open);
      if (tap.open) lightHaptic();
      if (tap.takesHint) setHintedAt(showing);
      recordReveal(tap.revealed);
    },
    [glosses, recordReveal, showing],
  );
  const takeHint = useCallback(() => {
    setHintedAt(showing);
    recordReveal(revealedHint(hintRef.current, hintModeRef.current));
    void useAppStore.getState().markHintCostSeen();
  }, [showing, recordReveal]);
  const isRevealed = useCallback((place: GlossPlace) => isRevealedAt(revealed, place), [revealed]);
  const dismissGloss = useCallback(() => setHint(null), []);
  useEffect(() => {
    setHint(null);
  }, [session.cursor, session.phase]);
  const inSpan = useCallback((place: GlossPlace) => inGlossSpan(hint, hinted, place), [hint, hinted]);
  // The words this lesson teaches keep the "new word" colour in the lesson (not in reviews or a warm-up from earlier lessons).
  const newKeys = useMemo(
    () => (isReviewLessonId(lesson.id) ? new Set<string>() : newWordKeys(lesson.newItems.flatMap((id) => (lexicon[id] ? [lexicon[id]!] : [])))),
    [lesson],
  );
  const warmupNow = !!cur?.warmup;
  const isNew = useCallback((token: string) => !warmupNow && isNewWord(newKeys, token), [warmupNow, newKeys]);
  const aids = promptAids(readingDrill, session.phase, showTranslit);
  const glossOff = aids.glossOff;
  const glossApi = useMemo(
    () => ({ lookup: lookupGloss, tapGloss, activeId: hint?.id ?? null, inSpan, isRevealed, toggle: toggleGloss, dismiss: dismissGloss, hinted, takeHint, isNew, readOnly: glossOff }),
    [lookupGloss, tapGloss, hint, inSpan, isRevealed, toggleGloss, dismissGloss, hinted, takeHint, isNew, glossOff],
  );

  // ---- engine wiring -------------------------------------------------------------------------------
  // What the hints of this showing cost (ADR 0020 §3, §5): core's `hintSubmitOptions`.
  const hintOptions = useCallback(
    (exercise: Exercise) => hintSubmitOptions({ exercise, hinted: hintedRef.current, revealed: revealedRef.current, ctx }),
    [ctx],
  );
  // A typing exercise's wrong answer without its marked words (`retryDraft`), by slot: the field starts with it when the
  // exercise comes back (re-queued).
  const wrongTyped = useRef(new Map<number, { text: string; mode: InputMode }>());
  const doSubmit = useCallback(
    (a: Answer | undefined): CheckResult | undefined => {
      const s = sessionRef.current;
      if (!a || s.phase !== 'answering' || !current(s)) return undefined;
      // The keyboard closes with the check (the "Done" key, "בדיקה", "לא יודע"): the feedback sheet sits at the bottom.
      dismissKeyboard();
      const { state, result } = submit(s, a, ctx, { shownAt: shownAt.current, answeredAt: Date.now() }, hintOptions(current(s)!.exercise));
      const slot = current(s)!.slot;
      const draft = a.kind === 'typed' && result.verdict === 'wrong' ? retryDraft(result.words) : '';
      if (a.kind === 'typed' && draft !== '') wrongTyped.current.set(slot, { text: draft, mode: a.mode });
      else wrongTyped.current.delete(slot);
      sessionRef.current = state;
      submittedRef.current = a;
      setSession(state);
      // A run milestone (same condition as the feedback sheet's celebration) fires its own pattern instead of the plain one.
      const exercise = current(s)!.exercise;
      const kind = exercise.kind;
      // A story and a dialogue with no learner line have no verdict to buzz about (a story buzzes per check, inside itself).
      if (!opensNoFeedbackSheet(exercise)) {
        const milestone =
          result.verdict === 'correct' && !result.skipped && kind !== 'match_pairs' && kind !== 'dialogue' && isCorrectRunMilestone(state.correctRun);
        (milestone ? streakHaptic : result.verdict === 'correct' ? correctHaptic : result.verdict === 'almost' ? almostHaptic : wrongHaptic)();
      }
      return result;
    },
    [ctx, hintOptions],
  );

  /** `goNext`, for the answers that open no feedback sheet and go straight on (declared before the handler that uses it). */
  const goNextRef = useRef<() => void>(() => undefined);
  const handleAnswerChange = useCallback(
    (a: Answer | undefined) => {
      answerRef.current = a;
      setAnswer(a);
      const exercise = current(sessionRef.current)?.exercise;
      if (a && exercise && kindTraits(exercise.kind).autoSubmit && doSubmit(a) && opensNoFeedbackSheet(exercise)) goNextRef.current();
    },
    [doSubmit],
  );

  const handleCheck = useCallback(() => doSubmit(answerRef.current), [doSubmit]);
  const handleDontKnow = useCallback(() => doSubmit({ kind: 'dont_know' }), [doSubmit]);

  const deepRef = useRef(deep);
  deepRef.current = deep;
  const goNext = useCallback(() => {
    const leaving = current(sessionRef.current);
    // The learner passed the remedy card (ADR 0018 §4): it counts as shown, and a "לא הבנתי" request it answers is done.
    if (leaving?.remedy) void useAppStore.getState().markRemedyShown(leaving.remedy.key);
    if (leaving && explanationToRemember(leaving.exercise.kind) && !deepRef.current?.beat(leaving.authoredIndex)) {
      setLastExplanation({
        exercise: leaving.exercise,
        cursor: sessionRef.current.cursor,
        ...(leaving.remedy ? { lessonId: leaving.remedy.lessonId } : {}),
      });
    }
    const next = advance(sessionRef.current);
    sessionRef.current = next;
    answerRef.current = undefined;
    setAnswer(undefined);
    setSession(next);
  }, []);
  goNextRef.current = goNext;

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
    setCantListen(true);
    const next = skipListeningFromHere(sessionRef.current);
    sessionRef.current = next;
    answerRef.current = undefined;
    setAnswer(undefined);
    setSession(next);
  }, []);

  // ---- problem reports (ADR 0011) ---------------------------------------------------------------------
  // What is on screen as a report would carry it. Read from refs, so the registered function always sees the latest state.
  const lessonIdRef = useRef(lesson.id);
  lessonIdRef.current = lesson.id;
  // A remedy grammar_tip belongs to another lesson's unit: that lesson's id is the one its tip is read from.
  const tipLessonIdRef = useRef(lesson.id);
  tipLessonIdRef.current = cur?.remedy?.lessonId ?? lesson.id;
  const genderRef = useRef(gender);
  genderRef.current = gender;
  const reportFacts = useCallback(() => {
    const s = sessionRef.current;
    const c = current(s);
    if (!c) return null;
    const result = s.phase === 'feedback' ? s.lastResult : undefined;
    return exerciseFacts({
      lessonId: lessonIdRef.current,
      authoredIndex: c.authoredIndex,
      exercise: c.exercise,
      gender: genderRef.current,
      lexicon,
      grammarTip: c.exercise.kind === 'grammar_tip' ? getUnit(unitIdOfLessonId(tipLessonIdRef.current) ?? '')?.grammarTip : undefined,
      answer: result ? submittedRef.current : undefined,
      result,
    });
  }, []);
  // A screen report made inside the lesson (four-finger pinch, Alt+Shift+B) asks the player what exercise is on screen.
  useEffect(() => registerLessonContext(reportFacts), [reportFacts]);
  const openReport = useCallback(() => {
    const facts = reportFacts();
    if (facts) openExerciseReport({ source: 'exercise', facts, route: routeTracker.current() });
  }, [reportFacts]);

  // ---- resume (I36) ---------------------------------------------------------------------------------
  // A lesson of the path (not a review, a checkpoint or a deep chapter, which hand their result to `onFinish`) is kept on
  // the device after every answer and every step, so a lesson the app loses (killed, a crash, a closed tab) can be
  // picked up from Today within a day. Finishing it or leaving it through the exit dialog drops it.
  const keepsSnapshot = !onFinish && !deep;
  const fingerprint = useMemo(() => (keepsSnapshot ? lessonFingerprint(lesson) : ''), [keepsSnapshot, lesson]);
  useEffect(() => {
    if (!keepsSnapshot || finishing.current || isFinished(session)) return;
    const snap = snapshotOf(session, { stepIndex, fingerprint, savedAt: new Date(), skipSpeaking, cantListen });
    if (snap) void saveLessonSnapshot(snap);
  }, [keepsSnapshot, session, stepIndex, fingerprint, skipSpeaking, cantListen]);

  // ---- finish ---------------------------------------------------------------------------------------
  useEffect(() => {
    if (!isFinished(session) || finishing.current) return;
    finishing.current = true;
    const summary = finishSession(session, lesson);
    if (!onFinish && !deep) void clearLessonSnapshot(lesson.id);
    void (async () => {
      if (onFinish) {
        try {
          await onFinish(summary, session);
        } catch (e) {
          console.warn('[lesson] onFinish failed', e);
        }
        return;
      }
      // A failed save is said on Lesson Complete, with a retry (PLY-10).
      const now = new Date();
      // The e2e harness answers in milliseconds: its times would only pollute the stored average.
      const clock = activeClock.current && !e2ePlain ? tickActiveClock(activeClock.current, now.getTime()) : undefined;
      const activeSeconds = clock ? activeSecondsOf(clock) : undefined;
      await recordAndHandOff(
        () =>
          useAppStore
            .getState()
            .recordLessonResult({
              lessonId: lesson.id,
              stepIndex,
              result: summary,
              now,
              ...(activeSeconds !== undefined ? { activeSeconds } : {}),
              // ADR 0029 §2: a path lesson is noted in the anonymous usage log (the store checks the switch); a deep chapter and the e2e harness are not.
              ...(!deep && !e2ePlain ? { usage: { skipped: skippedKinds(lesson, session) } } : {}),
            }),
        (outcome) => ({ lessonId: lesson.id, summary, stepIndex, outcome }),
        'lesson',
      );
      router.replace('/lesson-complete');
    })();
  }, [session, lesson, stepIndex, onFinish, deep]);

  // ---- exit -----------------------------------------------------------------------------------------
  const navigation = useNavigation();
  useEffect(() => {
    if (Platform.OS === 'web') return; // BackHandler is Android-only
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      // A lesson left mounted under another screen (Profile opened over it) must not catch that screen's back: the
      // dialog asked "leave the lesson?" on Profile (Ben's report, 2026-11-14).
      if (!navigation.isFocused()) return false;
      setExitOpen(true);
      return true;
    });
    return () => sub.remove();
  }, [navigation]);

  // Any other way out while answers would be lost (audit PLY-09) asks first, with the same dialog: the browser's back
  // button and the iOS edge swipe (both remove this screen through the navigator), and a reload or a closed tab on web.
  // Finishing (its `replace` to Lesson Complete) and "leave" in the dialog are not stopped.
  const [leaving, setLeaving] = useState(false);
  const pendingExit = useRef<NavigationAction | null>(null);
  const guardExit = session.completedGraded > 0 && !isFinished(session) && !leaving;
  usePreventRemove(guardExit, ({ data }) => {
    pendingExit.current = data.action;
    setExitOpen(true);
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || !guardExit) return;
    const w = globalThis as unknown as { addEventListener?: Window['addEventListener']; removeEventListener?: Window['removeEventListener'] };
    if (!w.addEventListener || !w.removeEventListener) return;
    const ask = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = ''; // older browsers show their own "leave site?" only with this set
    };
    w.addEventListener('beforeunload', ask);
    return () => w.removeEventListener?.('beforeunload', ask);
  }, [guardExit]);
  // "Leave" in the dialog: the guard is off from this render on, then the way out the learner took (or back) goes through.
  useEffect(() => {
    if (!leaving) return;
    const action = pendingExit.current;
    pendingExit.current = null;
    if (action) navigation.dispatch(action);
    else if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [leaving, navigation]);

  const leave = () => {
    setExitOpen(false);
    setLeaving(true);
    // The learner chose to leave (the dialog says the answers are lost): nothing to offer back on Today.
    if (keepsSnapshot) void clearLessonSnapshot(lesson.id);
    // ADR 0029 §2: where a path lesson was left, in the anonymous usage log (the store checks the switch). Nothing else is kept.
    if (keepsSnapshot && !e2ePlain && !isFinished(session)) {
      const now = Date.now();
      const clock = activeClock.current ? tickActiveClock(activeClock.current, now) : undefined;
      const onScreen = current(session)?.authoredIndex;
      void useAppStore.getState().recordLessonLeft({
        lessonId: lesson.id,
        now: new Date(now),
        ...(onScreen !== undefined && onScreen >= 0 ? { leftAt: onScreen } : {}),
        ...(clock ? { activeSeconds: activeSecondsOf(clock) } : {}),
      });
    }
  };
  const stay = () => {
    pendingExit.current = null;
    setExitOpen(false);
  };

  // An auto-submit exercise can resolve late: the sheet for the last explanation must not stay open past `answering`.
  useEffect(() => {
    if (session.phase !== 'answering') setExplanationOpen(false);
  }, [session.phase]);

  // ---- render ---------------------------------------------------------------------------------------
  // What the exercise's kind asks of the player (core `KIND_TRAITS`): a "בדיקה" button, its own bottom bar, "לא יודע".
  const kind = cur?.exercise.kind;
  const traits = kind !== undefined ? kindTraits(kind) : undefined;
  const graded = !!traits && !traits.card;
  const auto = !!traits?.autoSubmit;
  pacedRef.current = !!traits?.ownsFooter;
  const requeued = !!feedback && feedback.verdict === 'wrong' && !!traits?.requeues;
  // A deep chapter's teaching beat in place of its placeholder card (ADR 0026 §7).
  const beat = cur && traits?.card && !cur.warmup && !cur.remedy ? deep?.beat(cur.authoredIndex) : undefined;

  return (
    <GlossProvider api={glossApi}>
    <BarProvider store={barStore}>
    <TopProvider store={topStore}>
    {/* A text's speaker speaks in its own voice in a characterVoices unit (ADR 0015 §1b): the unit of the exercise on screen. */}
    <CharacterVoicesContext.Provider value={characterVoicesOf(cur?.remedy?.lessonId ?? contextId)}>
    <TranslitSectionContext.Provider value={unitSection}>
    <Screen gutter={false}>
      <KeyboardAvoidingView
        style={[styles.flex, keyboardPadding > 0 ? { paddingBottom: keyboardPadding } : null]}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        onLayout={onBodyLayout}
      >
        {deep ? (
          deep.header({ authoredIndex: exerciseIndex, onClose: () => setExitOpen(true) })
        ) : (
        <LessonHeader
          ratio={progress(session, session.phase === 'answering' ? intra : 0)}
          done={session.completedGraded}
          total={session.totalGraded}
          onClose={() => setExitOpen(true)}
          onExplanation={lastExplanation && session.phase === 'answering' ? () => setExplanationOpen(true) : undefined}
        />
        )}
        <TopHost wrap={(content) => <View style={[styles.top, { backgroundColor: theme.colors.bg }]}>{content}</View>} />
        <ScrollView
          ref={scroll}
          style={styles.flex}
          contentContainerStyle={styles.body}
          // No scroll bar beside the exercise (a learner report saw a grey bar at the screen's edge; the mockup has none).
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={onContentSizeChange}
          onScroll={onScroll}
          scrollEventThrottle={32}
          onLayout={onScrollLayout}
        >
          {cur?.warmup ? <WarmupChip /> : null}
          {cur?.remedy ? <RemedyChip /> : null}
          {lastExplanation && session.phase === 'answering' && showBackChip(session.cursor, lastExplanation.cursor) ? (
            <BackChip label={backChipLabel(lastExplanation.exercise.kind)} onPress={() => setExplanationOpen(true)} />
          ) : null}
          {cur && beat ? (
            <ExerciseEnter key={showing} animate={reduceMotion !== null} reduceMotion={reduceMotion === true}>
              {beat.body}
            </ExerciseEnter>
          ) : cur ? (
            <ExerciseEnter key={showing} animate={reduceMotion !== null} reduceMotion={reduceMotion === true}>
            <ExerciseView
              exercise={cur.exercise}
              gender={gender}
              showTranslit={aids.showTranslit}
              readingDrill={readingDrill}
              // Challenge level 3 hides the slow-audio button until the first wrong answer (the re-queued retry shows it).
              hideSlowAudio={!!cur.ui?.hideSlowAudio && !cur.isRetry}
              previousTyped={cur.isRetry ? wrongTyped.current.get(cur.slot) : undefined}
              onAnswerChange={handleAnswerChange}
              disabled={session.phase === 'feedback'}
              result={feedback}
              onSubmit={handleCheck}
              lessonId={cur.remedy?.lessonId ?? contextId}
              cardRef={cardRefOf(cur, lesson.id)}
              voiceUnitId={capture && !cur.warmup && cur.authoredIndex === capture.exerciseIndex ? capture.unitId : undefined}
              skipSpeaking={skipSpeaking}
              onCantSpeak={handleCantSpeak}
              onCantListen={handleCantListen}
              onIntraProgress={setIntra}
              setFooter={setFooter}
              scrollToEnd={scrollToEnd}
              skipListening={skipListening}
            />
            </ExerciseEnter>
          ) : (
            <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
              שומרים…
            </AppText>
          )}
        </ScrollView>

        {hint && !explanationOpen ? (
          <View style={styles.hint}>
            <WordGlossHint
              glosses={hint.glosses}
              phrase={hint.phrase}
              hint={!!hint.hint && hintable}
              revealed={hinted}
              onReveal={takeHint}
              onDismiss={dismissGloss}
            />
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
            correctRun={session.correctRun}
            onContinue={goNext}
            onReport={reportsOn && !feedback.skipped ? openReport : undefined}
            explainRef={explainRefOf(cur, lesson.id)}
            hints={revealed.length > 0 ? revealed.map((r) => ({ ar: r.ar, he: r.he })) : undefined}
          />
        ) : cur && beat ? (
          <View style={styles.bar}>
            <Button
              title={beat.button.label}
              fullWidth
              disabled={beat.button.disabled}
              testID="deep-continue"
              onPress={() => {
                if (beat.button.onPress?.() !== false) goNext();
                // The beat stays and grows (a predict's reveal): bring the new part above the bar (Ben's report on deep.u31.d4, 2026-11-17).
                else setTimeout(scrollToEnd, 80);
              }}
            />
          </View>
        ) : cur && !graded ? (
          <View style={styles.bar}>
            <Button title={cur.exercise.kind === 'intro_card' ? 'הבנתי' : 'המשך'} fullWidth testID="continue" onPress={goNext} />
          </View>
        ) : cur && traits?.ownsFooter ? (
          footer ? (
            <View style={[styles.bar, { backgroundColor: theme.colors.bg }]}>
              <BarHost only="main" />
              <Button title={footer.label} fullWidth disabled={footer.disabled} testID={footer.testID} onPress={footer.onPress} />
              <BarHost only="links" />
            </View>
          ) : (
            <BarHost wrap={(content) => <View style={[styles.bar, { backgroundColor: theme.colors.bg }]}>{content}</View>} />
          )
        ) : cur && auto ? (
          <BarHost wrap={(content) => <View style={[styles.bar, { backgroundColor: theme.colors.bg }]}>{content}</View>} />
        ) : cur ? (
          <View style={[styles.bar, { backgroundColor: theme.colors.bg }]}>
            <BarHost only="main" />
            <Button title="בדיקה" fullWidth disabled={!answer} testID="check" onPress={handleCheck} />
            <BarHost
              only="links"
              extraLinks={traits?.dontKnow ? <BarLink label={heG('לא {יודע|יודעת}', gender)} testID="dont-know" onPress={handleDontKnow} /> : undefined}
            />
          </View>
        ) : null}
      </KeyboardAvoidingView>
      {explanationOpen && lastExplanation ? (
        <ExplanationSheet
          explanation={lastExplanation}
          gender={gender}
          showTranslit={showTranslit}
          lessonId={lesson.id}
          onClose={closeExplanation}
        />
      ) : null}
      <ExitDialog visible={exitOpen} hasProgress={session.completedGraded > 0} onStay={stay} onLeave={leave} />
    </Screen>
    </TranslitSectionContext.Provider>
    </CharacterVoicesContext.Provider>
    </TopProvider>
    </BarProvider>
    </GlossProvider>
  );
}

/** Marks an interleaved review exercise that plays before the lesson's own (ADR 0008 §3). A label: `Tag`, never a button look. */
function WarmupChip() {
  return <Tag testID="warmup-chip" icon="repeat" label="חזרה קצרה" style={styles.chip} />;
}

/** Marks the card that opens a lesson because an earlier mistake or "לא הבנתי" asked for it (ADR 0018 §4). A label. */
function RemedyChip() {
  return <Tag testID="remedy-chip" icon="lightbulb" label="חוזרים על הסבר" style={styles.chip} />;
}

/** Reopens the explanation card the learner just passed (shown on the exercise right after it). A button: `PillButton`. */
function BackChip({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <View style={styles.chip}>
      <PillButton testID="back-to-tip" icon="back" label={label} onPress={onPress} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  chip: { alignSelf: alignStart, marginBottom: space.s4 },
  body: { flexGrow: 1, paddingHorizontal: space.gutter, paddingTop: space.s5, paddingBottom: space.s7 },
  bar: { paddingHorizontal: space.gutter, paddingTop: space.s3, paddingBottom: space.s5, gap: space.s2 },
  hint: { paddingHorizontal: space.gutter, paddingBottom: space.s2 },
  top: { paddingHorizontal: space.gutter, paddingTop: space.s3 },
});
