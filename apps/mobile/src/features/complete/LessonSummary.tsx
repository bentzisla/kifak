import { dailyGoalProgress, resolveGender, type ChallengeMode, type LineCefrLevel, type SayableSentence, type SessionSummary, type TestOutOffer } from '@app/core';
import type { Gender, LexiconItem } from '@app/content-schema';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, ScrollView, Text, View, type LayoutRectangle } from 'react-native';

import { getLesson, useAppStore, type SessionOutcome } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { useContinueAction } from '@/features/learn/ContinuePath';
import { LESSON_MINUTES } from '@/features/learn/continueHero';
import { WeekStrip } from '@/features/learn/WeekRow';
import { LevelUpChips, TestOutOfferCard } from '@/features/lesson/components/CompleteParts';
import { rowFromRight, textAlignStart } from '@/features/lesson/components/layout';
import { AppText, Button, Icon, Screen, fonts, mockBg2, type, useReduceMotion, useTheme } from '@/ui';

import { AccuracySheet } from './AccuracySheet';
import { Celebration } from './Celebration';
import { AccuracyBandLine } from './RecapBlocks';
import { UnitMilestone } from './UnitMilestone';
import { useCountUp } from './useCountUp';

/*
 * The end of a path lesson: one page on the app's own background (Ben picked this design on 2026-12-19, "סוף שיעור
 * אופציה א'", in place of the three story cards in the unit's colour). From the top: a check, the verdict and the lesson's
 * name; XP, streak and accuracy in three tiles (a tap on the accuracy explains it); what the learner can say now, with
 * its audio; what is worth another look; the week; the next lesson. The action stays in a bar at the bottom.
 *
 * The end of a review is the same page (learner report 2026-12-20: the old one listed "new words" after a review): how
 * many words it went over instead of the lesson's name, the words the learner knew instead of the new ones, what is worth
 * another look, the week, and "סיום" alone (no accuracy framing, unit milestone or next lesson).
 */

type Props = {
  lessonId: string;
  stepIndex: number;
  summary: SessionSummary;
  outcome: SessionOutcome | undefined;
  /** "מושלם!", "כל הכבוד!"… */
  title: string;
  pct: number;
  xp: number;
  shownXp: number;
  streak: number;
  todayXp: number;
  goalXp: number;
  gender: Gender;
  showTranslit: boolean;
  challengeMode: ChallengeMode;
  words: readonly LexiconItem[];
  worthALook: readonly LexiconItem[];
  sayable: SayableSentence | null;
  offer: TestOutOffer | null;
  celebrate: boolean;
  armed: boolean;
  fade: Animated.Value;
  /** The next catch-up lesson (ADR 0023) comes first when there is one. */
  nextCatchUp: { lessonId: string; index: number } | undefined;
  offerSave: boolean;
  /** ADR 0036 §7: the session closed this level, so "סיום" leads to its level end instead of the next lesson. */
  levelEnd?: LineCefrLevel;
  /** A review's end (`reviewedWords`): how many words it went over, and those the learner knew. */
  review?: { count: number; known: readonly LexiconItem[] };
  onFinish: () => void;
};

/** The tiles, the lists and the cards: one radius and one sunken fill (grey by day, the raised surface by night). */
const CARD_RADIUS = 16;

