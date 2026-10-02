import { dailyGoalProgress, stepStatus, type PathStep } from '@app/core';
import { useRouter } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';

import { course, getUnit, useAppStore } from '@/data';
import { AppText, Button, Card, Icon, ProgressBar, Screen, useTheme, type Theme } from '@/ui';

import { TipBody } from '@/features/lesson/components/TipBody';
import { LevelMap, iso } from './LevelMap';
import { WhatsNew } from './WhatsNew';

type Notice = { kind: 'finished' } | null;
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

function StatsCard() {
  const { theme } = useTheme();
  const streak = useAppStore((s) => s.displayedStreak());
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const goal = dailyGoalProgress(todayXp, goalXp);
  const shown = Math.min(goal.done, goal.goal);
  return (
    <Card variant="flat" style={{ gap: theme.space.s3 }} testID="learn-stats">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s2 }}>
          <Icon name="flame" size={20} color="streak" />
          <AppText variant="heBodyStrong" color="streakText" testID="streak-value">{`רצף: ${streak}`}</AppText>
        </View>
        <AppText variant="heBodyStrong" testID="xp-value">{`${shown}/${goal.goal} XP היום`}</AppText>
      </View>
      <ProgressBar ratio={goal.fraction} variant="thin" />
      <AppText variant="heBody" color="textSecondary">
        {goal.reached ? 'היעד היומי הושלם!' : `עוד ${goal.left} XP ליעד היומי`}
      </AppText>
    </Card>
  );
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
}: {
  step: PathStep;
  index: number;
  onOpen: (lessonId: string, i: number) => void;
  onOpenCheckpoint: (unitId: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const status = useAppStore((s) => stepStatus(s.path, index));
  const best = useAppStore((s) => (step.kind === 'lesson' ? s.lessonProgress[step.lessonId]?.bestAccuracy : undefined));

  const isLesson = step.kind === 'lesson';
  const lessonId = isLesson ? step.lessonId : '';
  const title = isLesson ? `שיעור ${lessonId.split('.l')[1] ?? ''}` : 'נקודת ביקורת';
  const tappable = status !== 'locked';
  const stateLabel =
    status === 'done'
      ? best !== undefined
        ? `הושלם · דיוק ${Math.round(best * 100)}%`
        : 'הושלם'
      : status === 'current'
        ? isLesson
          ? 'השיעור הבא'
          : 'אתגר דיבור'
        : 'נעול';
  const testID = `lesson-row-${isLesson ? lessonId : `checkpoint-${step.kind === 'checkpoint' ? step.unitId : ''}`}`;

  return (
    <Pressable
      testID={testID}
      disabled={!tappable}
      onPress={() => (step.kind === 'lesson' ? onOpen(step.lessonId, index) : onOpenCheckpoint(step.unitId))}
      accessibilityRole={tappable ? 'button' : undefined}
      accessibilityState={{ disabled: !tappable }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s4,
        minHeight: 52,
        paddingHorizontal: theme.space.s4,
        borderRadius: theme.radius.md,
        backgroundColor: status === 'current' ? c.primarySoft : 'transparent',
        opacity: status === 'locked' ? 0.6 : 1,
      }}
    >
      <Icon
        name={isLesson ? (status === 'done' ? 'checkCircle' : status === 'current' ? 'play' : 'lock') : 'flag'}
        size={18}
        color={status === 'done' ? 'success' : status === 'current' ? 'primary' : 'textTertiary'}
      />
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong" color={status === 'current' ? 'onPrimarySoft' : 'text'}>{title}</AppText>
        <AppText variant="heSmall" color={status === 'current' ? 'onPrimarySoft' : 'textSecondary'}>{stateLabel}</AppText>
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
}: {
  unitId: string;
  number: number;
  title: string;
  items: Item[];
  state: UnitState;
  doneCount: number;
  onOpen: (lessonId: string, i: number) => void;
  onOpenCheckpoint: (unitId: string) => void;
}) {
  const { theme } = useTheme();
  const c = theme.colors;
  const unit = getUnit(unitId);
  const soon = state === 'soon';
  const [override, setOverride] = useState<boolean | undefined>(undefined);
  const expanded = !soon && (override ?? state === 'current');
  const canDo = unit?.canDoHe ?? [];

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
          {expanded && unit?.goalHe ? <AppText variant="heBody">{unit.goalHe}</AppText> : null}
        </Pressable>

        {expanded && (
          <View style={{ paddingHorizontal: theme.space.s5, paddingBottom: theme.space.s5, gap: theme.space.s4 }}>
            <ProgressBar ratio={items.length ? doneCount / items.length : 0} variant="thin" />
            <View style={{ gap: theme.space.s2 }}>
              {items.map(({ step, index }) => (
                <PathRow key={index} step={step} index={index} onOpen={onOpen} onOpenCheckpoint={onOpenCheckpoint} />
              ))}
            </View>
            {canDo.length > 0 && (
              <View style={{ gap: theme.space.s3 }} testID={`can-do-${unitId}`}>
                <AppText variant="heSmall" color="textSecondary">בסוף היחידה אפשר לדעת:</AppText>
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
            {(unit?.cultureCards ?? []).map((card) => (
              <View key={card.titleHe} style={{ gap: theme.space.s2 }} testID={`culture-${unitId}`}>
                <AppText variant="heSmall" color="textSecondary">{card.titleHe}</AppText>
                <TipBody text={card.bodyHe} />
              </View>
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
  const [notice, setNotice] = useState<Notice>(null);

  const onContinue = async () => {
    const state = useAppStore.getState();
    const action = state.continueAction();
    setNotice(null);

    const openCurrent = () => {
      const i = state.path.nextIndex;
      const cur = state.steps[i];
      if (!cur) return setNotice({ kind: 'finished' });
      if (cur.kind === 'lesson') return open(cur.lessonId, i);
      openCheckpoint(cur.unitId);
    };

    switch (action.kind) {
      case 'lesson':
        return open(action.lessonId, state.path.nextIndex);
      case 'review':
        // Falls back to the path when no review lesson can be built (e.g. no usable exercises).
        if (await state.startReview(new Date())) return router.push('/review');
        return openCurrent();
      case 'checkpoint':
        return openCheckpoint(action.unitId);
      case 'finished':
        return setNotice({ kind: 'finished' });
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
    <Screen scroll>
      <View style={{ gap: theme.space.s5, paddingBottom: theme.space.s9 }}>
        <StatsCard />

        <Button testID="continue-path" title="המשך" onPress={onContinue} fullWidth />

        {notice?.kind === 'finished' && (
          <Card variant="soft" testID="notice-finished">
            <AppText variant="heH3">כל הכבוד!</AppText>
            <AppText variant="heBody">סיימת את כל השיעורים שקיימים כרגע. עוד תוכן בדרך.</AppText>
          </Card>
        )}

        <LevelMap />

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
                      onOpen={open}
                      onOpenCheckpoint={openCheckpoint}
                    />
                  );
                })}
              </View>
            </View>
          );
        })}
      </View>
      <WhatsNew />
    </Screen>
  );
}
