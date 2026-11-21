import { doneReviewSteps, isReadingUnitId, lessonNameHe, resolveGender, stepIdOf, stepOpens, stepStatus, type PathStep, type StepStatus } from '@app/core';
import { Image } from 'expo-image';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { course, finishedSectionId, getLesson, getUnit, lexicon, reviewStepState, sectionRefreshState, useAppStore, contentDownloadsEnabled, openCatchUpLessons } from '@/data';
import { AccentProvider, AppText, Card, Icon, Screen, accentForUnit, accents, elevation, fonts, surfaceShadow, mk, useNow, useTheme } from '@/ui';
import { endEdge, endPadding, rowFromRight, startEdge, textAlignStart } from '@/features/lesson/components/layout';
import { getQueuedReasonShort } from '@/features/storage/labels';

import { AccountNotice } from '@/features/account/AccountNotice';
import { SyncHint } from '@/features/account/SyncHint';
import { NudgeCard } from '@/features/friends/NudgeCard';
import { MoreToPractice, ReviewCard } from '@/features/practice/PracticeParts';
import { TipBody } from '@/features/lesson/components/TipBody';
import { UpdatePrompt } from '@/features/update/UpdatePrompt';
import { characterImages } from '@/features/characters/art';
import { canDoShort } from './canDo';
import { coverWord } from './coverWord';
import { LESSON_MINUTES } from './continueHero';
import { unitPose, useUnitHost } from './useUnitHost';
import { ResumeCard, useResumeOffer } from './ResumeCard';
import { DeepCard } from '@/features/deep/DeepCard';
import { ContinuePath, unitIdOf, unitLabelHe, useContinueAction, useReviewFirst } from './ContinuePath';
import { WeekStrip } from './WeekRow';
import { WhatsNew } from './WhatsNew';

type Item = { step: PathStep; index: number };

const stepUnitId = (step: PathStep) => (step.kind === 'lesson' ? step.lessonId.split('.')[0]! : step.unitId);

function useOpenLesson() {
  const router = useRouter();
  return (lessonId: string, stepIndex: number) =>
    router.push({ pathname: '/lesson/[id]', params: { id: lessonId, step: String(stepIndex) } });
}

function useOpenCheckpoint() {
  const router = useRouter();
  return (unitId: string) => router.push({ pathname: '/checkpoint/[unitId]', params: { unitId } });
}

/** A part of the course as the mockup's path names it: "חלק 0 · מסלול הקריאה", "A1 · השיחה הראשונה". */
function sectionName(section: { id: number; titleHe: string; cefr?: string }): string {
  return section.id === 0 ? `חלק 0 · ${section.titleHe}` : section.cefr ? `${section.cefr.split('→').pop()!.trim()} · ${section.titleHe}` : section.titleHe;
}