export function LessonSummary(p: Props) {
  const { theme, colorScheme } = useTheme();
  const c = theme.colors;
  const fill = mockBg2(c, colorScheme);
  const router = useRouter();
  const [accOpen, setAccOpen] = useState(false);
  const [xpBox, setXpBox] = useState<LayoutRectangle | null>(null);
  const shownPct = useCountUp(p.pct);
  const pop = usePop();

  // The next path lesson, after this one moved the path on: Continue's next lesson, or an extension lesson of a level the
  // learner put in the path (ADR 0036 §6), which is played off the path's steps.
  const next = useContinueAction();
  const path = useAppStore((s) => s.path);
  const nextLesson = !p.review && (next.kind === 'lesson' || next.kind === 'extra') && next.lessonId !== p.lessonId ? getLesson(next.lessonId) : undefined;
  const nextStep = next.kind === 'extra' ? -1 : path.nextIndex;
  const lessonTitle = getLesson(p.lessonId)?.titleHe;
  const subtitle = p.review
    ? p.review.count === 0
      ? undefined
      : p.review.count === 1
        ? 'חזרת על מילה אחת'
        : `חזרת על ${p.review.count} מילים`
    : lessonTitle
      ? `סיימת את השיעור "${lessonTitle}"`
      : undefined;

  // Taps are ignored until the screen has settled (`armed`), so a tap carried over from the lesson does not skip it.
  const go = (fn: () => void) => () => {
    if (p.armed) fn();
  };
  const toNextLesson = () => {
    if (nextLesson) router.replace({ pathname: '/lesson/[id]', params: { id: nextLesson.id, step: String(nextStep) } });
  };
  const primary = p.nextCatchUp && !p.offerSave
    ? { label: 'לשיעור ההשלמה הבא', testID: 'complete-next-catch-up', onPress: () => router.replace({ pathname: '/lesson/[id]', params: { id: p.nextCatchUp!.lessonId, step: String(p.nextCatchUp!.index) } }) }
    : nextLesson && !p.offerSave && !p.levelEnd
      ? { label: 'לשיעור הבא', testID: 'complete-next-lesson', onPress: toNextLesson }
      : { label: 'סיום', testID: 'complete-continue', onPress: p.onFinish };
  const secondary = primary.testID === 'complete-continue' ? null : primary.testID === 'complete-next-lesson' ? 'חזרה למסך היום' : 'סיום';
  const nextOpens = primary.testID === 'complete-next-lesson';

  const goal = dailyGoalProgress(p.todayXp, p.goalXp);
  const longestRun = p.summary.longestCorrectRun ?? 0;
  const tile = { flex: 1, backgroundColor: fill, borderRadius: CARD_RADIUS, paddingVertical: 12, paddingHorizontal: 8, alignItems: 'center' as const, gap: 2 };
  const number = { fontFamily: 'Heebo_800ExtraBold', fontSize: 24, lineHeight: 32, fontVariant: ['tabular-nums' as const] };

  return (
    <Screen>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingTop: 20, paddingBottom: 16, gap: 16 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'stretch' }}>
          <Animated.View
            testID="complete-check"
            accessible={false}
            style={{
              alignSelf: 'center',
              width: 56,
              height: 56,
              borderRadius: 28,
              backgroundColor: c.primarySoft,
              alignItems: 'center',
              justifyContent: 'center',
              opacity: pop.interpolate({ inputRange: [0, 1], outputRange: [0, 1], extrapolate: 'clamp' }),
              transform: [{ scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.6, 1] }) }],
            }}
          >
            <Icon name="check" size={28} color="primary" strokeWidth={2.6} />
          </Animated.View>
          <AppText variant="heH1" accessibilityRole="header" testID="complete-title" style={{ textAlign: 'center', marginTop: 10 }}>
            {p.title}
          </AppText>
          {subtitle ? (
            <AppText variant="heBody" color="textSecondary" testID="complete-subtitle" style={{ textAlign: 'center', marginTop: 4 }}>
              {subtitle}
            </AppText>
          ) : null}
        </View>

        <View style={{ gap: 10 }}>
          {/* relative + zIndex: the stars of the burst paint over the blocks under the tiles. */}
          <View style={{ flexDirection: rowFromRight, gap: 8, position: 'relative', zIndex: 1 }}>
            <View onLayout={(e) => setXpBox(e.nativeEvent.layout)} style={tile}>
              {/* LRM keeps the plus sign on the left of the digits in RTL ("+15", not "15+"). */}
              <AppText testID="complete-xp" color="xpText" accessibilityLabel={`${p.xp} XP`} style={number}>{`\u200E+${p.shownXp}`}</AppText>
              <AppText variant="heCaption" color="textSecondary">XP</AppText>
            </View>
            <View style={tile}>
              <AppText testID="complete-streak" color="streakText" style={number}>{String(p.streak)}</AppText>
              <AppText variant="heCaption" color="textSecondary">{p.streak === 1 ? 'יום ברצף' : 'ימים ברצף'}</AppText>
            </View>
            {/* A tap on the percentage explains it (the accuracy sheet: why not 100%). */}
            <Pressable
              testID="complete-accuracy-open"
              accessibilityRole="button"
              accessibilityLabel={`דיוק ${p.pct}%. הסבר`}
              onPress={() => setAccOpen(true)}
              style={({ pressed }) => [tile, { opacity: pressed ? 0.7 : 1 }]}
            >
              <AppText testID="complete-accuracy" color="primary" style={[number, { writingDirection: 'ltr' }]}>{`${shownPct}%`}</AppText>
              <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: 2 }}>
                <AppText variant="heCaption" color="textSecondary">דיוק</AppText>
                <Icon name="chevron" size={12} color="textSecondary" strokeWidth={2.5} />
              </View>
            </Pressable>
            {p.celebrate ? <Celebration origin={xpBox ? { x: xpBox.x + xpBox.width / 2, y: xpBox.y + xpBox.height / 2 } : null} /> : null}
          </View>
          {p.review ? null : <AccuracyBandLine accuracy={p.summary.accuracy} mode={p.challengeMode} />}
          {longestRun >= 3 ? (
            <AppText variant="heSmall" color="textSecondary" testID="complete-correct-run" style={{ textAlign: 'center', marginTop: -6 }}>
              {`${longestRun} תשובות נכונות ברצף`}
            </AppText>
          ) : null}
          {p.outcome ? <LevelUpChips changes={p.outcome.levelChanges} /> : null}
        </View>

        {p.review ? null : <UnitMilestone lessonId={p.lessonId} stepIndex={p.stepIndex} showTranslit={p.showTranslit} />}

        {p.review ? (
          <WordList heading="המילים שידעת" testID="complete-known" rowPrefix="known" sayable={null} words={p.review.known} gender={p.gender} showTranslit={p.showTranslit} fill={fill} />
        ) : (
          <WordList
            heading={p.gender === 'f' ? 'עכשיו את יכולה להגיד' : 'עכשיו אתה יכול להגיד'}
            testID="complete-can-say"
            rowPrefix="can-say"
            sayable={p.sayable}
            words={p.words}
            gender={p.gender}
            showTranslit={p.showTranslit}
            fill={fill}
          />
        )}
        <WorthALook items={p.worthALook} gender={p.gender} showTranslit={p.showTranslit} fill={fill} />

        <View style={{ backgroundColor: fill, borderRadius: CARD_RADIUS, paddingTop: 12, paddingBottom: 14, paddingHorizontal: 12, gap: 8 }}>
          <View style={{ flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', gap: 8, paddingHorizontal: 4 }}>
            <AppText variant="heCaption" color="textSecondary" accessibilityRole="header" style={{ fontFamily: 'Heebo_800ExtraBold' }}>
              השבוע שלך
            </AppText>
            <AppText testID="complete-goal" variant="heCaption" color={goal.reached ? 'success' : 'textSecondary'} style={{ fontFamily: 'Heebo_700Bold' }}>
              {goal.reached ? 'היעד היומי הושלם' : `עוד ${goal.left} XP ליעד היומי`}
            </AppText>
          </View>
          <WeekStrip />
          {p.outcome ? (
            <AppText testID="complete-strengthened" variant="heCaption" color="textSecondary" style={{ paddingHorizontal: 4, textAlign: textAlignStart }}>
              {p.outcome.strengthened === 1 ? 'מילה אחת התחזקה היום' : `${p.outcome.strengthened} מילים התחזקו היום`}
            </AppText>
          ) : null}
        </View>

        {p.offer ? <TestOutOfferCard offer={p.offer} armed={p.armed} /> : null}

        {nextLesson && !p.levelEnd ? (
          <Pressable
            testID="complete-next-up"
            disabled={!nextOpens}
            accessibilityRole={nextOpens ? 'button' : undefined}
            onPress={go(toNextLesson)}
            style={({ pressed }) => ({
              flexDirection: rowFromRight,
              alignItems: 'center',
              gap: 12,
              backgroundColor: fill,
              borderRadius: CARD_RADIUS,
              paddingVertical: 14,
              paddingHorizontal: 16,
              opacity: pressed ? 0.8 : 1,
            })}
          >
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heCaption" color="textSecondary" style={{ fontFamily: 'Heebo_700Bold', textAlign: textAlignStart }}>
                {`${next.kind === 'extra' ? 'מילים נוספות' : 'השיעור הבא'} · ${LESSON_MINUTES} דק׳`}
              </AppText>
              <AppText variant="heBodyStrong" style={{ textAlign: textAlignStart }}>{nextLesson.titleHe ?? ''}</AppText>
            </View>
            {nextOpens ? <Icon name="chevron" size={20} color="textSecondary" strokeWidth={2.2} /> : null}
          </Pressable>
        ) : null}
      </ScrollView>

      <Animated.View testID="complete-footer" style={{ opacity: p.fade, paddingTop: 12, paddingBottom: 12, gap: 8 }}>
        <Button testID={primary.testID} title={primary.label} variant="primary" fullWidth onPress={go(primary.onPress)} />
        {secondary ? (
          <Pressable testID="complete-continue" accessibilityRole="button" onPress={go(p.onFinish)} hitSlop={8} style={{ alignSelf: 'center', paddingVertical: 4, paddingHorizontal: 12 }}>
            <AppText variant="heSmall" color="textSecondary" style={{ fontFamily: 'Heebo_700Bold' }}>
              {secondary}
            </AppText>
          </Pressable>
        ) : null}
      </Animated.View>

      <AccuracySheet
        visible={accOpen}
        onClose={() => setAccOpen(false)}
        graded={p.summary.graded}
        firstTryCorrect={p.summary.firstTryCorrect}
        missed={p.worthALook}
        showTranslit={p.showTranslit}
        firstTries={p.summary.firstTries}
      />
    </Screen>
  );
}

