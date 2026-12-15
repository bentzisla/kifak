import { dailyGoalProgress, resolveGender, type ChallengeMode, type LineCefrLevel, type SayableSentence, type SessionSummary, type TestOutOffer } from '@app/core';
import type { Gender, LexiconItem } from '@app/content-schema';
import { Image } from 'expo-image';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View, type LayoutRectangle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle } from 'react-native-svg';

import { getLesson, lexicon, useAppStore, type SessionOutcome } from '@/data';
import { useArabicAudio } from '@/features/audio';
import { characterImages } from '@/features/characters/art';
import { useContinueAction } from '@/features/learn/ContinuePath';
import { LESSON_MINUTES } from '@/features/learn/continueHero';
import { WeekStrip } from '@/features/learn/WeekRow';
import { LevelUpChips, TestOutOfferCard } from '@/features/lesson/components/CompleteParts';
import { rowFromRight, textAlignStart } from '@/features/lesson/components/layout';
import { mkRadius, mkLine, mkFont, AppText, fonts, mk, useReduceMotion, useTheme } from '@/ui';

import { AccuracySheet } from './AccuracySheet';
import { Celebration } from './Celebration';
import { AccuracyBandLine, WordPairRow, WorthAnotherLook } from './RecapBlocks';
import { UnitMilestone } from './UnitMilestone';