function SectionBanner({
  section,
  doneUnits,
  fraction,
}: {
  section: { id: number; titleHe: string; cefr?: string; units: { id: string }[] };
  doneUnits: number;
  fraction: number;
}) {
  const { theme, colorScheme } = useTheme();
  const total = section.units.length;
  const soon = total === 0;
  const name = sectionName(section);
  const count = soon ? 'היחידות יתפרסמו בהמשך' : doneUnits > 0 ? `${doneUnits} מתוך ${total} יחידות` : `${total} יחידות`;
  // The mockup's path: each part of the course is a small chip ("A1 · השיחה הראשונה"), not a heading with a progress bar.
  return (
    <View
      testID={`section-header-${section.id}`}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${name}, ${count}, ${Math.round(fraction * 100)}%`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3, flexWrap: 'wrap' }}
    >
      <View style={{ borderRadius: 999, paddingHorizontal: mk(10), paddingVertical: mk(3), backgroundColor: colorScheme === 'dark' ? theme.colors.surface : theme.colors.bgSunken }}>
        <AppText variant="heSmall" style={{ fontFamily: 'Heebo_800ExtraBold', fontSize: mk(11), lineHeight: mk(16) }}>
          {name}
        </AppText>
      </View>
      <AppText variant="heCaption" color="textTertiary" style={{ fontSize: mk(11), lineHeight: mk(16) }}>
        {count}
      </AppText>
    </View>
  );
}

type UnitState = 'done' | 'current' | 'locked' | 'soon';

/** "What you will know" shows at most this many lines, each with one example. */
const CAN_DO_SHOWN = 3;

/** A culture note of the unit: only its title until it is tapped. */
function CultureNote({ title, body, testID }: { title: string; body: string; testID: string }) {
  const { theme } = useTheme();
  const [open, setOpen] = useState(false);
  return (
    <View testID={testID} style={{ gap: theme.space.s2 }}>
      <Pressable
        onPress={() => setOpen((v) => !v)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2, minHeight: 44 }}
      >
        <AppText variant="heSmall" color="textSecondary" style={{ flex: 1 }}>{title}</AppText>
        <View style={{ transform: [{ rotate: open ? '180deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={16} color="textSecondary" />
        </View>
      </Pressable>
      {open ? <TipBody text={body} /> : null}
    </View>
  );
}

/** "בוקר טוב" / "צהריים טובים" / "ערב טוב" / "לילה טוב" by the hour, with the learner's name when there is one. */
export function greetingHe(hour: number, name?: string | null): string {
  const part = hour >= 5 && hour < 12 ? 'בוקר טוב' : hour >= 12 && hour < 17 ? 'צהריים טובים' : hour >= 17 && hour < 22 ? 'ערב טוב' : 'לילה טוב';
  const n = name?.trim();
  return n ? `${part}, ${n}` : part;
}

/** The top of Today: a greeting and the streak as a small chip, the same number as Profile's "ימים ברצף". */
function TodayHeader() {
  const { theme } = useTheme();
  const streak = useAppStore((s) => s.displayedStreak());
  const name = useAppStore((s) => s.prefs.name);
  const now = useNow(60_000);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.s4 }}>
      <AppText variant="heH1" accessibilityRole="header" testID="today-greeting" style={{ flex: 1, fontFamily: 'Heebo_900Black', fontSize: mk(22), lineHeight: mk(30), letterSpacing: -0.4 }}>
        {greetingHe(new Date(now).getHours(), name)}
      </AppText>
      <SyncHint />
      <View testID="learn-streak" accessible accessibilityLabel={`רצף: ${streak} ימים`} style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s1, minHeight: 36 }}>
        <Icon name="flame" size={mk(15)} color="streak" />
        <AppText variant="heBodyStrong" color="text" maxFontSizeMultiplier={1.4} style={{ fontVariant: ['tabular-nums'], fontFamily: 'Heebo_800ExtraBold', fontSize: mk(13), lineHeight: mk(18) }}>
          {streak === 1 ? 'יום אחד' : `${streak} ימים`}
        </AppText>
      </View>
    </View>
  );
}

/**
 * A floating button that scrolls to a row out of view, its arrow pointing to where the row is (Ben, 2026-10-24). With no
 * direction it leads back from another part of the course, and shows a target instead of an arrow (Ben, 2026-11-07).
 */
function JumpPill({ label, direction, onPress, testID }: { label: string; direction?: 'up' | 'down'; onPress: () => void; testID: string }) {
  const { theme, colorScheme } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={direction ? `${label}, ${direction === 'up' ? 'למעלה' : 'למטה'}` : label}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s2,
        minHeight: 44,
        paddingHorizontal: theme.space.s5,
        borderRadius: theme.radius.pill,
        backgroundColor: theme.colors.primaryFill,
        opacity: pressed ? 0.85 : 1,
        ...surfaceShadow(elevation.shadowMd, colorScheme),
      })}
    >
      {direction ? (
        <View style={{ transform: [{ rotate: direction === 'up' ? '180deg' : '0deg' }] }}>
          <Icon name="chevronDown" size={18} color="onPrimaryFill" />
        </View>
      ) : (
        <Icon name="target" size={18} color="onPrimaryFill" />
      )}
      <AppText variant="heBodyStrong" color="onPrimaryFill" maxFontSizeMultiplier={1.4}>
        {label}
      </AppText>
    </Pressable>
  );
}

/**
 * The disc in front of a lesson or checkpoint row: a filled check when done, an outlined ring now, a sunken lock later,
 * and an outlined sparkle for a catch-up lesson behind the learner (ADR 0023: new, never done).
 */
function StepNode({ kind, status }: { kind: 'lesson' | 'checkpoint'; status: StepStatus }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const done = status === 'done';
  const current = status === 'current';
  return (
    <View
      style={{
        width: mk(30),
        height: mk(30),
        borderRadius: mk(15),
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: done || current ? c.primaryFill : c.bg,
        borderWidth: done || current ? 0 : 2,
        borderColor: c.border,
        // The current step wears a soft halo of the unit's colour (docs/plans/2026-11-redesign.md, screen 2).
        ...(current ? { outlineWidth: mk(5), outlineColor: c.primarySoft, outlineStyle: 'solid' as const } : {}),
      }}
    >
      {current ? (
        // The mockup's `.dot.cur::after`: a solid white triangle.
        <View style={{ width: 0, height: 0, marginLeft: mk(2), borderTopWidth: mk(5), borderBottomWidth: mk(5), borderLeftWidth: mk(8), borderTopColor: 'transparent', borderBottomColor: 'transparent', borderLeftColor: c.onPrimaryFill }} />
      ) : done || status === 'new' || kind === 'checkpoint' ? (
        <Icon
          name={done ? 'check' : status === 'new' ? 'sparkles' : 'flag'}
          size={done ? mk(13) : mk(12)}
          color={done ? 'onPrimaryFill' : 'textTertiary'}
          strokeWidth={done ? 3 : 2.25}
        />
      ) : null}
    </View>
  );
}

/** What a tap on a locked path row says (gendered like the rest of the app). */
export const LOCKED_NOTE = '{סיים|סיימי} קודם את השיעור הנוכחי';
const LOCKED_HINT = 'נעול עד שיסתיים השיעור הנוכחי';

/** A reading lesson teaches no words: under its name go the first two whole words it reads (the mockup's "بيت · بنت"). */
function readingWords(lesson: ReturnType<typeof getLesson>): string[] {
  const out: string[] = [];
  for (const e of lesson?.exercises ?? []) {
    if (e.kind !== 'read_select' && e.kind !== 'type_translit') continue;
    const ar = typeof e.prompt === 'string' ? undefined : 'ar' in e.prompt && typeof e.prompt.ar === 'string' ? e.prompt.ar : undefined;
    const bare = ar?.replace(/[\u064B-\u065F\u0670\u0640]/g, '').trim();
    if (bare && Array.from(bare).length >= 3 && !bare.includes(' ') && !out.includes(bare)) out.push(bare);
    if (out.length === 2) break;
  }
  return out;
}

function PathRow({
  step,
  index,
  onOpen,
  onOpenCheckpoint,
  onLocked,
  anchorRef,
  catchUpRef,
}: {
  step: PathStep;
  index: number;
  onOpen: (lessonId: string, i: number) => void;
  onOpenCheckpoint: (unitId: string) => void;
  /** A tap on a row that is not open yet: the screen says why (nothing opens). */
  onLocked: () => void;
  anchorRef: RefObject<View | null>;
  /** Set on the row of the first catch-up lesson (ADR 0023), the target of the "לשיעור ההשלמה" button. */
  catchUpRef?: RefObject<View | null>;
}) {
  const { colorScheme, theme } = useTheme();
  const c = theme.colors;
  const status = useAppStore((s) => stepStatus(s.path, index));
  const best = useAppStore((s) => (step.kind === 'lesson' ? s.lessonProgress[step.lessonId]?.bestAccuracy : undefined));

  // ADR 0009 §3: while the section refresh is due, the current step opens it first, and the row says so.
  const first = useReviewFirst();
  const reviewFirst = first !== null && status === 'current';

  const isLesson = step.kind === 'lesson';
  const lessonId = isLesson ? step.lessonId : '';
  // A lesson's own name (`titleHe`); without one, its number (a story lesson: its type, ADR 0013).
  const lesson = isLesson ? getLesson(lessonId) : undefined;
  const title = isLesson ? lesson?.titleHe?.trim() || lessonNameHe(lessonId, lesson?.type) : 'נקודת ביקורת';
  const tappable = status !== 'locked';
  const gender = useAppStore((s) => s.prefs.addressGender);
  // What the lesson teaches, in Arabic, under its name: the path reads as a phrasebook (docs/plans/2026-11-redesign.md, screen 2).
  const arabic = status === 'locked' ? '' : lesson?.newItems.length ? lesson.newItems
    .filter((id) => !id.startsWith('g.') && lexicon[id])
    .slice(0, 3)
    .map((id) => resolveGender(lexicon[id]!.text, gender).ar)
    .join(' · ') : readingWords(lesson).join(' · ');
  const stateLabel =
    status === 'done'
      ? ''
      : status === 'new'
        ? 'שיעור השלמה · חדש'
        : status === 'current'
        ? reviewFirst
          ? first?.kind === 'review'
            ? 'קודם חזרה קצרה'
            : 'קודם רענון סוף החלק'
          : isLesson
            ? ''
            : 'סוף היחידה'
        : '';
  const testID = `lesson-row-${isLesson ? lessonId : `checkpoint-${step.kind === 'checkpoint' ? step.unitId : ''}`}`;

  return (
    <Pressable
      ref={status === 'current' ? anchorRef : catchUpRef}
      testID={testID}
      onPress={() => {
        if (!tappable) return onLocked();
        return step.kind === 'lesson' ? onOpen(step.lessonId, index) : onOpenCheckpoint(step.unitId);
      }}
      accessibilityRole="button"
      accessibilityHint={tappable ? undefined : LOCKED_HINT}
      style={{
        // The mockup's `.ls`: dot, name over its Arabic, and a trailing chip.
        flexDirection: 'row',
        alignItems: 'center',
        gap: mk(10),
        paddingHorizontal: mk(4),
        paddingVertical: mk(7),
        borderRadius: mk(18),
        backgroundColor: status === 'current' ? (colorScheme === 'dark' ? c.surface : c.bgSunken) : 'transparent',
      }}
    >
      <StepNode kind={isLesson ? 'lesson' : 'checkpoint'} status={status} />
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mk(13.5), lineHeight: mk(19), color: status === 'locked' ? c.textTertiary : c.text, textAlign: textAlignStart, writingDirection: 'rtl' }}>{title}</Text>
        {arabic ? (
          <Text numberOfLines={1} accessibilityLanguage="ar" style={{ fontFamily: fonts.fontAr[500], fontSize: mk(13), lineHeight: mk(22), color: c.textSecondary, writingDirection: 'rtl', textAlign: textAlignStart }}>
            {arabic}
          </Text>
        ) : null}
        {stateLabel ? <Text style={{ fontFamily: fonts.fontUi[600], fontSize: mk(11), lineHeight: mk(16), color: c.textSecondary, textAlign: textAlignStart, writingDirection: 'rtl' }}>{stateLabel}</Text> : null}
      </View>
      {status === 'current' && isLesson && !reviewFirst ? (
        <View style={{ backgroundColor: c.primaryFill, borderRadius: mk(12), paddingHorizontal: mk(10), paddingVertical: mk(4) }}>
          <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mk(11), lineHeight: mk(15), color: c.onPrimaryFill }}>{`${LESSON_MINUTES} דק׳`}</Text>
        </View>
      ) : status === 'done' && best !== undefined ? (
        // The best accuracy, kept small at the end of a finished lesson.
        <Text accessibilityLabel={`הושלם, דיוק ${Math.round(best * 100)}%`} style={{ fontFamily: fonts.fontUi[700], fontSize: mk(11), color: c.textTertiary }}>{`${Math.round(best * 100)}%`}</Text>
      ) : null}
    </Pressable>
  );
}

/** A review step inside a unit (ADR 0019 §2): due words, between two lessons, only while the review queue is heavy. */
function ReviewStepRow({ state, count, onOpen }: { state: 'current' | 'done'; count: number; onOpen: () => void }) {
  const { theme } = useTheme();
  const current = state === 'current';
  return (
    <Pressable
      testID={current ? 'review-step' : 'review-step-done'}
      disabled={!current}
      onPress={onOpen}
      accessibilityRole={current ? 'button' : undefined}
      accessibilityState={{ disabled: !current }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s4,
        minHeight: current ? 64 : 44,
        paddingHorizontal: theme.space.s4,
        paddingVertical: current ? theme.space.s3 : 0,
        borderRadius: theme.radius.lg,
        backgroundColor: current ? theme.colors.primarySoft : 'transparent',
      }}
    >
      <Icon name={current ? 'repeat' : 'checkCircle'} size={18} color={current ? 'primary' : 'success'} />
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong">חזרה</AppText>
        <AppText variant="heSmall" color="textSecondary">
          {current ? (count === 1 ? 'מילה אחת לרענון' : `${count} מילים לרענון`) : 'הושלם'}
        </AppText>
      </View>
    </Pressable>
  );
}

/** The refresh at the end of a section (ADR 0009 §3): words not used for a long time, before the next section opens. */
function SectionRefreshRow({ state, count, onOpen }: { state: 'locked' | 'current' | 'done'; count: number; onOpen: () => void }) {
  const { theme } = useTheme();
  const current = state === 'current';
  return (
    <Pressable
      testID="section-refresh"
      disabled={!current}
      onPress={onOpen}
      accessibilityRole={current ? 'button' : undefined}
      accessibilityState={{ disabled: !current }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s4,
        minHeight: 64,
        paddingHorizontal: theme.space.s5,
        paddingVertical: theme.space.s3,
        borderRadius: theme.radius.lg,
        borderWidth: current ? 0 : 1,
        borderColor: theme.colors.border,
        backgroundColor: current ? theme.colors.primarySoft : theme.colors.surface,
      }}
    >
      <Icon
        name={state === 'done' ? 'checkCircle' : state === 'current' ? 'repeat' : 'lock'}
        size={20}
        color={state === 'done' ? 'success' : current ? 'primary' : 'textTertiary'}
      />
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong" color={state === 'locked' ? 'textSecondary' : 'text'}>רענון סוף החלק</AppText>
        <AppText variant="heSmall" color="textSecondary">
          {current ? (count === 1 ? 'מילה אחת לרענון' : `${count} מילים לרענון`) : state === 'done' ? 'הושלם' : 'נפתח בסוף החלק'}
        </AppText>
      </View>
    </Pressable>
  );
}

/**
 * A unit's cover on the path (docs/plans/2026-11-redesign.md, screen 2): the unit's colour with its number and name on
 * the start side and a key word in Arabic on the other. A finished or locked unit folds to a slim band (a locked one
 * faded); the open unit is a tall cover with its host character behind a fade of its colour, so a title never sits on
 * the art (Ben, 2026-11-05).
 */
/** The mockup's `.cov small` and `.cov b`. */
const coverText = StyleSheet.create({
  small: { fontFamily: 'Heebo_700Bold', fontSize: mk(11), lineHeight: mk(16), opacity: 0.9, textAlign: 'auto', writingDirection: 'rtl' },
  b: { fontFamily: 'Heebo_700Bold', fontSize: mk(13), lineHeight: mk(18), textAlign: 'auto', writingDirection: 'rtl' },
});

function UnitCover({ unitId, label, title, state, big }: { unitId: string; label: string; title: string; state: UnitState; big: boolean }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const gender = useAppStore((s) => s.prefs.addressGender);
  const host = useUnitHost(big ? unitId : undefined);
  const art = host ? characterImages(host, unitPose(unitId)) : undefined;
  const itemWords = (getUnit(unitId)?.newItems ?? []).filter((id) => !id.startsWith('g.') && lexicon[id]).map((id) => resolveGender(lexicon[id]!.text, gender).ar);
  // A reading unit has no words of its own: its cover shows the letters it teaches, apart (the mockup's "ا ب ت").
  const letters = getUnit(unitId)?.newLetters;
  const keyWord = coverWord(itemWords) ?? (letters?.length ? letters.slice(0, 3).join(' ') : undefined);
  const fade = state === 'locked' ? 0.55 : 1;
  const arStyle = { fontFamily: fonts.fontAr[500], color: c.onPrimaryFill, writingDirection: 'rtl' as const };
  if (!big) {
    return (
      <View
        testID={`unit-cover-${unitId}`}
        style={{ minHeight: mk(52), borderRadius: mk(20), backgroundColor: c.primaryFill, opacity: fade, flexDirection: 'row', alignItems: 'center', paddingHorizontal: mk(14), gap: mk(10) }}
      >
        <View style={{ flex: 1, paddingVertical: mk(6) }}>
          <Text style={[coverText.small, { color: c.onPrimaryFill }]}>{label}</Text>
          <Text style={[coverText.b, { color: c.onPrimaryFill }]} numberOfLines={2}>{title}</Text>
        </View>
        {keyWord ? <Text accessibilityLanguage="ar" numberOfLines={1} style={[arStyle, { fontSize: mk(22), lineHeight: mk(36), maxWidth: '45%' }]}>{keyWord}</Text> : null}
      </View>
    );
  }
  return (
    <View testID={`unit-cover-${unitId}`} style={{ height: mk(128), borderRadius: mk(24), backgroundColor: c.primaryFill, overflow: 'hidden', opacity: fade }}>
      {art ? (
        <View style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Image source={art.full} contentFit="contain" contentPosition="bottom" style={{ position: 'absolute', bottom: mk(-26), [endEdge]: mk(-10), width: mk(112), height: mk(132) }} />
          {/* The fade of the unit's colour between the text and the figure. */}
          <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" preserveAspectRatio="none">
            <Defs>
              <LinearGradient id={`fade-${unitId}`} x1="1" y1="0" x2="0" y2="0">
                <Stop offset="0.4" stopColor={c.primaryFill} stopOpacity={1} />
                <Stop offset="0.66" stopColor={c.primaryFill} stopOpacity={0} />
              </LinearGradient>
            </Defs>
            <Rect x="0" y="0" width="100%" height="100%" fill={`url(#fade-${unitId})`} />
          </Svg>
        </View>
      ) : null}
      <View style={{ flex: 1, justifyContent: 'flex-end', paddingVertical: mk(12), paddingHorizontal: mk(14), [endPadding]: art ? mk(108) : mk(14) }}>
        <Text style={[coverText.small, { color: c.onPrimaryFill }]}>{label}</Text>
        <Text style={[coverText.b, { color: c.onPrimaryFill, fontSize: mk(18), lineHeight: mk(25) }]} numberOfLines={2}>{title}</Text>
        {keyWord ? <Text accessibilityLanguage="ar" numberOfLines={1} style={[arStyle, { fontSize: mk(34), lineHeight: mk(46), marginTop: mk(2), textAlign: textAlignStart }]}>{keyWord}</Text> : null}
      </View>
    </View>
  );
}