/** The check's entrance: a short spring from 60% (at its end at once under reduce motion). */
function usePop(): Animated.Value {
  const reduce = useReduceMotion();
  const pop = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  useEffect(() => {
    if (reduce === null) return;
    if (reduce) {
      pop.setValue(1);
      return;
    }
    const a = Animated.spring(pop, { toValue: 1, speed: 14, bounciness: 10, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [reduce, pop]);
  return pop;
}

/**
 * A list of words as rows with audio, three lines in all; "כל N המילים" opens the rest. After a lesson: "עכשיו אתה יכול
 * להגיד", the sentence the lesson's last speaking exercise had the learner say (ADR 0016 §3), then the new words. After a
 * review: "המילים שידעת".
 */
function WordList(p: {
  heading: string;
  testID: string;
  /** The rows' testIDs: `{rowPrefix}-{id}` and `{rowPrefix}-audio-{id}`. */
  rowPrefix: string;
  sayable: SayableSentence | null;
  words: readonly LexiconItem[];
  gender: Gender;
  showTranslit: boolean;
  fill: string;
}) {
  const { play, enabled } = useArabicAudio();
  const { theme } = useTheme();
  const [all, setAll] = useState(false);
  const sayAr = p.sayable?.text.ar.trim();
  const sayable = p.sayable && !p.words.some((w) => resolveGender(w.text, p.gender).ar.trim() === sayAr) ? p.sayable : null;
  const room = sayable ? 2 : 3;
  const words = all ? p.words : p.words.slice(0, room);
  if (!sayable && words.length === 0) return null;
  const meaning = sayable ? (sayable.he ?? (sayable.situationHe ? `המצב: ${sayable.situationHe}` : undefined)) : undefined;
  const rows: Row[] = [
    ...(sayable
      ? [{ key: 'sayable', testID: 'complete-sayable', audioTestID: 'complete-sayable-audio', ar: sayable.text.ar, sub: subLine(p.showTranslit ? sayable.text.heTranslit : undefined, meaning), onPlay: () => play(sayable.source) }]
      : []),
    ...words.map((w) => {
      const t = resolveGender(w.text, p.gender);
      return { key: w.id, testID: `${p.rowPrefix}-${w.id}`, audioTestID: `${p.rowPrefix}-audio-${w.id}`, ar: t.ar, sub: subLine(p.showTranslit ? t.heTranslit : undefined, w.he.join(' / ')), onPlay: () => play(w.id) };
    }),
  ];
  return (
    <View testID={p.testID} style={{ gap: 8 }}>
      <View style={{ flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <AppText variant="heSmall" color="textSecondary" accessibilityRole="header" style={{ fontFamily: 'Heebo_800ExtraBold' }}>
          {p.heading}
        </AppText>
        {p.words.length > room ? (
          <Pressable testID="complete-all-words" accessibilityRole="button" onPress={() => setAll(!all)} hitSlop={8}>
            <AppText variant="heSmall" style={{ fontFamily: 'Heebo_700Bold', color: theme.colors.primary }}>
              {all ? 'פחות' : `כל ${p.words.length} המילים`}
            </AppText>
          </Pressable>
        ) : null}
      </View>
      <Rows rows={rows} fill={p.fill} audible={enabled} />
    </View>
  );
}

/** "שווה עוד מבט": the items answered wrong at least once in the lesson (ADR 0016 §3), as rows like the ones above. */
function WorthALook({ items, gender, showTranslit, fill }: { items: readonly LexiconItem[]; gender: Gender; showTranslit: boolean; fill: string }) {
  const { play, enabled } = useArabicAudio();
  if (items.length === 0) return null;
  const rows: Row[] = items.map((w) => {
    const t = resolveGender(w.text, gender);
    return { key: w.id, testID: `worth-${w.id}`, audioTestID: `worth-audio-${w.id}`, ar: t.ar, sub: subLine(showTranslit ? t.heTranslit : undefined, w.he.join(' / ')), onPlay: () => play(w.id) };
  });
  return (
    <View testID="complete-worth-a-look" style={{ gap: 8 }}>
      <AppText variant="heSmall" color="textSecondary" accessibilityRole="header" style={{ fontFamily: 'Heebo_800ExtraBold', textAlign: textAlignStart }}>
        שווה עוד מבט
      </AppText>
      <Rows rows={rows} fill={fill} audible={enabled} />
    </View>
  );
}

type Row = { key: string; testID: string; audioTestID: string; ar: string; sub: string; onPlay: () => void };

/** The transliteration (by the setting) and the meaning, on one line under the Arabic. */
function subLine(translit: string | undefined, meaning: string | undefined): string {
  return [translit, meaning].filter(Boolean).join(' · ');
}

/** One card of rows: the Arabic, the line under it, and a play disc; hairlines between the rows. */
function Rows({ rows, fill, audible }: { rows: readonly Row[]; fill: string; audible: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const scale = useAppStore((s) => s.prefs.arabicScale);
  return (
    <View style={{ backgroundColor: fill, borderRadius: CARD_RADIUS }}>
      {rows.map((r, i) => (
        <View
          key={r.key}
          testID={r.testID}
          style={{
            flexDirection: rowFromRight,
            alignItems: 'center',
            gap: 12,
            paddingVertical: 10,
            paddingHorizontal: 16,
            borderBottomWidth: i < rows.length - 1 ? 1 : 0,
            borderBottomColor: c.border,
          }}
        >
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text
              accessibilityLanguage="ar"
              style={{ fontFamily: fonts.fontAr[500], fontSize: type.arS.fontSize * scale, lineHeight: Math.round(type.arS.lineHeight * scale), color: c.text, writingDirection: 'rtl', textAlign: textAlignStart }}
            >
              {r.ar}
            </Text>
            {/* AppText: a meaning or a situation may quote Arabic as {ar:…} (a learner's report, 2026-12-13: the markup showed raw). */}
            {r.sub ? (
              <AppText variant="heSmall" color="textSecondary" style={{ textAlign: textAlignStart }}>
                {r.sub}
              </AppText>
            ) : null}
          </View>
          <Pressable
            testID={r.audioTestID}
            accessibilityRole="button"
            accessibilityLabel="השמעה"
            disabled={!audible}
            onPress={r.onPlay}
            hitSlop={6}
            style={({ pressed }) => ({
              width: 36,
              height: 36,
              borderRadius: 18,
              alignItems: 'center',
              justifyContent: 'center',
              backgroundColor: c.primarySoft,
              opacity: !audible ? 0.5 : pressed ? 0.7 : 1,
            })}
          >
            <Icon name="play" size={14} color="onPrimarySoft" fill={c.onPrimarySoft} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
