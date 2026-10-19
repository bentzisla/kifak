import { doneReviewSteps, lessonNameHe, stepIdOf, stepOpens, stepStatus, type PathStep } from '@app/core';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useRef, useState, type RefObject } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { course, finishedSectionId, getLesson, getUnit, reviewStepState, sectionRefreshState, useAppStore, contentDownloadsEnabled } from '@/data';
import { AppText, Card, Icon, ProgressBar, Screen, useTheme, type Theme } from '@/ui';
import { getQueuedReasonShort } from '@/features/storage/labels';

import { AccountNotice } from '@/features/account/AccountNotice';
import { NudgeCard } from '@/features/friends/NudgeCard';
import { TipBody } from '@/features/lesson/components/TipBody';
import { canDoShort } from './canDo';
import { ContinuePath, useContinueAction, useReviewFirst } from './ContinuePath';
import { iso } from './levelFormat';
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

/** Band colours per section, from the palette: calm, alternating teal / sand / olive. */
function sectionTone(theme: Theme, i: number) {
  const c = theme.colors;
  const tones = [
    { bg: c.primarySoft, fg: c.onPrimarySoft },
    { bg: c.warningSoft, fg: c.onWarningSoft },
    { bg: c.successSoft, fg: c.onSuccessSoft },
  ];
  return tones[i % tones.length]!;
}