function UnitCard({
  unitId,
  label,
  title,
  items,
  state,
  doneCount,
  onOpen,
  onOpenCheckpoint,
  anchorRef,
  onReviewStep,
  onLocked,
  catchUp,
  catchUpRef,
}: {
  unitId: string;
  label: string;
  title: string;
  items: Item[];
  state: UnitState;
  doneCount: number;
  onOpen: (lessonId: string, i: number) => void;
  onOpenCheckpoint: (unitId: string) => void;
  onLocked: () => void;
  anchorRef: RefObject<View | null>;
  onReviewStep: () => void;
  /** The catch-up lessons that teach words (ADR 0023), in path order: a unit that holds one opens by default. */
  catchUp: readonly string[];
  catchUpRef: RefObject<View | null>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const unit = getUnit(unitId);
  // ADR 0019 §2: finished review steps stay on the path; the one that stands now is the current row.
  const steps = useAppStore((s) => s.steps);
  const sectionRefreshes = useAppStore((s) => s.sectionRefreshes);
  const doneReviews = useMemo(() => new Set(doneReviewSteps(steps, new Set(Object.keys(sectionRefreshes)))), [steps, sectionRefreshes]);
  const first = useReviewFirst();
  const standingAfter = first?.kind === 'review' ? first.stepId : undefined;
  // Mark only what does not simply work offline: a kept unit that is being fetched, waits, or is not on the device.
  const contentStatus = useAppStore((s) => s.contentStatus[unitId]);
  const kept = useAppStore((s) => s.contentKeep[unitId] !== undefined);
  // A unit with no lessons is "soon" only when the server has no pack for it either. One the app leaves to a download
  // (APP_BUNDLE=section1) and has not fetched yet shows its download state instead (Ben, 2026-11-04: finished units
  // read "בקרוב" on mobile data).
  const awaitingDownload =
    state === 'soon' &&
    contentDownloadsEnabled() &&
    contentStatus !== undefined &&
    contentStatus.state !== 'bundled' &&
    contentStatus.state !== 'downloaded' &&
    !(contentStatus.state === 'missing' && contentStatus.reason === 'unpublished');
  const soon = state === 'soon' && !awaitingDownload;
  const [override, setOverride] = useState<boolean | undefined>(undefined);
  const [notesOpen, setNotesOpen] = useState(false);
  // A finished unit with a catch-up lesson opens too, so the lesson is on screen (Ben, 2026-10-24).
  const hasCatchUp = items.some((i) => i.step.kind === 'lesson' && catchUp.includes(i.step.lessonId));
  const expanded = !soon && (override ?? (state === 'current' || hasCatchUp));
  const canDo = (unit?.canDoHe ?? []).slice(0, CAN_DO_SHOWN).map(canDoShort);

  const showDownloadBadge =
    contentDownloadsEnabled() &&
    !soon &&
    contentStatus !== undefined &&
    (awaitingDownload ||
      contentStatus.state === 'downloading' ||
      contentStatus.state === 'queued' ||
      (contentStatus.state === 'missing' && contentStatus.reason !== 'unpublished' && (kept || state !== 'locked')));

  return (
    <View testID={`unit-header-${unitId}`}>
      <View style={{ marginBottom: mk(8), borderRadius: mk(20), backgroundColor: soon ? c.bgSunken : 'transparent' }}>
        <Pressable
          disabled={soon}
          onPress={() => setOverride(!expanded)}
          accessibilityRole={soon ? undefined : 'button'}
          accessibilityState={{ expanded: soon ? undefined : expanded, disabled: soon }}
          style={{ padding: soon ? theme.space.s5 : 0, gap: theme.space.s2 }}
        >
          {soon ? null : (
            <UnitCover
              unitId={unitId}
              label={state === 'done' ? `${label} · הושלמה` : state === 'current' ? `${label} · ${doneCount} מתוך ${items.length}` : label}
              title={title}
              state={state}
              big={expanded}
            />
          )}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
            <View style={{ flex: 1, gap: 2 }}>
              {soon ? (
                <>
                  <AppText variant="heCaption" color="textSecondary">{label}</AppText>
                  <AppText variant="heH2" color="textSecondary">{title}</AppText>
                </>
              ) : null}
              {showDownloadBadge && contentStatus && (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 4 }}>
                  {contentStatus.state === 'downloading' && (
                    <>
                      <Icon name="download" size={16} color="primary" />
                      <AppText variant="heSmall" color="primary">
                        מורידים…
                      </AppText>
                    </>
                  )}
                  {contentStatus.state === 'queued' && (
                    <>
                      <Icon name="clock" size={16} color="textSecondary" />
                      <AppText variant="heSmall" color="textSecondary">
                        {`ממתינה להורדה${getQueuedReasonShort(contentStatus.reason) ? ` · ${getQueuedReasonShort(contentStatus.reason)}` : ''}`}
                      </AppText>
                    </>
                  )}
                  {contentStatus.state === 'failed' && (
                    <>
                      <Icon name="cloudOff" size={16} color="textSecondary" />
                      <AppText variant="heSmall" color="textSecondary">
                        ההורדה נכשלה, ננסה שוב
                      </AppText>
                    </>
                  )}
                  {contentStatus.state === 'missing' && (
                    <>
                      <Icon name="cloudOff" size={16} color="textSecondary" />
                      <AppText variant="heSmall" color="textSecondary">
                        לא זמינה בלי חיבור
                      </AppText>
                    </>
                  )}
                </View>
              )}
            </View>
            {soon ? (
              <View
                style={{
                  borderRadius: theme.radius.pill,
                  backgroundColor: c.disabledFace,
                  paddingHorizontal: theme.space.s4,
                  paddingVertical: 2,
                }}
              >
                <AppText variant="heCaption" color="textSecondary">בקרוב</AppText>
              </View>
            ) : (
              <>
                {/* The cover is the header: it says the unit's state, a tap opens or folds it. The count stays for screen readers. */}
                <AppText variant="heCaption" style={{ position: 'absolute', opacity: 0 }} accessibilityElementsHidden importantForAccessibility="no">{`${doneCount}/${items.length}`}</AppText>
              </>
            )}
          </View>
        </Pressable>

        {expanded && (
          <View style={{ paddingHorizontal: mk(2), paddingTop: mk(4), paddingBottom: theme.space.s3, gap: theme.space.s4 }}>
            <View>
              {/* The lessons hang on a dashed seam (the mockups' path). */}
              <View style={{ position: 'absolute', top: mk(16), bottom: mk(16), [startEdge]: mk(2) + mk(4) + mk(15) - 1, borderStartWidth: 2, borderStyle: 'dashed', borderColor: c.border }} />
              {items.map(({ step, index }) => (
                <View key={index} style={{ gap: theme.space.s2 }}>
                  <PathRow
                    step={step}
                    index={index}
                    onOpen={onOpen}
                    onOpenCheckpoint={onOpenCheckpoint}
                    onLocked={onLocked}
                    anchorRef={anchorRef}
                    {...(step.kind === 'lesson' && step.lessonId === catchUp[0] ? { catchUpRef } : {})}
                  />
                  {doneReviews.has(index) ? <ReviewStepRow state="done" count={0} onOpen={onReviewStep} /> : null}
                  {standingAfter === stepIdOf(step) ? <ReviewStepRow state="current" count={first?.count ?? 0} onOpen={onReviewStep} /> : null}
                </View>
              ))}
            </View>
            {(canDo.length > 0 || (unit?.cultureCards?.length ?? 0) > 0) && (
              <Pressable
                testID={`unit-notes-${unitId}`}
                onPress={() => setNotesOpen((v) => !v)}
                accessibilityRole="button"
                accessibilityState={{ expanded: notesOpen }}
                style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2, minHeight: 44 }}
              >
                <AppText variant="heBodyStrong" color="primary" style={{ flex: 1 }}>
                  {notesOpen ? 'הסתרת ההסבר' : 'מה {תדע|תדעי} בסוף היחידה'}
                </AppText>
                <View style={{ transform: [{ rotate: notesOpen ? '180deg' : '0deg' }] }}>
                  <Icon name="chevronDown" size={20} color="primary" />
                </View>
              </Pressable>
            )}
            {notesOpen && canDo.length > 0 && (
              <View style={{ gap: theme.space.s3 }} testID={`can-do-${unitId}`}>
                {canDo.map((line) => (
                  <View key={line} style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
                    <View style={{ paddingTop: 4 }}>
                      <Icon name="check" size={16} color="primary" strokeWidth={3} />
                    </View>
                    <AppText style={{ flex: 1 }}>{line}</AppText>
                  </View>
                ))}
              </View>
            )}
            {notesOpen &&
              (unit?.cultureCards ?? []).map((card) => (
                <CultureNote key={card.titleHe} title={card.titleHe} body={card.bodyHe} testID={`culture-${unitId}`} />
              ))}
          </View>
        )}
      </View>
    </View>
  );
}

