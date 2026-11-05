import {
  CHECKPOINT_PASS_SCORE,
  UNIT_TEST_PASS_SCORE,
  dailyGoalProgress,
  isCheckpointLessonId,
  isReviewLessonId,
  sayableSentence,
  unitIdOfLessonId,
  worthAnotherLook,
  type TestOutOffer,
} from '@app/core';
import { Redirect, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Pressable, ScrollView, View, type LayoutRectangle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getLesson, getUnit, lexicon, useAppStore, wordCatchUpLessons } from '@/data';
import { useSaveProgressOffer } from '@/features/account/useSaveProgressOffer';
import {
  CheckpointRetryButtons,
  LevelUpChips,
  TestOutOfferCard,
  TestOutRetryButtons,
  lessonsMarkedHe,
} from '@/features/lesson/components/CompleteParts';
import { e2ePlain } from '@/features/lesson/e2e';
import { correctHaptic } from '@/features/lesson/haptics';
import { useLastResult } from '@/features/lesson/result';
import { AccentProvider, AppText, Button, Card, Icon, ProgressBar, Screen, Star8, accentForUnit, useTheme } from '@/ui';
import { CharacterArt } from '@/features/characters/CharacterArt';
import { fromMemoryLine } from '@/features/checkpoint/rubric';

import { AccuracySheet } from './AccuracySheet';
import { Celebration } from './Celebration';
import { completeDestination } from './destination';
import { AccuracyBandLine, CanSayRow, SayableCard, WordPairRow, WorthAnotherLook } from './RecapBlocks';
import { UnitMilestone } from './UnitMilestone';
import { useCountUp } from './useCountUp';

/** Taps on the primary action are ignored for this long after the screen appears (no accidental skip). */
const ARM_DELAY_MS = 1000;