function SectionBanner({
  index,
  section,
  doneUnits,
  fraction,
}: {
  index: number;
  section: { id: number; titleHe: string; cefr?: string; units: { id: string }[] };
  doneUnits: number;
  fraction: number;
}) {
  const { theme } = useTheme();
  const tone = sectionTone(theme, index);
  const total = section.units.length;
  const soon = total === 0;
  return (
    <View
      testID={`section-header-${section.id}`}
      style={{ backgroundColor: tone.bg, borderRadius: theme.radius.xl, padding: theme.space.s6, gap: theme.space.s3 }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <AppText variant="heCaption" style={{ color: tone.fg }}>
          {section.id === 0 ? 'פתיחה' : `סקשן ${section.id}`}
        </AppText>
        {section.cefr && section.cefr !== '—' ? (
          <View
            style={{
              borderRadius: theme.radius.pill,
              borderWidth: 1,
              borderColor: tone.fg,
              paddingHorizontal: theme.space.s4,
              paddingVertical: 2,
            }}
          >
            <AppText variant="heCaption" style={{ color: tone.fg }}>{iso(section.cefr)}</AppText>
          </View>
        ) : null}
      </View>
      <AppText variant="heH1" style={{ color: tone.fg }}>{section.titleHe}</AppText>
      <AppText variant="heSmall" style={{ color: tone.fg }}>
        {soon ? 'היחידות יתפרסמו בהמשך' : `${total} יחידות · ${doneUnits} הושלמו`}
      </AppText>
      {!soon && <ProgressBar ratio={fraction} variant="thin" />}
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

function Node({ state }: { state: UnitState }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const bg = state === 'done' ? c.success : state === 'current' ? c.primary : c.surface;
  const border = state === 'done' ? c.success : state === 'current' ? c.primary : c.border;
  return (
    <View
      style={{
        width: 26,
        height: 26,
        borderRadius: 13,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: bg,
        borderWidth: 2,
        borderColor: border,
      }}
    >
      {state === 'done' ? (
        <Icon name="check" size={14} color="textInverse" strokeWidth={3} />
      ) : state === 'current' ? (
        <Icon name="play" size={12} color="textInverse" strokeWidth={3} />
      ) : state === 'locked' ? (
        <Icon name="lock" size={12} color="disabledText" />
      ) : null}
    </View>
  );
}

function PathRow({
  step,
  index,
  onOpen,
  onOpenCheckpoint,
  anchorRef,
}: {
  step: PathStep;
  index: number;
  onOpen: (lessonId: string, i: number) => void;
  onOpenCheckpoint: (unitId: string) => void;
  anchorRef: RefObject<View | null>;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const status = useAppStore((s) => stepStatus(s.path, index));
  const best = useAppStore((s) => (step.kind === 'lesson' ? s.lessonProgress[step.lessonId]?.bestAccuracy : undefined));

  // ADR 0009 §3: while the section refresh is due, the current step opens it first, and the row says so.
  const first = useReviewFirst();
  const reviewFirst = first !== null && status === 'current';

  const isLesson = step.kind === 'lesson';
  const lessonId = isLesson ? step.lessonId : '';
  // A story lesson is named by its type (ADR 0013), never by its number.
  const title = isLesson ? lessonNameHe(lessonId, getLesson(lessonId)?.type) : 'נקודת ביקורת';
  const tappable = status !== 'locked';
  const stateLabel =
    status === 'done'
      ? best !== undefined
        ? `הושלם · דיוק ${Math.round(best * 100)}%`
        : 'הושלם'
      : status === 'current'
        ? reviewFirst
          ? first?.kind === 'review'
            ? 'קודם חזרה קצרה'
            : 'קודם רענון סוף הסקשן'
          : isLesson
            ? 'השיעור הבא'
            : 'אתגר דיבור'
        : 'נעול';
  const testID = `lesson-row-${isLesson ? lessonId : `checkpoint-${step.kind === 'checkpoint' ? step.unitId : ''}`}`;

  return (
    <Pressable
      ref={status === 'current' ? anchorRef : undefined}
      testID={testID}
      disabled={!tappable}
      onPress={() => (step.kind === 'lesson' ? onOpen(step.lessonId, index) : onOpenCheckpoint(step.unitId))}
      accessibilityRole={tappable ? 'button' : undefined}
      accessibilityState={{ disabled: !tappable }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s4,
        minHeight: status === 'current' ? 76 : 52,
        paddingHorizontal: theme.space.s4,
        paddingVertical: status === 'current' ? theme.space.s3 : 0,
        borderRadius: status === 'current' ? theme.radius.lg : theme.radius.md,
        backgroundColor: status === 'current' ? c.primary : 'transparent',
        opacity: status === 'locked' ? 0.6 : 1,
      }}
    >
      <Icon
        name={isLesson ? (status === 'done' ? 'checkCircle' : status === 'current' ? 'play' : 'lock') : 'flag'}
        size={status === 'current' ? 22 : 18}
        color={status === 'done' ? 'success' : status === 'current' ? 'textInverse' : 'textTertiary'}
      />
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong" color={status === 'current' ? 'textInverse' : 'text'}>{title}</AppText>
        <AppText variant="heSmall" color={status === 'current' ? 'textInverse' : 'textSecondary'}>{stateLabel}</AppText>
      </View>
      {status === 'current' ? (
        <View
          style={{
            borderRadius: theme.radius.pill,
            backgroundColor: c.surface,
            paddingHorizontal: theme.space.s4,
            paddingVertical: theme.space.s2,
          }}
        >
          <AppText variant="heSmall" color="primary">{reviewFirst ? (first?.kind === 'review' ? 'לחזרה' : 'לרענון') : 'התחילו'}</AppText>
        </View>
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
        borderWidth: current ? 2 : 0,
        borderColor: theme.colors.primary,
        backgroundColor: current ? theme.colors.primary : 'transparent',
      }}
    >
      <Icon name={current ? 'repeat' : 'checkCircle'} size={18} color={current ? 'textInverse' : 'success'} />
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong" color={current ? 'textInverse' : 'text'}>חזרה</AppText>
        <AppText variant="heSmall" color={current ? 'textInverse' : 'textSecondary'}>
          {current ? (count === 1 ? 'מילה אחת שדוהה' : `${count} מילים שדוהות`) : 'הושלם'}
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
        borderWidth: 2,
        borderColor: current ? theme.colors.primary : theme.colors.border,
        backgroundColor: current ? theme.colors.primary : theme.colors.surface,
        opacity: state === 'locked' ? 0.6 : 1,
      }}
    >
      <Icon
        name={state === 'done' ? 'checkCircle' : state === 'current' ? 'repeat' : 'lock'}
        size={20}
        color={state === 'done' ? 'success' : current ? 'textInverse' : 'textTertiary'}
      />
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong" color={current ? 'textInverse' : 'text'}>רענון סוף הסקשן</AppText>
        <AppText variant="heSmall" color={current ? 'textInverse' : 'textSecondary'}>
          {current ? `${count} מילים שלא תרגלתם מזמן` : state === 'done' ? 'הושלם' : 'מילים שלא תרגלתם מזמן · נפתח בסוף הסקשן'}
        </AppText>
      </View>
    </Pressable>
  );
}

function UnitCard({
  unitId,
  number,
  title,
  items,
  state,
  doneCount,
  onOpen,
  onOpenCheckpoint,
  anchorRef,
  onReviewStep,
}: {
  unitId: string;
  number: number;
  title: string;
  items: Item[];
  state: UnitState;
  doneCount: number;
  onOpen: (lessonId: string, i: number) => void;
  onOpenCheckpoint: (unitId: string) => void;
  anchorRef: RefObject<View | null>;
  onReviewStep: () => void;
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
  const soon = state === 'soon';
  const [override, setOverride] = useState<boolean | undefined>(undefined);
  const [notesOpen, setNotesOpen] = useState(false);
  const expanded = !soon && (override ?? state === 'current');
  const canDo = (unit?.canDoHe ?? []).slice(0, CAN_DO_SHOWN).map(canDoShort);

  // Mark only what does not simply work offline: a kept unit that is being fetched, waits, or is not on the device.
  const contentStatus = useAppStore((s) => s.contentStatus[unitId]);
  const kept = useAppStore((s) => s.contentKeep[unitId] !== undefined);
  const showDownloadBadge =
    contentDownloadsEnabled() &&
    !soon &&
    contentStatus !== undefined &&
    (contentStatus.state === 'downloading' ||
      contentStatus.state === 'queued' ||
      (contentStatus.state === 'missing' && contentStatus.reason !== 'unpublished' && (kept || state !== 'locked')));

  return (
    <View testID={`unit-header-${unitId}`} style={{ flexDirection: 'row', gap: theme.space.s4, alignItems: 'stretch' }}>
      {/* timeline rail: a hairline through the node of every unit */}
      <View style={{ width: 26, alignItems: 'center' }}>
        <View style={{ position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: c.border }} />
        <View style={{ marginTop: 20 }}>
          <Node state={state} />
        </View>
      </View>

      <View
        style={{
          flex: 1,
          marginBottom: theme.space.s5,
          borderRadius: theme.radius.lg,
          borderWidth: state === 'current' ? 2 : 1,
          borderColor: state === 'current' ? c.primary : c.border,
          backgroundColor: soon ? c.bgSunken : c.surface,
          opacity: soon ? 0.75 : 1,
          overflow: 'hidden',
        }}
      >
        <Pressable
          disabled={soon}
          onPress={() => setOverride(!expanded)}
          accessibilityRole={soon ? undefined : 'button'}
          accessibilityState={{ expanded: soon ? undefined : expanded, disabled: soon }}
          style={{ padding: theme.space.s5, gap: theme.space.s2 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <AppText variant="heCaption" color="textSecondary">{`יחידה ${number}`}</AppText>
              <AppText variant="heH3" color={soon ? 'textSecondary' : 'text'}>{title}</AppText>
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
                <AppText variant="heSmall" color="textSecondary">{`${doneCount}/${items.length}`}</AppText>
                <View style={{ transform: [{ rotate: expanded ? '180deg' : '0deg' }] }}>
                  <Icon name="chevronDown" size={20} color="textSecondary" />
                </View>
              </>
            )}
          </View>
        </Pressable>

        {expanded && (
          <View style={{ paddingHorizontal: theme.space.s5, paddingBottom: theme.space.s5, gap: theme.space.s4 }}>
            <ProgressBar ratio={items.length ? doneCount / items.length : 0} variant="thin" />
            <View style={{ gap: theme.space.s2 }}>
              {items.map(({ step, index }) => (
                <View key={index} style={{ gap: theme.space.s2 }}>
                  <PathRow step={step} index={index} onOpen={onOpen} onOpenCheckpoint={onOpenCheckpoint} anchorRef={anchorRef} />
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
                  {notesOpen ? 'הסתרת ההסבר' : 'מה תדעו בסוף היחידה'}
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

export default function LearnScreen() {
  const { theme } = useTheme();
  const open = useOpenLesson();
  const openCheckpoint = useOpenCheckpoint();
  const router = useRouter();
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const includeSection0 = useAppStore((s) => s.prefs.includeSection0);
  const continueKind = useContinueAction().kind;
  const first = useReviewFirst();
  const finishedSection = finishedSectionId(steps, nextIndex);
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const nextRowRef = useRef<View>(null);
  const viewportH = useRef(0);

  const jumpToNext = useCallback(() => {
    const row = nextRowRef.current;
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
        scroller.scrollTo({ y: Math.max(0, target), animated: false });
      },
      () => undefined,
    );
  }, [theme.space.s7]);

  useFocusEffect(
    useCallback(() => {
      const soon = setTimeout(jumpToNext, 0);
      const later = setTimeout(jumpToNext, 400);
      return () => {
        clearTimeout(soon);
        clearTimeout(later);
      };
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

  // Planned unit numbering runs across sections (section 0 / unit u00 is not numbered).
  const sections = useMemo(() => {
    let n = 0;
    return course.course.sections
      .filter((s) => includeSection0 || s.id !== 0)
      .map((s) => ({
        ...s,
        units: s.units.map((u) => ({ ...u, number: s.id === 0 ? 0 : ++n, items: byUnit.get(u.id) ?? [] })),
      }));
  }, [byUnit, includeSection0]);

  const statusOf = (items: Item[]): UnitState => {
    if (!items.length) return 'soon';
    if (items.every((i) => i.index < nextIndex)) return 'done';
    if (items.some((i) => i.index === nextIndex)) return 'current';
    return 'locked';
  };

  return (
    <Screen
      scroll
      scrollRef={scrollRef}
      contentRef={contentRef}
      scrollProps={{ onLayout: (e) => { viewportH.current = e.nativeEvent.layout.height; } }}
    >
      <View style={{ gap: theme.space.s5, paddingBottom: theme.space.s9 }}>
        <AccountNotice />
        <NudgeCard onGo={onContinue} />
        <ContinuePath onContinue={onContinue} />

        {continueKind === 'finished' && (
          <Card variant="soft" testID="notice-finished">
            <AppText variant="heH3">כל הכבוד!</AppText>
            <AppText variant="heBody">סיימת את כל השיעורים שקיימים כרגע. עוד תוכן בדרך.</AppText>
          </Card>
        )}

        {sections.map((section, si) => {
          const states = section.units.map((u) => statusOf(u.items));
          const doneUnits = states.filter((s) => s === 'done').length;
          const fraction = section.units.length
            ? section.units.reduce((sum, u) => {
                const n = u.items.filter((i) => i.index < nextIndex).length;
                return sum + (u.items.length ? n / u.items.length : 0);
              }, 0) / section.units.length
            : 0;
          return (
            <View key={section.id} style={{ gap: theme.space.s5, marginTop: theme.space.s5 }}>
              <SectionBanner index={si} section={section} doneUnits={doneUnits} fraction={fraction} />
              <View>
                {section.units.map((u, ui) => {
                  const unit = getUnit(u.id);
                  const doneCount = u.items.filter((i) => i.index < nextIndex).length;
                  return (
                    <UnitCard
                      key={u.id}
                      unitId={u.id}
                      number={u.number}
                      title={unit?.titleHe ?? u.titleHe}
                      items={u.items}
                      state={states[ui]!}
                      doneCount={doneCount}
                      onOpen={openStep}
                      onOpenCheckpoint={openStepCheckpoint}
                      anchorRef={nextRowRef}
                      onReviewStep={onContinue}
                    />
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
            </View>
          );
        })}
      </View>
      <WhatsNew />
    </Screen>
  );
}