/** Today (`/learn`, the first tab): greeting, Continue, the review card and the reading and sound lessons. */
export default function TodayScreen() {
  return <LearnScreen variant="today" />;
}

/** The path (`/path`): every section and unit, the floating "next lesson" buttons. */
export function PathScreen() {
  return <LearnScreen variant="path" />;
}

/**
 * Today and the path share one component (docs/plans/2026-11-redesign.md §4, stage 2): both open steps through the same
 * gates (`onContinue`, `openStep`), and each shows its part.
 */
function LearnScreen({ variant }: { variant: 'today' | 'path' }) {
  const router = useRouter();

  const { theme, colorScheme } = useTheme();
  const open = useOpenLesson();
  const openCheckpoint = useOpenCheckpoint();
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const newBefore = useAppStore((s) => s.path.newBefore);
  // Behind the frontier and played: a catch-up lesson not played yet (ADR 0023) does not count as done.
  const isDone = (i: number) => i < nextIndex && !(newBefore ?? []).includes(i);
  const includeSection0 = useAppStore((s) => s.prefs.includeSection0);
  const continueNow = useContinueAction();
  const continueKind = continueNow.kind;
  // A lesson left midway: the hero picks it up when it is the lesson the hero starts, else the resume card offers it (I56).
  const resumeOffer = useResumeOffer();
  const heroLessonId = continueNow.kind === 'lesson' || continueNow.kind === 'catchUp' ? continueNow.lessonId : undefined;
  const first = useReviewFirst();
  const finishedSection = finishedSectionId(steps, nextIndex);
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const nextRowRef = useRef<View>(null);
  const viewportH = useRef(0);
  const path = useAppStore((s) => s.path);
  // ADR 0023: the catch-up lessons (words or not); the first one is the "לשיעור ההשלמה" button's target.
  const catchUp = useMemo(() => openCatchUpLessons(steps, path), [steps, path]);
  const catchUpRowRef = useRef<View>(null);
  const scrollY = useRef(0);
  const lastMeasure = useRef(0);
  // Where each target row is relative to the screen: shown as a floating button while it is out of view (Ben, 2026-10-24).
  const [away, setAway] = useState<{ next?: 'up' | 'down'; catchUp?: 'up' | 'down' }>({});

  // A tap on a locked row says why nothing opened: a small note at the bottom for a few seconds.
  const [lockedNote, setLockedNote] = useState(false);
  const lockedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const showLockedNote = useCallback(() => {
    setLockedNote(true);
    clearTimeout(lockedTimer.current);
    lockedTimer.current = setTimeout(() => setLockedNote(false), 2800);
  }, []);
  useEffect(() => () => clearTimeout(lockedTimer.current), []);

  /** Scrolls so the row of `ref` sits in the middle of the screen. */
  const jumpTo = useCallback(
    (ref: RefObject<View | null>, animated: boolean) => {
      const row = ref.current;
      const content = contentRef.current;
      const scroller = scrollRef.current;
      if (!row || !content || !scroller) return;
      row.measureLayout(
        content,
        (_x, y, _w, h) => {
          const pad = theme.space.s7;
          const viewH = viewportH.current;
          const rowCenter = y + pad + h / 2;
          const target = viewH > 0 ? rowCenter - viewH / 2 : y + pad;
          scroller.scrollTo({ y: Math.max(0, target), animated });
        },
        () => undefined,
      );
    },
    [theme.space.s7],
  );
  const jumpToNext = useCallback(() => jumpTo(nextRowRef, false), [jumpTo]);

  /** Which target rows are out of view, and on which side: measured on scroll (at most every 150 ms) and on layout. */
  const measureAway = useCallback(() => {
    const content = contentRef.current;
    if (!content) return;
    const viewH = viewportH.current;
    const side = (ref: RefObject<View | null>, key: 'next' | 'catchUp') => {
      const row = ref.current;
      if (!row || viewH <= 0) return setAway((a) => (a[key] === undefined ? a : { ...a, [key]: undefined }));
      row.measureLayout(
        content,
        (_x, y, _w, h) => {
          const top = y + theme.space.s7 - scrollY.current;
          const where = top + h < 0 ? 'up' : top > viewH ? 'down' : undefined;
          setAway((a) => (a[key] === where ? a : { ...a, [key]: where }));
        },
        () => undefined,
      );
    };
    side(nextRowRef, 'next');
    side(catchUpRowRef, 'catchUp');
  }, [theme.space.s7]);
  useEffect(() => {
    const t = setTimeout(measureAway, 500);
    return () => clearTimeout(t);
  }, [measureAway, nextIndex, catchUp]);

  useFocusEffect(
    useCallback(() => {
      const soon = setTimeout(jumpToNext, 0);
      const later = setTimeout(jumpToNext, 400);
      return () => {
        clearTimeout(soon);
        clearTimeout(later);
      };
      // eslint-disable-next-line react-hooks/exhaustive-deps -- nextIndex re-runs the jump when the path moves on
    }, [jumpToNext, nextIndex]),
  );

  /**
   * ADR 0009 §3: the section refresh at the end of a section comes before the next new step, and the next section
   * stays shut until it was played to the end. The gate only closes while a refresh can be built, so a build that still
   * fails is a bug: it is logged and the step is NOT opened in its place.
   */
  const startRefresh = async () => {
    const opened = await useAppStore.getState().startSectionRefresh(new Date());
    if (opened) router.push('/review');
    else console.warn('[refresh] the section refresh is due but no review could be built');
  };

  /** ADR 0019 §2: a review step inside the unit, while the review queue is heavy. Built only when one stands. */
  const startReviewStep = async () => {
    const opened = await useAppStore.getState().startReviewStep(new Date());
    if (opened) router.push('/review');
    else console.warn('[review step] a review step stands but no review could be built');
  };

  /** Opens the step at `index` through the gates: a finished step replays, the current step waits for the refresh or review step. */
  const openThroughGate = (index: number, open: () => void) => {
    const state = useAppStore.getState();
    const now = new Date();
    const gate = sectionRefreshState(state, now).gate;
    const review = reviewStepState(state, now).gate;
    if (stepOpens(gate, index, state.path.nextIndex, review)) return open();
    if (index !== state.path.nextIndex) return;
    return gate.kind === 'refresh' ? startRefresh() : startReviewStep();
  };

  const openStep = (lessonId: string, index: number) => openThroughGate(index, () => open(lessonId, index));
  const openStepCheckpoint = (unitId: string) => {
    const index = useAppStore.getState().steps.findIndex((s) => s.kind === 'checkpoint' && s.unitId === unitId);
    return openThroughGate(index, () => openCheckpoint(unitId));
  };

  const onContinue = async () => {
    const state = useAppStore.getState();
    const action = state.continueAction();

    switch (action.kind) {
      case 'refresh':
        return startRefresh();
      case 'review':
        return startReviewStep();
      case 'lesson':
        return open(action.lessonId, state.path.nextIndex);
      case 'catchUp':
        return open(action.lessonId, state.steps.findIndex((s) => s.kind === 'lesson' && s.lessonId === action.lessonId));
      case 'checkpoint':
        return openCheckpoint(action.unitId);
      default:
        return;
    }
  };

  // Steps grouped by unit, keeping the global step index.
  const byUnit = useMemo(() => {
    const m = new Map<string, Item[]>();
    steps.forEach((step, index) => {
      const id = stepUnitId(step);
      const list = m.get(id);
      if (list) list.push({ step, index });
      else m.set(id, [{ step, index }]);
    });
    return m;
  }, [steps]);

  // Planned unit numbering runs across sections from u01 ("יחידה 1"); Section 0 shows only its reading units ("קריאה 1",
  // ADR 0025), and only when they are on the path. u00 (sounds) lives in Practice.
  const sections = useMemo(() => {
    return course.course.sections
      .filter((s) => includeSection0 || s.id !== 0)
      .map((s) => ({
        ...s,
        units: s.units
          .filter((u) => s.id !== 0 || isReadingUnitId(u.id))
          .map((u) => ({ ...u, label: unitLabelHe(u.id) ?? '', items: byUnit.get(u.id) ?? [] })),
      }));
  }, [byUnit, includeSection0]);

  // The path shows one part of the course at a time (the mockup's "A1 · השיחה הראשונה ▾"): the part of the next step, or
  // another the learner picks.
  const currentSectionId = useMemo(() => {
    const hit = sections.find((sec) => sec.units.some((u) => u.items.some((i) => i.index === nextIndex)));
    return hit?.id ?? [...sections].reverse().find((sec) => sec.units.some((u) => u.items.some((i) => isDone(i.index))))?.id ?? sections[0]?.id;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- isDone follows nextIndex
  }, [sections, nextIndex]);
  const [shownId, setShownId] = useState<number | undefined>(undefined);
  const [pickerOpen, setPickerOpen] = useState(false);
  const shown = sections.find((sec) => sec.id === (shownId ?? currentSectionId));
  const nextSection = shown ? sections[sections.indexOf(shown) + 1] : undefined;
  // Looking at another part of the course than the learner's own: a button leads back to their place (Ben, 2026-11-07).
  const elsewhere = shown !== undefined && shown.id !== currentSectionId;
  const returning = useRef(false);
  const backToMyPlace = useCallback(() => {
    returning.current = true;
    setPickerOpen(false);
    setShownId(undefined);
  }, []);
  useEffect(() => {
    // Once the learner's part is on screen again, its next row is mounted: scroll to it.
    if (!returning.current || elsewhere) return;
    returning.current = false;
    const t = setTimeout(() => jumpTo(nextRowRef, true), 50);
    return () => clearTimeout(t);
  }, [elsewhere, jumpTo]);
  // Another part shows other rows: say again which targets are out of view.
  useEffect(() => {
    const t = setTimeout(measureAway, 300);
    return () => clearTimeout(t);
  }, [measureAway, shown?.id]);
  const currentReadingUnit = shown?.id === 0 ? shown.units.find((u) => u.items.some((i) => i.index === nextIndex))?.id : undefined;

  const statusOf = (items: Item[]): UnitState => {
    if (!items.length) return 'soon';
    if (items.every((i) => isDone(i.index))) return 'done';
    if (items.some((i) => i.index === nextIndex)) return 'current';
    // A finished unit that gained a lesson later (a catch-up lesson, ADR 0023): every step is behind the frontier and
    // the unplayed ones are new, so the unit is open, not locked.
    if (items.every((i) => i.index < nextIndex)) return 'current';
    return 'locked';
  };

  return (
    <View style={{ flex: 1 }}>
    <Screen
      scroll
      scrollRef={scrollRef}
      contentRef={contentRef}
      scrollProps={{
        onLayout: (e) => {
          viewportH.current = e.nativeEvent.layout.height;
          measureAway();
        },
        onScroll: (e) => {
          scrollY.current = e.nativeEvent.contentOffset.y;
          const now = Date.now();
          if (now - lastMeasure.current > 150) {
            lastMeasure.current = now;
            measureAway();
          }
        },
        onMomentumScrollEnd: measureAway,
        onScrollEndDrag: measureAway,
        scrollEventThrottle: 50,
      }}
    >
      <View style={{ gap: theme.space.s5, paddingBottom: theme.space.s9 }}>
        {variant === 'today' ? (
          <>
            <View style={{ gap: mk(10) }}>
              <TodayHeader />
              <AccentProvider accent={accentForUnit(unitIdOf(continueNow) ?? 'u01')}>
                <WeekStrip />
              </AccentProvider>
            </View>
            <AccountNotice />
            <NudgeCard onGo={onContinue} />
            <ResumeCard offer={resumeOffer} heroLessonId={heroLessonId} />
            <ContinuePath onContinue={onContinue} resume={resumeOffer} />
            <DeepCard />

            {continueKind === 'finished' && (
              <Card variant="soft" testID="notice-finished">
                <AppText variant="heH3">כל הכבוד!</AppText>
                <AppText variant="heBody">סיימת את כל השיעורים שקיימים כרגע. עוד יחידות בדרך.</AppText>
              </Card>
            )}
            <ReviewCard />
            <MoreToPractice />
          </>
        ) : (
          <View style={{ gap: mk(8) }}>
            {/* The mockup's `.ptitle`: "המסלול" and, at its other end, the part of the course on show with ▾ to pick another. */}
            <View style={{ flexDirection: rowFromRight, alignItems: 'flex-end', justifyContent: 'space-between' }}>
              <AppText variant="heDisplay" accessibilityRole="header" style={{ fontFamily: 'Heebo_900Black', fontSize: mk(28), lineHeight: mk(36), letterSpacing: -0.8 }}>
                המסלול
              </AppText>
              {shown ? (
                <Pressable
                  testID="path-section-picker"
                  accessibilityRole="button"
                  accessibilityState={{ expanded: pickerOpen }}
                  accessibilityLabel={`${sectionName(shown)}, החלפת חלק`}
                  onPress={() => setPickerOpen((v) => !v)}
                  hitSlop={8}
                  style={({ pressed }) => ({ borderRadius: 999, paddingHorizontal: mk(12), paddingVertical: mk(5), marginBottom: mk(4), backgroundColor: colorScheme === 'dark' ? theme.colors.surface : theme.colors.bgSunken, opacity: pressed ? 0.75 : 1 })}
                >
                  <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mk(12), lineHeight: mk(17), color: theme.colors.text }}>{`${sectionName(shown)} ▾`}</Text>
                </Pressable>
              ) : null}
            </View>
            {pickerOpen ? (
              <View testID="path-section-list" style={{ borderRadius: mk(18), borderWidth: 1, borderColor: theme.colors.border, overflow: 'hidden' }}>
                {sections.map((sec, i) => (
                  <Pressable
                    key={sec.id}
                    testID={`path-section-${sec.id}`}
                    accessibilityRole="button"
                    accessibilityState={{ selected: sec.id === shown?.id }}
                    onPress={() => {
                      setShownId(sec.id);
                      setPickerOpen(false);
                    }}
                    style={({ pressed }) => ({ paddingVertical: mk(10), paddingHorizontal: mk(14), borderTopWidth: i === 0 ? 0 : 1, borderTopColor: theme.colors.border, backgroundColor: pressed ? theme.colors.bgSunken : 'transparent' })}
                  >
                    <Text style={{ fontFamily: fonts.fontUi[sec.id === shown?.id ? 900 : 700], fontSize: mk(13), lineHeight: mk(19), color: sec.units.length ? theme.colors.text : theme.colors.textTertiary, textAlign: textAlignStart }}>
                      {sectionName(sec)}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {shown?.id === 0 && currentReadingUnit ? (
              // The mockup's `.rtest`: one who already reads skips ahead through the unit's test.
              <Pressable
                testID="path-reading-test"
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/unit-test/[unitId]', params: { unitId: currentReadingUnit } })}
                style={({ pressed }) => ({ flexDirection: rowFromRight, alignItems: 'center', justifyContent: 'space-between', borderRadius: mk(18), borderWidth: 1.5, borderColor: theme.colors.border, paddingVertical: mk(10), paddingHorizontal: mk(14), opacity: pressed ? 0.75 : 1 })}
              >
                <AppText style={{ fontFamily: fonts.fontUi[700], fontSize: mk(13), lineHeight: mk(18) }}>{'כבר {קורא|קוראת} ערבית?'}</AppText>
                <Text style={{ fontFamily: fonts.fontUi[800], fontSize: mk(13), lineHeight: mk(18), color: accents[accentForUnit(currentReadingUnit)][colorScheme].primary }}>{'למבחן היחידה ‹'}</Text>
              </Pressable>
            ) : null}
          </View>
        )}

        {variant === 'path' && sections.filter((sec) => sec.id === shown?.id).map((section) => {
          const states = section.units.map((u) => statusOf(u.items));
          const doneUnits = states.filter((s) => s === 'done').length;
          const fraction = section.units.length
            ? section.units.reduce((sum, u) => {
                const n = u.items.filter((i) => isDone(i.index)).length;
                return sum + (u.items.length ? n / u.items.length : 0);
              }, 0) / section.units.length
            : 0;
          return (
            <View key={section.id} style={{ gap: theme.space.s3 }}>
              <View style={{ position: 'absolute', opacity: 0 }} pointerEvents="none">
                <SectionBanner section={section} doneUnits={doneUnits} fraction={fraction} />
              </View>
              <View>
                {section.units.map((u, ui) => {
                  const unit = getUnit(u.id);
                  const doneCount = u.items.filter((i) => isDone(i.index)).length;
                  return (
                    <AccentProvider key={u.id} accent={accentForUnit(u.id)}>
                      <UnitCard
                        unitId={u.id}
                        label={u.label}
                        title={unit?.titleHe ?? u.titleHe}
                        items={u.items}
                        state={states[ui]!}
                        doneCount={doneCount}
                        onOpen={openStep}
                        onOpenCheckpoint={openStepCheckpoint}
                        onLocked={showLockedNote}
                        anchorRef={nextRowRef}
                        catchUp={catchUp}
                        catchUpRef={catchUpRowRef}
                        onReviewStep={onContinue}
                      />
                    </AccentProvider>
                  );
                })}
              </View>
              {section.units.some((u) => u.items.length > 0) ? (
                <SectionRefreshRow
                  state={
                    first?.kind === 'refresh' && finishedSection === section.id
                      ? 'current'
                      : section.units.every((u) => u.items.every((i) => i.index < nextIndex))
                        ? 'done'
                        : 'locked'
                  }
                  count={first?.count ?? 0}
                  onOpen={onContinue}
                />
              ) : null}
              {nextSection?.units[0] ? (
                // The mockup ends a part with the next part's first unit, faded: where the path goes on.
                <Pressable testID="path-next-section" accessibilityRole="button" accessibilityLabel={`${sectionName(nextSection)}`} onPress={() => setShownId(nextSection.id)} style={{ opacity: 0.4 }}>
                  <AccentProvider accent={accentForUnit(nextSection.units[0].id)}>
                    <UnitCover unitId={nextSection.units[0].id} label={nextSection.units[0].label} title={getUnit(nextSection.units[0].id)?.titleHe ?? nextSection.units[0].titleHe} state="locked" big={false} />
                  </AccentProvider>
                </Pressable>
              ) : null}
            </View>
          );
        })}
      </View>
      {variant === 'today' ? (
        <>
          <WhatsNew />
          <UpdatePrompt />
        </>
      ) : null}
    </Screen>
    {variant === 'path' && !lockedNote && (elsewhere || away.next || (catchUp.length > 0 && away.catchUp)) ? (
      <View
        testID="jump-buttons"
        pointerEvents="box-none"
        style={{ position: 'absolute', start: theme.space.gutter, end: theme.space.gutter, bottom: theme.space.s5, flexDirection: 'row', justifyContent: 'center', flexWrap: 'wrap', gap: theme.space.s2 }}
      >
        {elsewhere ? (
          <JumpPill testID="jump-my-place" label="חזרה למקום שלי" onPress={backToMyPlace} />
        ) : null}
        {!elsewhere && away.next ? (
          <JumpPill testID="jump-next" label="לשיעור הבא" direction={away.next} onPress={() => jumpTo(nextRowRef, true)} />
        ) : null}
        {catchUp.length > 0 && away.catchUp ? (
          <JumpPill testID="jump-catch-up" label="לשיעור ההשלמה" direction={away.catchUp} onPress={() => jumpTo(catchUpRowRef, true)} />
        ) : null}
      </View>
    ) : null}
    {variant === 'path' && lockedNote ? (
      <View
        testID="locked-note"
        pointerEvents="none"
        accessibilityLiveRegion="polite"
        style={{ position: 'absolute', start: theme.space.gutter, end: theme.space.gutter, bottom: theme.space.s5, alignItems: 'center' }}
      >
        <View
          style={{
            backgroundColor: theme.colors.text,
            borderRadius: theme.radius.pill,
            paddingHorizontal: theme.space.s5,
            paddingVertical: theme.space.s3,
          }}
        >
          <AppText variant="heSmall" color="textInverse" maxFontSizeMultiplier={1.4} style={{ textAlign: 'center' }}>
            {LOCKED_NOTE}
          </AppText>
        </View>
      </View>
    ) : null}
    </View>
  );
}