/*
 * The end of a path lesson, transcribed from the 2026-11 mockup's "מסך 7 · סוף שיעור" and its two follow-up cards
 * (docs/plans/2026-11-redesign.md, screen 7): the whole screen in the unit's colour, three cards like stories that the
 * learner moves through with "הבא".
 *   1. What you can say now: Samira celebrating, the new phrases with their audio, the daily-goal ring and the accuracy
 *      (a tap explains it).
 *   2. Your week: XP and streak, the week strip, the words that got stronger, the level-ups and what is worth another look.
 *   3. What's next: the next lesson, the jump-ahead offer, the unit milestone, the sentence to say and the new words.
 * Nothing the old screen showed is gone; each card holds one thing. "סיום" (`complete-continue`) is on the last card.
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
  onFinish: () => void;
};

const CARDS = 3;

export function LessonStories(p: Props) {
  const s = useStoryStyles();
  const { WHITE } = s;
  const { theme } = useTheme();
  const c = theme.colors;
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const [page, setPage] = useState(0);
  const [accOpen, setAccOpen] = useState(false);
  const last = page === CARDS - 1;

  // The next path lesson, after this one moved the path on (card 3): Continue's next lesson, or an extension lesson of a
  // level the learner put in the path (ADR 0036 §6), which is played off the path's steps.
  const next = useContinueAction();
  const path = useAppStore((s) => s.path);
  const nextLesson = (next.kind === 'lesson' || next.kind === 'extra') && next.lessonId !== p.lessonId ? getLesson(next.lessonId) : undefined;
  const nextStep = next.kind === 'extra' ? -1 : path.nextIndex;

  const go = (fn: () => void) => () => {
    if (p.armed) fn();
  };
  const primary = !last
    ? { label: 'הבא', testID: 'complete-next', onPress: () => setPage(page + 1) }
    : p.nextCatchUp && !p.offerSave
      ? { label: 'לשיעור ההשלמה הבא', testID: 'complete-next-catch-up', onPress: () => router.replace({ pathname: '/lesson/[id]', params: { id: p.nextCatchUp!.lessonId, step: String(p.nextCatchUp!.index) } }) }
      : nextLesson && !p.offerSave && !p.levelEnd
        ? { label: 'לשיעור הבא', testID: 'complete-next-lesson', onPress: () => router.replace({ pathname: '/lesson/[id]', params: { id: nextLesson.id, step: String(nextStep) } }) }
        : { label: 'סיום', testID: 'complete-continue', onPress: p.onFinish };
  const secondary = last && primary.testID !== 'complete-continue' ? (primary.testID === 'complete-next-lesson' ? 'חזרה למסך היום' : 'סיום') : null;

  return (
    <View testID="complete-hero" style={{ flex: 1, backgroundColor: c.primaryFill, paddingTop: insets.top + mk(6) }}>
      <StatusBar style="light" />
      {/* The mockup's `.stories`: one bar per card, white up to the one on screen; a tap on a bar goes back to it. */}
      <View style={{ flexDirection: rowFromRight, gap: mk(4), paddingHorizontal: mk(16), paddingTop: mk(2) }}>
        {Array.from({ length: CARDS }, (_, i) => (
          <Pressable
            key={i}
            testID={`complete-story-${i + 1}`}
            accessibilityRole="button"
            accessibilityLabel={`כרטיס ${i + 1} מתוך ${CARDS}`}
            accessibilityState={{ selected: i === page }}
            onPress={() => setPage(i)}
            hitSlop={{ top: 12, bottom: 12 }}
            style={{ flex: 1, height: mk(3), borderRadius: mkRadius(2), backgroundColor: i <= page ? WHITE : 'rgba(255,255,255,0.3)' }}
          />
        ))}
      </View>
      <ScrollView key={page} style={{ flex: 1 }} contentContainerStyle={{ paddingHorizontal: mk(14), paddingBottom: mk(16) }} showsVerticalScrollIndicator={false}>
        {page === 0 ? <CanSayCard {...p} onAccuracy={() => setAccOpen(true)} /> : page === 1 ? <WeekCard {...p} /> : <NextCard {...p} nextLesson={p.levelEnd ? undefined : nextLesson} nextExtra={next.kind === 'extra'} />}
      </ScrollView>
      <Animated.View testID="complete-footer" style={{ opacity: p.fade, paddingHorizontal: mk(16), paddingTop: mk(8), paddingBottom: Math.max(mk(16), insets.bottom + mk(6)), gap: mk(8) }}>
        <Pressable
          testID={primary.testID}
          accessibilityRole="button"
          accessibilityState={{ disabled: !p.armed }}
          onPress={go(primary.onPress)}
          style={({ pressed }) => ({ height: mk(46), borderRadius: mkRadius(23), backgroundColor: WHITE, alignItems: 'center', justifyContent: 'center', transform: [{ scale: pressed ? 0.97 : 1 }] })}
        >
          <Text style={[s.btn, { color: c.primaryFill }]}>{primary.label}</Text>
        </Pressable>
        {secondary ? (
          <Pressable testID="complete-continue" accessibilityRole="button" onPress={go(p.onFinish)} hitSlop={8} style={{ alignItems: 'center', paddingVertical: mk(4) }}>
            <Text style={[s.link, { color: WHITE }]}>{secondary}</Text>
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
    </View>
  );
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * The mockup's lesson-end motion ("טבעת, ספירה עולה", up to 1.2 s): one 0→1 value the ring and the count-up share, and the
 * character's pop (450 ms). Under reduce motion everything starts at its end.
 */
function useEndMotion() {
  const reduce = useReduceMotion();
  const t = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const pop = useRef(new Animated.Value(reduce ? 1 : 0)).current;
  const [k, setK] = useState(reduce ? 1 : 0);
  useEffect(() => {
    if (reduce) {
      t.setValue(1);
      pop.setValue(1);
      setK(1);
      return;
    }
    const id = t.addListener(({ value }) => setK(value));
    const a = Animated.parallel([
      Animated.spring(pop, { toValue: 1, speed: 14, bounciness: 10, useNativeDriver: true }),
      Animated.timing(t, { toValue: 1, duration: 1200, delay: 250, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
    ]);
    a.start();
    return () => {
      a.stop();
      t.removeListener(id);
    };
  }, [reduce, t, pop]);
  return { t, pop, k };
}

/** Card 1: Samira, "עכשיו אתה יכול להגיד", the phrases, and the quiet row of the goal ring and the accuracy. */
function CanSayCard(p: Props & { onAccuracy: () => void }) {
  const s = useStoryStyles();
  const art = characterImages('samira', 'celebrate');
  // The sentence the lesson's last speaking exercise had the learner say (ADR 0016 §3) leads, then the new words: three lines.
  const sayAr = p.sayable?.text.ar.trim();
  const sayable = p.sayable && !p.words.some((w) => resolveGender(w.text, p.gender).ar.trim() === sayAr) ? p.sayable : null;
  const canSay = p.words.slice(0, sayable ? 2 : 3);
  const goal = dailyGoalProgress(p.todayXp, p.goalXp);
  const R = mk(16);
  const circ = 2 * Math.PI * R;
  const ring = mk(40);
  const { t, pop, k } = useEndMotion();
  const fill = goal.reached ? 1 : Math.max(0.02, goal.fraction);
  return (
    <View>
      {art ? (
        <Animated.View style={{ alignSelf: 'center', marginTop: mk(6), opacity: pop, transform: [{ translateY: pop.interpolate({ inputRange: [0, 1], outputRange: [mk(18), 0] }) }, { scale: pop.interpolate({ inputRange: [0, 1], outputRange: [0.7, 1] }) }] }}>
          <Image testID="complete-character" source={art.full} contentFit="contain" contentPosition="bottom" accessible={false} style={{ height: mk(150), width: mk(170) }} />
        </Animated.View>
      ) : null}
      <Text style={s.h5} accessibilityRole="header">
        {canSay.length > 0 || sayable ? (p.gender === 'f' ? 'עכשיו את יכולה להגיד' : 'עכשיו אתה יכול להגיד') : p.title}
      </Text>
      {canSay.length > 0 || sayable ? (
        <View testID="complete-can-say" style={{ marginTop: mk(12), gap: mk(7) }}>
          {sayable ? <SayableLine sentence={sayable} showTranslit={p.showTranslit} /> : null}
          {canSay.map((w) => (
            <CanSay key={w.id} item={w} gender={p.gender} showTranslit={p.showTranslit} />
          ))}
        </View>
      ) : null}
      <View style={{ flexDirection: rowFromRight, justifyContent: 'center', alignItems: 'center', gap: mk(14), marginTop: mk(12) }}>
        <Svg width={ring} height={ring} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Circle cx={ring / 2} cy={ring / 2} r={R} fill="none" stroke="rgba(255,255,255,0.25)" strokeWidth={mk(4)} />
          <AnimatedCircle
            cx={ring / 2}
            cy={ring / 2}
            r={R}
            fill="none"
            stroke="#FFE15A"
            strokeWidth={mk(4)}
            strokeLinecap="round"
            strokeDasharray={circ}
            strokeDashoffset={t.interpolate({ inputRange: [0, 1], outputRange: [circ, circ * (1 - fill)] })}
            transform={`rotate(-90 ${ring / 2} ${ring / 2})`}
          />
        </Svg>
        <View testID="complete-goal" style={{ alignItems: 'center' }}>
          <Text style={s.qb}>{goal.reached ? 'היעד הושג' : `עוד ${goal.left} XP ליעד`}</Text>
          <Text style={s.q}>{`${Math.round(Math.min(goal.done, goal.goal) * k)}/${goal.goal} XP היום`}</Text>
        </View>
        {/* A tap on the percentage explains it (the mockup's "למה לא 100%"). */}
        <Pressable testID="complete-accuracy-open" accessibilityRole="button" accessibilityLabel={`דיוק ${p.pct}%. הסבר`} onPress={p.onAccuracy} style={{ alignItems: 'center' }}>
          <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: mk(4), backgroundColor: 'rgba(255,255,255,0.18)', borderRadius: mkRadius(14), paddingHorizontal: mk(10), paddingVertical: mk(3) }}>
            <Text testID="complete-accuracy" style={[s.qb, { writingDirection: 'ltr' }]}>{`${Math.round(p.pct * k)}%`}</Text>
            <Text style={[s.qb, { fontSize: mkFont(15) }]}>‹</Text>
          </View>
          <Text style={s.q}>דיוק</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** One phrase on card 1 (the mockup's `.can div`): the Arabic, its transliteration and meaning, and a play disc. */
function CanSay({ item, gender, showTranslit }: { item: LexiconItem; gender: Gender; showTranslit: boolean }) {
  const { play, enabled } = useArabicAudio();
  const t = resolveGender(item.text, gender);
  return (
    <CanLine
      testID={`can-say-${item.id}`}
      audioTestID={`can-say-audio-${item.id}`}
      ar={t.ar}
      sub={[showTranslit ? t.heTranslit : undefined, item.he.join(' / ')].filter(Boolean).join(' · ')}
      disabled={!enabled}
      onPlay={() => play(item.id)}
    />
  );
}

/** The lesson's sentence to say, as the first line of card 1. */
function SayableLine({ sentence, showTranslit }: { sentence: SayableSentence; showTranslit: boolean }) {
  const { play, enabled } = useArabicAudio();
  const meaning = sentence.he ?? (sentence.situationHe ? `המצב: ${sentence.situationHe}` : undefined);
  return (
    <CanLine
      testID="complete-sayable"
      audioTestID="complete-sayable-audio"
      ar={sentence.text.ar}
      sub={[showTranslit ? sentence.text.heTranslit : undefined, meaning].filter(Boolean).join(' · ')}
      disabled={!enabled}
      onPlay={() => play(sentence.source)}
    />
  );
}

function CanLine({ testID, audioTestID, ar, sub, disabled, onPlay }: { testID: string; audioTestID: string; ar: string; sub: string; disabled: boolean; onPlay: () => void }) {
  const s = useStoryStyles();
  const { WHITE } = s;
  const scale = useAppStore((st) => st.prefs.arabicScale);
  return (
    <View testID={testID} style={{ flexDirection: rowFromRight, alignItems: 'center', gap: mk(10), backgroundColor: 'rgba(255,255,255,0.13)', borderRadius: mkRadius(16), paddingVertical: mk(6), paddingHorizontal: mk(12) }}>
      <View style={{ flex: 1 }}>
        <Text accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(19) * scale, lineHeight: mkLine(28.5) * scale, color: WHITE, writingDirection: 'rtl', textAlign: textAlignStart }}>
          {ar}
        </Text>
        {/* AppText: a meaning or a situation may quote Arabic as {ar:…} (a learner's report, 2026-12-13: the markup showed raw). */}
        {sub ? <AppText style={[s.small, { textAlign: textAlignStart }]}>{sub}</AppText> : null}
      </View>
      <PlayDisc testID={audioTestID} disabled={disabled} onPress={onPlay} />
    </View>
  );
}

function PlayDisc({ testID, disabled, onPress }: { testID: string; disabled: boolean; onPress: () => void }) {
  const s = useStoryStyles();
  const { WHITE } = s;
  const d = mk(30);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel="השמעה"
      disabled={disabled}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ width: d, height: d, borderRadius: d / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(255,255,255,0.22)', opacity: disabled ? 0.5 : pressed ? 0.7 : 1 })}
    >
      <View style={{ width: 0, height: 0, marginLeft: mk(2), borderTopWidth: mk(5), borderBottomWidth: mk(5), borderLeftWidth: mk(8), borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: WHITE }} />
    </Pressable>
  );
}

/** Card 2: XP and streak in two boxes, the week, then on paper what got stronger and what is worth another look. */
function WeekCard(p: Props) {
  const s = useStoryStyles();
  const ink = usePaperInk();
  const [xpBox, setXpBox] = useState<LayoutRectangle | null>(null);
  const longestRun = p.summary.longestCorrectRun ?? 0;
  return (
    <View style={{ position: 'relative' }}>
      {/* The lesson's verdict is the heading; "השבוע שלך" under it names the week's dots. Under a "השבוע שלך" heading, "מושלם!"
          after the first day read as a verdict on the week (UX audit 2026-11-21). */}
      <Text style={[s.h5, { marginTop: mk(22) }]} accessibilityRole="header">
        {p.title}
      </Text>
      <Text style={[s.q, { textAlign: 'center', marginTop: mk(2) }]}>השבוע שלך</Text>
      <View style={{ flexDirection: rowFromRight, gap: mk(8), marginTop: mk(14), marginBottom: mk(8) }}>
        <View onLayout={(e) => setXpBox(e.nativeEvent.layout)} style={s.big}>
          {/* LRM keeps the plus sign on the left of the digits in RTL ("+15", not "15+"). */}
          <Text testID="complete-xp" accessibilityLabel={`${p.xp} XP`} style={s.bigB}>{`‎+${p.shownXp}`}</Text>
          <Text style={s.bigL}>XP</Text>
        </View>
        <View style={s.big}>
          <Text testID="complete-streak" style={s.bigB}>{String(p.streak)}</Text>
          <Text style={s.bigL}>{p.streak === 1 ? 'יום ברצף' : 'ימים ברצף'}</Text>
        </View>
      </View>
      <View style={{ marginTop: mk(6) }}>
        <WeekStrip onFill />
      </View>
      {longestRun >= 3 ? (
        <Text testID="complete-correct-run" style={[s.q, { textAlign: 'center', marginTop: mk(10) }]}>
          {`${longestRun} תשובות נכונות ברצף`}
        </Text>
      ) : null}
      <Paper>
        {p.outcome ? (
          <View>
            <Text style={[s.paperB, ink]}>התחזקו היום</Text>
            <Text testID="complete-strengthened" style={[s.paperT, ink]}>{p.outcome.strengthened === 1 ? 'מילה אחת' : `${p.outcome.strengthened} מילים`}</Text>
          </View>
        ) : null}
        <AccuracyBandLine accuracy={p.summary.accuracy} mode={p.challengeMode} />
        {p.outcome ? <LevelUpChips changes={p.outcome.levelChanges} /> : null}
        <WorthAnotherLook items={p.worthALook} showTranslit={p.showTranslit} />
      </Paper>
      {p.celebrate ? <Celebration origin={xpBox ? { x: xpBox.x + xpBox.width / 2, y: xpBox.y + xpBox.height / 2 } : null} /> : null}
    </View>
  );
}

/** Card 3: the next lesson on paper, the jump-ahead offer, the unit milestone, the sentence to say and the new words. */
function NextCard(p: Props & { nextLesson: ReturnType<typeof getLesson>; nextExtra: boolean }) {
  const s = useStoryStyles();
  const ink = usePaperInk();
  const gender = p.gender;
  const l = p.nextLesson;
  const arabic = (l?.newItems ?? [])
    .filter((id) => !id.startsWith('g.') && lexicon[id])
    .slice(0, 3)
    .map((id) => resolveGender(lexicon[id]!.text, gender).ar)
    .join(' · ');
  return (
    <View>
      <Text style={[s.h5, { marginTop: mk(22) }]} accessibilityRole="header">
        מה הבא
      </Text>
      {l ? (
        <Paper testID="complete-next-up" style={{ marginTop: mk(16), gap: mk(4) }}>
          <Text style={[s.paperT, ink]}>{`${p.nextExtra ? 'מילים נוספות' : 'השיעור הבא'} · ${LESSON_MINUTES} דק׳`}</Text>
          <Text style={[s.paperB, ink, { fontSize: mkFont(17), lineHeight: mkLine(24) }]}>{l.titleHe ?? ''}</Text>
          {arabic ? <PaperArabic text={arabic} /> : null}
        </Paper>
      ) : null}
      {p.offer ? (
        <View style={{ marginTop: mk(8) }}>
          <TestOutOfferCard offer={p.offer} armed={p.armed} />
        </View>
      ) : null}
      <UnitMilestoneOnPaper lessonId={p.lessonId} stepIndex={p.stepIndex} showTranslit={p.showTranslit} />
      {p.words.length > 3 ? (
        <Paper>
          <Text style={[s.paperB, ink]} accessibilityRole="header">{`המילים שלמדת עכשיו (${p.words.length})`}</Text>
          {p.words.map((w) => (
            <WordPairRow key={w.id} he={w.he.join(' / ')} item={w} tier="T3" gender={gender} />
          ))}
        </Paper>
      ) : null}
    </View>
  );
}

/** The unit milestone renders nothing unless this step finished the unit; on paper only when it does. */
function UnitMilestoneOnPaper(props: { lessonId: string; stepIndex: number; showTranslit: boolean }) {
  return (
    <View style={{ marginTop: mk(8) }}>
      <UnitMilestone {...props} />
    </View>
  );
}

function PaperArabic({ text }: { text: string }) {
  const { theme } = useTheme();
  return (
    <Text accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mkFont(19), lineHeight: mkLine(28.5), color: theme.colors.text, writingDirection: 'rtl', textAlign: textAlignStart }}>
      {text}
    </Text>
  );
}