export default function LessonCompleteScreen() {
  const router = useRouter();
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const last = useLastResult((s) => s.last);
  // After the very first completed lesson, a guest on a build with accounts is offered "save your progress" once.
  const offerSave = useSaveProgressOffer(last?.lessonId);
  const streak = useAppStore((s) => s.displayedStreak());
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const gender = useAppStore((s) => s.prefs.addressGender);
  const translitPref = useAppStore((s) => s.prefs.translit);
  const challengeMode = useAppStore((s) => s.prefs.challenge);
  // Where a finished review was started from (Practice, or Learn for the section refresh): "סיום" returns there.
  const reviewOrigin = useAppStore((s) => s.reviewOrigin);

  // The XP number counts up from 0 and a burst of stars flies out of its badge, once, when the session went well (not on a
  // failed checkpoint, unit test or test-out). The success haptic fires with them.
  const checkpointResult = last && isCheckpointLessonId(last.lessonId) ? (last.outcome?.checkpoint ?? last.summary.checkpoint) : undefined;
  const celebrate = last !== undefined && !last.saveFailed && !(last.testOut && !last.testOut.passed) && !(checkpointResult && !checkpointResult.passed);
  const shownXp = useCountUp(last ? (last.outcome?.xp ?? last.summary.xp) : 0);
  const [xpBox, setXpBox] = useState<LayoutRectangle | null>(null);
  useEffect(() => {
    if (celebrate) correctHaptic();
  }, [celebrate]);

  // ADR 0016 §3: the sentence the lesson's last speaking exercise had the learner say (a path lesson only, not a review).
  const lessonId = last?.lessonId;
  const sayable = useMemo(() => {
    if (lessonId === undefined || isReviewLessonId(lessonId) || isCheckpointLessonId(lessonId)) return null;
    const lesson = getLesson(lessonId);
    return lesson ? sayableSentence(lesson, lexicon, gender) : null;
  }, [lessonId, gender]);

  const [armed, setArmed] = useState(false);
  const [accOpen, setAccOpen] = useState(false);
  /** "Try again" of a failed save is running (PLY-10). */
  const [retrying, setRetrying] = useState(false);
  const fade = useRef(new Animated.Value(0.4)).current;
  useEffect(() => {
    const t = setTimeout(() => {
      setArmed(true);
      Animated.timing(fade, { toValue: 1, duration: 250, useNativeDriver: true }).start();
    }, ARM_DELAY_MS);
    return () => clearTimeout(t);
  }, [fade]);

  // The "jump ahead" offer (ADR 0008 §6) follows a path lesson only: not a review, a checkpoint, a test-out, and not a
  // lesson played by the e2e harness's plain run.
  const testOut = last?.testOut;
  const offerAllowed = last !== undefined && !testOut && !isCheckpointLessonId(last.lessonId) && !isReviewLessonId(last.lessonId) && !e2ePlain;
  const [offer, setOffer] = useState<TestOutOffer | null>(null);
  useEffect(() => {
    if (!offerAllowed) return;
    let live = true;
    useAppStore
      .getState()
      .testOutOfferNow()
      .then((o) => {
        if (live) setOffer(o);
      })
      .catch((e) => console.warn('[testout] could not read the offer', e));
    return () => {
      live = false;
    };
  }, [offerAllowed, last]);

  // ADR 0023: after a catch-up lesson (one behind the frontier, which a played path lesson is not: completing it moved the
  // frontier just past it), the next catch-up lesson that teaches words comes first, with "סיום" under it (Ben, 2026-10-24).
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const nextCatchUp = useMemo(() => {
    if (lessonId === undefined || isReviewLessonId(lessonId) || isCheckpointLessonId(lessonId)) return undefined;
    const at = steps.findIndex((st) => st.kind === 'lesson' && st.lessonId === lessonId);
    if (at < 0 || at >= path.nextIndex - 1) return undefined;
    const next = wordCatchUpLessons(steps, path).find((id) => id !== lessonId);
    if (next === undefined) return undefined;
    return { lessonId: next, index: steps.findIndex((st) => st.kind === 'lesson' && st.lessonId === next) };
  }, [lessonId, steps, path]);

  if (!last) return <Redirect href="/learn" />;

  const { summary, outcome } = last;
  const isReview = isReviewLessonId(last.lessonId);
  const isCheckpoint = isCheckpointLessonId(last.lessonId);
  // What the session earned (ADR 0008 §5, §7); the summary's own numbers only when persisting the result failed.
  const xp = outcome?.xp ?? summary.xp;
  const checkpoint = isCheckpoint ? (outcome?.checkpoint ?? summary.checkpoint) : undefined;
  // A checkpoint's accuracy is its score (the share of speaking lines right first time), shown only when it was assessed.
  const pct = Math.round((checkpoint ? checkpoint.score : summary.accuracy) * 100);
  const memory = checkpoint ? fromMemoryLine(checkpoint) : undefined;
  const memoryNote = memory ? (
    <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }} testID="complete-checkpoint-memory">
      {memory}
    </AppText>
  ) : null;
  const goal = dailyGoalProgress(todayXp, goalXp);
  const goalDone = Math.min(goal.done, goal.goal);
  const words = summary.newItemsLearned.map((id) => lexicon[id]).filter((x) => x !== undefined);
  // ADR 0016 §3: what to look at again (items answered wrong at least once), and the global transliteration setting as the player resolves it.
  const worthALook = worthAnotherLook(summary.itemGrades, lexicon);
  const showTranslit = translitPref ?? (getUnit(unitIdOfLessonId(last.lessonId) ?? '')?.section ?? 1) <= 2;
  const title = isCheckpoint
    ? 'עברת את נקודת הביקורת!'
    : isReview
    ? pct >= 60
      ? 'סיימת את החזרה!'
      : 'סיימת את החזרה. כל חזרה מחזקת'
    : pct === 100 ? 'מושלם!' : pct >= 60 ? 'כל הכבוד!' : 'סיימת. כל חזרה מחזקת';

  // One column of the quiet row of numbers (hairline dividers between columns are separate views: web does not flip borderStart).
  // On the unit-coloured hero of a lesson (docs/plans/2026-11-redesign.md, screen 7) the numbers take the fill's own colours.
  const onHero = !isReview && !isCheckpoint && !testOut;
  const stat = (value: string, label: string, testID: string, color: 'text' | 'streakText' | 'xpText' = 'text', extra?: { onLayout?: (box: LayoutRectangle) => void; a11y?: string }) => (
    <View onLayout={extra?.onLayout ? (e) => extra.onLayout!(e.nativeEvent.layout) : undefined} style={{ flex: 1, alignItems: 'center', paddingVertical: theme.space.s2 }}>
      <AppText variant="heNumber" color={onHero ? 'onPrimaryFill' : color} testID={testID} accessibilityLabel={extra?.a11y} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{value}</AppText>
      <AppText variant="heSmall" color={onHero ? 'onPrimaryFillMuted' : 'textSecondary'} style={{ textAlign: 'center' }}>{label}</AppText>
    </View>
  );

  const goalCard = (
    <Card variant="flat" style={{ gap: theme.space.s3 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.s2 }}>
        {goal.reached && <Icon name="check" size={20} color="success" strokeWidth={3} />}
        <AppText variant="heBodyStrong" style={{ textAlign: 'center' }}>
          {goal.reached ? `היעד היומי הושלם ${goalDone}/${goal.goal} XP` : `עוד ${goal.left} XP ליעד היומי`}
        </AppText>
      </View>
      <ProgressBar ratio={goal.reached ? 1 : goal.fraction} variant="thin" />
    </Card>
  );

  const divider = <View style={{ width: 1, alignSelf: 'stretch', marginVertical: theme.space.s2, backgroundColor: onHero ? 'rgba(255,255,255,0.28)' : theme.colors.border }} />;

  // The longest run of consecutive correct answers, from 3 up (a summary restored without it shows nothing).
  const longestRun = summary.longestCorrectRun ?? 0;
  // relative + zIndex: the Celebration stars paint above the opaque blocks that follow (goal card, new words).
  const stats = (
    <View style={{ gap: theme.space.s3, position: 'relative', zIndex: 1 }}>
      <View style={{ flexDirection: 'row' }}>
        {/* LRM keeps the plus sign on the left of the digits in RTL ("+15", not "15+"). */}
        {stat(`\u200E+${shownXp}`, 'XP', 'complete-xp', 'xpText', { onLayout: setXpBox, a11y: `${xp} XP` })}
        {checkpoint && !checkpoint.assessed ? null : divider}
        {checkpoint ? (
          checkpoint.assessed ? stat(`${pct}%`, 'ציון', 'complete-score') : null
        ) : (
          // A tap on the percentage explains it (docs/plans/2026-11-redesign.md, "למה לא 100%").
          <Pressable testID="complete-accuracy-open" accessibilityRole="button" accessibilityLabel={`דיוק ${pct}%. הסבר`} onPress={() => setAccOpen(true)} style={{ flex: 1 }}>
            {stat(`${pct}%`, pct < 100 ? 'דיוק ›' : 'דיוק', 'complete-accuracy')}
          </Pressable>
        )}
        {divider}
        {stat(String(streak), 'ימי רצף', 'complete-streak', 'streakText')}
        {/* "Words strengthened" joins the quiet row (vibe-coded audit, finding 7): one row of numbers, not a second block. */}
        {outcome ? (
          <>
            {divider}
            {stat(String(outcome.strengthened), 'מילים התחזקו', 'complete-strengthened')}
          </>
        ) : null}
      </View>
      {longestRun >= 3 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.s2 }}>
          <AppText variant="heSmall" color={onHero ? 'onPrimaryFillMuted' : 'textSecondary'} testID="complete-correct-run" style={{ textAlign: 'center' }}>
            {`${longestRun} תשובות נכונות ברצף`}
          </AppText>
        </View>
      )}
      {/* Last child, so the stars paint over the other stats. */}
      {celebrate ? <Celebration origin={xpBox ? { x: xpBox.x + xpBox.width / 2, y: xpBox.y + xpBox.height / 2 } : null} /> : null}
    </View>
  );

  // The learning numbers (ADR 0008 §7): words that got stronger, and the skills whose challenge level just went up.
  const learning = outcome ? (
    <View style={{ gap: theme.space.s3 }}>
      <LevelUpChips changes={outcome.levelChanges} />
    </View>
  ) : null;

  const titleNode = (
    <AppText
      variant="heDisplay"
      style={{ textAlign: 'center' }}
      testID={isReview ? 'complete-review-title' : isCheckpoint ? 'complete-checkpoint-title' : undefined}
    >
      {title}
    </AppText>
  );

  const finish = (
    <Button
      testID="complete-continue"
      title="סיום"
      variant={nextCatchUp && !offerSave ? 'ghost' : 'ink'}
      disabled={!armed}
      onPress={() => {
        if (!armed) return;
        router.replace(completeDestination({ isReview, reviewOrigin, offerSave }));
      }}
      fullWidth
    />
  );
  const action =
    nextCatchUp && !offerSave ? (
      <View style={{ gap: theme.space.s2 }}>
        <Button
          testID="complete-next-catch-up"
          title="לשיעור ההשלמה הבא"
          disabled={!armed}
          onPress={() => {
            if (!armed) return;
            router.replace({ pathname: '/lesson/[id]', params: { id: nextCatchUp.lessonId, step: String(nextCatchUp.index) } });
          }}
          fullWidth
        />
        {finish}
      </View>
    ) : (
      finish
    );

  // Every variant keeps its action in a fixed bar at the bottom, the recap scrolling above it (a learner report: the recap
  // blocks and the unit milestone pushed "סיום" below the fold). The action ignores taps until the screen has settled, so a
  // tap carried over from the lesson's own bottom button does not skip the summary.
  const layout = (body: ReactNode, footer: ReactNode, o: { gap: number; centered?: boolean }) => (
    <Screen>
      {/* flexGrow keeps a centred block centred while it fits; a longer recap scrolls. */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: o.centered ? 'center' : 'flex-start',
          gap: o.gap,
          paddingTop: theme.space.s7,
          paddingBottom: theme.space.s5,
          alignItems: 'stretch',
        }}
        showsVerticalScrollIndicator={false}
      >
        {body}
      </ScrollView>
      <Animated.View
        testID="complete-footer"
        style={{ opacity: fade, alignSelf: 'stretch', paddingTop: theme.space.s3, paddingBottom: Math.max(theme.space.s3, insets.bottom) }}
      >
        {footer}
      </Animated.View>
    </Screen>
  );

  // Saving the result failed and nothing of it was saved (audit PLY-10): no success, no XP; say so and offer to try
  // again (the session is still in memory). A retry that works shows the normal screen.
  if (last.saveFailed) {
    const retry = last.saveFailed.retry;
    return layout(
      <View style={{ alignItems: 'center', gap: theme.space.s5 }} testID="complete-save-failed">
        <Star8 size={128}>
          <Icon name="info" size={56} color="onPrimarySoft" strokeWidth={3} />
        </Star8>
        <AppText variant="heDisplay" style={{ textAlign: 'center' }} accessibilityRole="header">
          {isReview ? 'לא הצלחנו לשמור את החזרה' : 'לא הצלחנו לשמור את השיעור'}
        </AppText>
        <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }} accessibilityLiveRegion="polite">
          {'התשובות עדיין כאן. {נסה|נסי} לשמור שוב. {אם תצא|אם תצאי} בלי לשמור, הן לא ייספרו בהתקדמות.'}
        </AppText>
      </View>,
      <View style={{ gap: theme.space.s2 }}>
        <Button
          testID="complete-save-retry"
          title="לנסות שוב"
          loading={retrying}
          onPress={() => {
            if (retrying) return;
            setRetrying(true);
            void retry().finally(() => setRetrying(false));
          }}
          fullWidth
        />
        <Button
          testID="complete-continue"
          title="יציאה בלי לשמור"
          variant="ghost"
          disabled={!armed || retrying}
          onPress={() => {
            if (!armed) return;
            router.replace(completeDestination({ isReview, reviewOrigin, offerSave: false }));
          }}
          fullWidth
        />
      </View>,
      { gap: theme.space.s7, centered: true },
    );
  }

  // A test-out that passed (ADR 0008 §6): the unit's remaining lessons are marked completed.
  if (testOut?.passed) {
    return layout(
      <>
        <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
          <Star8 size={128}>
            <Icon name="check" size={64} color="onPrimarySoft" strokeWidth={3} />
          </Star8>
          <View testID="testout-passed" style={{ alignItems: 'center', gap: theme.space.s3 }}>
            <AppText variant="heDisplay" style={{ textAlign: 'center' }}>
              עברת!
            </AppText>
            {testOut.completedLessons > 0 ? (
              <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }} testID="testout-lessons">
                {lessonsMarkedHe(testOut.completedLessons)}
              </AppText>
            ) : null}
          </View>
          {checkpoint && !checkpoint.assessed ? (
            <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }} testID="complete-checkpoint-unassessed">
              בלי בדיקת דיבור הפעם
            </AppText>
          ) : null}
        </View>
        {stats}
        {goalCard}
      </>,
      action,
      { gap: theme.space.s7, centered: true },
    );
  }

  // A unit test below the pass mark (ADR 0008 §6): the path stays, and trying again is free.
  if (testOut && !testOut.passed && testOut.kind === 'unittest') {
    return layout(
      <>
        <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
          <Star8 size={128}>
            <Icon name="repeat" size={56} color="onPrimarySoft" strokeWidth={3} />
          </Star8>
          <AppText variant="heDisplay" style={{ textAlign: 'center' }} testID="testout-failed">
            {`עוד לא. צריך ${Math.round(UNIT_TEST_PASS_SCORE * 100)}%`}
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
            אפשר לנסות שוב, או להמשיך במסלול כרגיל.
          </AppText>
        </View>
        {stats}
        {goalCard}
      </>,
      <TestOutRetryButtons unitId={testOut.unitId} armed={armed} />,
      { gap: theme.space.s6 },
    );
  }

  // A test-out checkpoint that passed without its speaking being checked (mic off): nothing is skipped (persist.ts).
  if (testOut && !testOut.passed && checkpoint && checkpoint.passed && !checkpoint.assessed) {
    return layout(
      <>
        <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
          <Star8 size={128}>
            <Icon name="repeat" size={56} color="onPrimarySoft" strokeWidth={3} />
          </Star8>
          <AppText variant="heDisplay" style={{ textAlign: 'center' }} testID="testout-unassessed">
            כדי לקפוץ קדימה צריך בדיקת דיבור
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
            הפעם לא נבדק דיבור, ולכן השיעורים לא דולגו. אפשר להמשיך בשיעורים כרגיל, או להפעיל את המיקרופון ולנסות שוב.
          </AppText>
        </View>
        {stats}
        {goalCard}
      </>,
      action,
      { gap: theme.space.s7, centered: true },
    );
  }

  // A checkpoint below the pass mark (ADR 0008 §5): the path stays, retries are unlimited, a targeted review is offered.
  if (checkpoint && !checkpoint.passed) {
    return layout(
      <>
        <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
          <Star8 size={128}>
            <Icon name="repeat" size={56} color="onPrimarySoft" strokeWidth={3} />
          </Star8>
          <AppText variant="heDisplay" style={{ textAlign: 'center' }} testID="complete-checkpoint-failed">
            {`עוד לא עברת… צריך ${Math.round(CHECKPOINT_PASS_SCORE * 100)}%`}
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
            {'אפשר לחזור על מה שפספסת ולנסות שוב, בלי הגבלה.'}
          </AppText>
          {memoryNote}
        </View>
        {stats}
        {goalCard}
      </>,
      <CheckpointRetryButtons unitId={unitIdOfLessonId(last.lessonId)} missedItems={checkpoint.missedItems} armed={armed} testOut={testOut !== undefined} />,
      { gap: theme.space.s6 },
    );
  }

  if (isCheckpoint) {
    return layout(
      <>
        <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
          <CharacterArt id="samira" state="celebrate" width={112} initial="ס" testID="complete-character" />
          {titleNode}
          {checkpoint && !checkpoint.assessed ? (
            <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }} testID="complete-checkpoint-unassessed">
              בלי בדיקת דיבור הפעם
            </AppText>
          ) : null}
          {memoryNote}
        </View>
        {stats}
        <UnitMilestone lessonId={last.lessonId} stepIndex={last.stepIndex} showTranslit={showTranslit} />
        {goalCard}
      </>,
      action,
      { gap: theme.space.s7, centered: true },
    );
  }

  // A lesson ends on a hero in the unit's colour (docs/plans/2026-11-redesign.md, screen 7): Samira celebrating, what the
  // learner can say now (each with its audio), and one quiet row of numbers. The rest of the recap follows on paper.
  if (!isReview) {
    const canSay = words.slice(0, 3);
    return layout(
      <>
        <AccentProvider accent={accentForUnit(last.lessonId)}>
          <HeroFill>
            <View style={{ alignItems: 'center', gap: theme.space.s3 }}>
              <CharacterArt id="samira" state="celebrate" width={104} initial="ס" testID="complete-character" />
              <AppText variant="heH1" color="onPrimaryFill" style={{ textAlign: 'center' }} accessibilityRole="header">
                {canSay.length > 0 ? 'עכשיו {אתה יכול|את יכולה} להגיד' : title}
              </AppText>
            </View>
            {canSay.length > 0 ? (
              <View style={{ gap: theme.space.s2 }} testID="complete-can-say">
                {canSay.map((w) => (
                  <CanSayRow key={w.id} item={w} gender={gender} showTranslit={showTranslit} />
                ))}
              </View>
            ) : null}
            {stats}
          </HeroFill>
        </AccentProvider>
        {canSay.length > 0 ? <AppText variant="heH2" style={{ textAlign: 'center' }}>{title}</AppText> : null}
        <AccuracyBandLine accuracy={summary.accuracy} mode={challengeMode} />
        {learning}
        {sayable ? <SayableCard sentence={sayable} showTranslit={showTranslit} /> : null}
        <UnitMilestone lessonId={last.lessonId} stepIndex={last.stepIndex} showTranslit={showTranslit} />
        <WorthAnotherLook items={worthALook} showTranslit={showTranslit} />
        {offer ? <TestOutOfferCard offer={offer} armed={armed} /> : null}
        {goalCard}
        <AccuracySheet
          visible={accOpen}
          onClose={() => setAccOpen(false)}
          graded={summary.graded}
          firstTryCorrect={summary.firstTryCorrect}
          missed={worthALook}
          showTranslit={showTranslit}
          firstTries={summary.firstTries}
        />
        {words.length > canSay.length && (
          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heH2" accessibilityRole="header">מילים חדשות ({words.length})</AppText>
            {words.map((w) => (
              <WordPairRow key={w.id} he={w.he.join(' / ')} item={w} tier="T3" gender={gender} />
            ))}
          </View>
        )}
      </>,
      action,
      { gap: theme.space.s5 },
    );
  }

  return layout(
    <>
      <View style={{ alignItems: 'center', gap: theme.space.s4 }}>
        {/* Samira, pleased (her happy pose when it exists; R9). */}
        <CharacterArt id="samira" state="happy" width={96} initial="ס" testID="complete-character" />
        {titleNode}
      </View>
      {isReview && (
        <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>{last.summary.itemGrades.length === 1 ? 'חזרה על מילה אחת' : `חזרה על ${last.summary.itemGrades.length} מילים`}</AppText>
      )}

      {stats}
      {isReview ? null : <AccuracyBandLine accuracy={summary.accuracy} mode={challengeMode} />}
      {learning}
      {sayable ? <SayableCard sentence={sayable} showTranslit={showTranslit} /> : null}
      <UnitMilestone lessonId={last.lessonId} stepIndex={last.stepIndex} showTranslit={showTranslit} />
      {isReview ? null : <WorthAnotherLook items={worthALook} showTranslit={showTranslit} />}
      {offer ? <TestOutOfferCard offer={offer} armed={armed} /> : null}
      {goalCard}

      {words.length > 0 && (
        <View style={{ gap: theme.space.s3 }}>
          <AppText variant="heH2" accessibilityRole="header">מילים חדשות ({words.length})</AppText>
          {words.map((w) => (
            <WordPairRow key={w.id} he={w.he.join(' / ')} item={w} tier="T3" gender={gender} />
          ))}
        </View>
      )}
    </>,
    action,
    { gap: theme.space.s5 },
  );
}

/** The lesson-end hero's surface: its own component, so it reads the unit's colour from the AccentProvider around it. */
function HeroFill({ children }: { children: ReactNode }) {
  const { theme } = useTheme();
  return (
    <View testID="complete-hero" style={{ backgroundColor: theme.colors.primaryFill, borderRadius: 28, padding: theme.space.s5, gap: theme.space.s4, position: 'relative', zIndex: 1 }}>
      {children}
    </View>
  );
}
