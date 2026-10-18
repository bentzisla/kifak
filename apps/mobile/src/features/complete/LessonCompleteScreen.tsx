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
import { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, ScrollView, View, type LayoutRectangle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getLesson, getUnit, lexicon, useAppStore } from '@/data';
import { useSaveProgressOffer } from '@/features/account/useSaveProgressOffer';
import {
  CheckpointRetryButtons,
  LevelUpChips,
  StrengthenedStat,
  TestOutOfferCard,
  TestOutRetryButtons,
  lessonsMarkedHe,
} from '@/features/lesson/components/CompleteParts';
import { e2ePlain } from '@/features/lesson/e2e';
import { correctHaptic } from '@/features/lesson/haptics';
import { useLastResult } from '@/features/lesson/result';
import { AppText, ArabicText, Button, Card, Icon, ProgressBar, Screen, Star8, useTheme } from '@/ui';

import { Celebration } from './Celebration';
import { completeDestination } from './destination';
import { AccuracyBandLine, SayableCard, WorthAnotherLook } from './RecapBlocks';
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
  const celebrate = last !== undefined && !(last.testOut && !last.testOut.passed) && !(checkpointResult && !checkpointResult.passed);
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

  if (!last) return <Redirect href="/learn" />;

  const { summary, outcome } = last;
  const isReview = isReviewLessonId(last.lessonId);
  const isCheckpoint = isCheckpointLessonId(last.lessonId);
  // What the session earned (ADR 0008 §5, §7); the summary's own numbers only when persisting the result failed.
  const xp = outcome?.xp ?? summary.xp;
  const checkpoint = isCheckpoint ? (outcome?.checkpoint ?? summary.checkpoint) : undefined;
  // A checkpoint's accuracy is its score (the share of speaking lines right first time), shown only when it was assessed.
  const pct = Math.round((checkpoint ? checkpoint.score : summary.accuracy) * 100);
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
      ? 'סיימתם את החזרה!'
      : 'סיימתם את החזרה! כל חזרה מחזקת'
    : pct === 100 ? 'מושלם!' : pct >= 60 ? 'כל הכבוד!' : 'סיימתם! כל חזרה מחזקת';

  const stat = (value: string, label: string, testID: string, color: 'text' | 'streakText' = 'text', extra?: { onLayout?: (box: LayoutRectangle) => void; a11y?: string }) => (
    <View onLayout={extra?.onLayout ? (e) => extra.onLayout!(e.nativeEvent.layout) : undefined} style={{ flex: 1, alignItems: 'center', paddingVertical: theme.space.s4, borderRadius: theme.radius.lg, borderWidth: 2, borderColor: theme.colors.border, backgroundColor: theme.colors.surface }}>
      <AppText variant="heH1" color={color} testID={testID} accessibilityLabel={extra?.a11y} style={{ textAlign: 'center', fontVariant: ['tabular-nums'] }}>{value}</AppText>
      <AppText variant="heSmall" color="textSecondary" style={{ textAlign: 'center' }}>{label}</AppText>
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

  // The longest run of consecutive correct answers, from 3 up (a summary restored without it shows nothing).
  const longestRun = summary.longestCorrectRun ?? 0;
  // relative + zIndex: the Celebration stars paint above the opaque blocks that follow (goal card, new words).
  const stats = (
    <View style={{ gap: theme.space.s3, position: 'relative', zIndex: 1 }}>
      <View style={{ flexDirection: 'row', gap: theme.space.s3 }}>
        {/* LRM keeps the plus sign on the left of the digits in RTL ("+15", not "15+"). */}
        {stat(`\u200E+${shownXp}`, 'XP', 'complete-xp', 'text', { onLayout: setXpBox, a11y: `${xp} XP` })}
        {checkpoint ? (checkpoint.assessed ? stat(`${pct}%`, 'ציון', 'complete-score') : null) : stat(`${pct}%`, 'דיוק', 'complete-accuracy')}
        {stat(String(streak), 'ימי רצף', 'complete-streak', 'streakText')}
      </View>
      {longestRun >= 3 && (
        <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: theme.space.s2 }}>
          <Icon name="flame" size={18} color="streakText" />
          <AppText variant="heSmall" color="textSecondary" testID="complete-correct-run" style={{ textAlign: 'center' }}>
            {`הרצף הכי ארוך בשיעור: ${longestRun} תשובות נכונות ברצף`}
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
      <StrengthenedStat count={outcome.strengthened} />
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

  // Deliberately NOT bottom-pinned: the in-lesson "המשך"/"בדיקה" button lives at the bottom, so the summary's
  // action sits mid-screen under the stats, and ignores taps until the screen has settled.
  const action = (
    <Animated.View
      style={{
        opacity: fade,
        alignSelf: 'stretch',
        width: '100%',
        paddingTop: theme.space.s3,
        paddingBottom: Math.max(theme.space.s3, insets.bottom),
      }}
    >
      <Button
        testID="complete-continue"
        title="סיום"
        disabled={!armed}
        onPress={() => {
          if (!armed) return;
          router.replace(completeDestination({ isReview, reviewOrigin, offerSave }));
        }}
        fullWidth
      />
    </Animated.View>
  );

  // A test-out that passed (ADR 0008 §6): the unit's remaining lessons are marked completed.
  if (testOut?.passed) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: theme.space.s7, alignSelf: 'stretch' }}>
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
          {action}
        </View>
      </Screen>
    );
  }

  // A unit test below the pass mark (ADR 0008 §6): the path stays, and trying again is free.
  if (testOut && !testOut.passed && testOut.kind === 'unittest') {
    return (
      <Screen scroll>
        <View style={{ gap: theme.space.s6, paddingTop: theme.space.s7, paddingBottom: theme.space.s5, alignSelf: 'stretch' }}>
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
          <Animated.View style={{ opacity: fade, alignSelf: 'stretch', paddingBottom: Math.max(theme.space.s3, insets.bottom) }}>
            <TestOutRetryButtons unitId={testOut.unitId} armed={armed} />
          </Animated.View>
        </View>
      </Screen>
    );
  }

  // A test-out checkpoint that passed without its speaking being checked (mic off): nothing is skipped (persist.ts).
  if (testOut && !testOut.passed && checkpoint && checkpoint.passed && !checkpoint.assessed) {
    return (
      <Screen>
        <View style={{ flex: 1, justifyContent: 'center', gap: theme.space.s7, alignSelf: 'stretch' }}>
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
          {action}
        </View>
      </Screen>
    );
  }

  // A checkpoint below the pass mark (ADR 0008 §5): the path stays, retries are unlimited, a targeted review is offered.
  if (checkpoint && !checkpoint.passed) {
    return (
      <Screen scroll>
        <View style={{ gap: theme.space.s6, paddingTop: theme.space.s7, paddingBottom: theme.space.s5, alignSelf: 'stretch' }}>
          <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
            <Star8 size={128}>
              <Icon name="repeat" size={56} color="onPrimarySoft" strokeWidth={3} />
            </Star8>
            <AppText variant="heDisplay" style={{ textAlign: 'center' }} testID="complete-checkpoint-failed">
              {`עוד לא עברת… צריך ${Math.round(CHECKPOINT_PASS_SCORE * 100)}%`}
            </AppText>
            <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>
              אפשר לחזור על מה שפספסתם ולנסות שוב, בלי הגבלה.
            </AppText>
          </View>
          {stats}
          {goalCard}
          <Animated.View style={{ opacity: fade, alignSelf: 'stretch', paddingBottom: Math.max(theme.space.s3, insets.bottom) }}>
            <CheckpointRetryButtons unitId={unitIdOfLessonId(last.lessonId)} missedItems={checkpoint.missedItems} armed={armed} testOut={testOut !== undefined} />
          </Animated.View>
        </View>
      </Screen>
    );
  }

  if (isCheckpoint) {
    return (
      <Screen>
        {/* flexGrow keeps the block centred while it fits; the unit milestone below can make it scroll. */}
        <ScrollView
          style={{ flex: 1 }}
          contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', gap: theme.space.s7, alignItems: 'stretch' }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ alignItems: 'center', gap: theme.space.s5 }}>
            <Star8 size={128}>
              <Icon name="check" size={64} color="onPrimarySoft" strokeWidth={3} />
            </Star8>
            {titleNode}
            {checkpoint && !checkpoint.assessed ? (
              <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }} testID="complete-checkpoint-unassessed">
                בלי בדיקת דיבור הפעם
              </AppText>
            ) : null}
          </View>
          {stats}
          <UnitMilestone lessonId={last.lessonId} stepIndex={last.stepIndex} showTranslit={showTranslit} />
          {goalCard}
          {action}
        </ScrollView>
      </Screen>
    );
  }

  return (
    <Screen>
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{
          gap: theme.space.s5,
          paddingTop: theme.space.s7,
          paddingBottom: theme.space.s5,
          alignItems: 'stretch',
        }}
        showsVerticalScrollIndicator={false}
      >
        {titleNode}
        {isReview && (
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'center' }}>{last.summary.itemGrades.length === 1 ? 'חזרה על פריט אחד' : `חזרה על ${last.summary.itemGrades.length} פריטים`}</AppText>
        )}

        {stats}
        {isReview ? null : <AccuracyBandLine accuracy={summary.accuracy} mode={challengeMode} />}
        {learning}
        {sayable ? <SayableCard sentence={sayable} showTranslit={showTranslit} /> : null}
        <UnitMilestone lessonId={last.lessonId} stepIndex={last.stepIndex} showTranslit={showTranslit} />
        {isReview ? null : <WorthAnotherLook items={worthALook} showTranslit={showTranslit} />}
        {offer ? <TestOutOfferCard offer={offer} armed={armed} /> : null}
        {goalCard}
        {action}

        {words.length > 0 && (
          <View style={{ gap: theme.space.s3 }}>
            <AppText variant="heH3">מילים חדשות ({words.length})</AppText>
            {words.map((w) => (
              <View
                key={w.id}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: theme.space.s4,
                  paddingHorizontal: theme.space.s4,
                  paddingVertical: theme.space.s2,
                  borderRadius: theme.radius.md,
                  borderWidth: 2,
                  borderColor: theme.colors.border,
                  backgroundColor: theme.colors.surface,
                }}
              >
                <AppText variant="heBody" color="textSecondary" style={{ flex: 1 }}>{w.he.join(' / ')}</AppText>
                <ArabicText text={w.text} size="S" gender={gender} />
              </View>
            ))}
          </View>
        )}
      </ScrollView>
    </Screen>
  );
}