function usePaperInk() {
  const { theme } = useTheme();
  return { color: theme.colors.text };
}

/** The mockup's `.gwhite`: a sheet of paper on the unit's colour. */
function Paper({ children, testID, style }: { children: ReactNode; testID?: string; style?: object }) {
  const { theme } = useTheme();
  return (
    <View testID={testID} style={[{ marginTop: mk(10), borderRadius: mkRadius(20), backgroundColor: theme.colors.bg, paddingVertical: mk(12), paddingHorizontal: mk(14), gap: mk(10) }, style]}>
      {children}
    </View>
  );
}

/** The story styles, in the fill's own light colour (`onPrimaryFill`: white in light, near-white in dark). */
function useStoryStyles() {
  const { theme } = useTheme();
  const WHITE = theme.colors.onPrimaryFill;
  return useMemo(() => ({ WHITE, ...makeStyles(WHITE) }), [WHITE]);
}

const makeStyles = (WHITE: string) => StyleSheet.create({
  h5: { fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(22), lineHeight: mkLine(30), letterSpacing: -0.4, color: WHITE, textAlign: 'center' },
  small: { fontFamily: 'Heebo_500Medium', fontSize: mkFont(11), lineHeight: mkLine(15), color: WHITE, opacity: 0.88, writingDirection: 'rtl' },
  q: { fontFamily: 'Heebo_700Bold', fontSize: mkFont(11.5), lineHeight: mkLine(16), color: WHITE, opacity: 0.95, textAlign: 'center' },
  qb: { fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(15), lineHeight: mkLine(20), color: WHITE, textAlign: 'center', fontVariant: ['tabular-nums'] },
  big: { flex: 1, backgroundColor: 'rgba(255,255,255,0.14)', borderRadius: mkRadius(18), padding: mk(10), alignItems: 'center' },
  bigB: { fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(28), lineHeight: mkLine(36), color: WHITE, fontVariant: ['tabular-nums'] },
  bigL: { fontFamily: 'Heebo_700Bold', fontSize: mkFont(11.5), lineHeight: mkLine(16), color: WHITE },
  paperB: { fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(13), lineHeight: mkLine(19), textAlign: textAlignStart, writingDirection: 'rtl' },
  paperT: { fontFamily: 'Heebo_500Medium', fontSize: mkFont(11.5), lineHeight: mkLine(17), textAlign: textAlignStart, writingDirection: 'rtl', opacity: 0.75 },
  btn: { fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(15) },
  link: { fontFamily: 'Heebo_800ExtraBold', fontSize: mkFont(13) },
});
