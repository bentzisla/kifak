import { dailyGoalProgress, dailyGoalXp, stepStatus, type PathStep } from '@app/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { getUnit, useAppStore } from '@/data';
import { AppText, Button, Card, ProgressBar, Screen, useTheme } from '@/ui';

type Notice = { kind: 'finished' } | null;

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
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const goal = dailyGoalProgress(todayXp, dailyGoalXp(minutes));
  const shown = Math.min(goal.done, goal.goal);
  return (
    <Card variant="flat" style={{ gap: theme.space.s3 }} testID="learn-stats">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="heBodyStrong" color="streakText" testID="streak-value">{`🔥 רצף: ${streak}`}</AppText>
        <AppText variant="heBodyStrong" testID="xp-value">{`${shown}/${goal.goal} XP היום`}</AppText>
      </View>
      <ProgressBar ratio={goal.fraction} variant="thin" />
      <AppText variant="heBody" color="textSecondary">
        {goal.reached ? 'היעד היומי הושלם!' : `עוד ${goal.left} XP ליעד היומי`}
      </AppText>
    </Card>
  );
}

function UnitHeader({ unitId, items }: { unitId: string; items: { step: PathStep; index: number }[] }) {
  const { theme } = useTheme();
  const unit = getUnit(unitId);
  const done = useAppStore((s) => items.filter(({ index }) => stepStatus(s.path, index) === 'done').length);
  const total = items.length;
  return (
    <View
      testID={`unit-header-${unitId}`}
      style={{
        gap: theme.space.s3,
        marginTop: theme.space.s5,
        padding: theme.space.s5,
        borderRadius: theme.radius.lg,
        backgroundColor: theme.colors.primarySoft,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: theme.space.s3 }}>
        <AppText variant="heH2" color="onPrimarySoft" style={{ flex: 1 }}>{unit?.titleHe ?? unitId}</AppText>
        <AppText variant="heSmall" color="onPrimarySoft">{`${done}/${total}`}</AppText>
      </View>
      {unit?.goalHe ? (
        <AppText variant="heBody" color="onPrimarySoft">
          {unit.goalHe}
        </AppText>
      ) : null}
      <ProgressBar ratio={total ? done / total : 0} variant="thin" />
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
  const title = isLesson
    ? `שיעור ${lessonId.split('.l')[1] ?? ''}`
    : `נקודת ביקורת: ${getUnit(step.unitId)?.titleHe ?? ''}`;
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
        minHeight: 64,
        paddingHorizontal: theme.space.s4,
        borderRadius: theme.radius.lg,
        borderColor: status === 'current' ? c.primary : status === 'done' ? c.success : c.border,
        borderWidth: status === 'current' ? 3 : 2,
        borderStyle: status === 'locked' ? 'dashed' : 'solid',
        backgroundColor: status === 'done' ? c.successSoft : c.surface,
        opacity: status === 'locked' ? 0.7 : 1,
      }}
    >
      <View
        style={{
          width: 40,
          height: 40,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: status === 'done' ? c.success : status === 'current' ? c.primary : c.disabledFace,
        }}
      >
        <AppText variant="heH3" style={{ color: status === 'locked' ? c.disabledText : c.textInverse, textAlign: 'center' }}>
          {status === 'done' ? '✓' : status === 'current' ? '▶' : '🔒'}
        </AppText>
      </View>
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong" color={status === 'done' ? 'onSuccessSoft' : 'text'}>{title}</AppText>
        <AppText variant="heSmall" color={status === 'done' ? 'onSuccessSoft' : 'textSecondary'}>
          {stateLabel}
        </AppText>
      </View>
    </Pressable>
  );
}

export default function LearnScreen() {
  const { theme } = useTheme();
  const open = useOpenLesson();
  const openCheckpoint = useOpenCheckpoint();
  const router = useRouter();
  const steps = useAppStore((s) => s.steps);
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

  // Group steps by unit, keeping the global step index.
  const groups: { unitId: string; items: { step: PathStep; index: number }[] }[] = [];
  steps.forEach((step, index) => {
    const unitId = step.kind === 'lesson' ? step.lessonId.split('.')[0]! : step.unitId;
    const last = groups[groups.length - 1];
    if (last && last.unitId === unitId) last.items.push({ step, index });
    else groups.push({ unitId, items: [{ step, index }] });
  });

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

        {groups.map((g) => (
          <View key={g.unitId} style={{ gap: theme.space.s3 }}>
            <UnitHeader unitId={g.unitId} items={g.items} />
            {g.items.map(({ step, index }) => (
              <PathRow key={index} step={step} index={index} onOpen={open} onOpenCheckpoint={openCheckpoint} />
            ))}
          </View>
        ))}
      </View>
    </Screen>
  );
}
