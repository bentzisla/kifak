import { dailyGoalProgress, dailyGoalXp, stepStatus, type PathStep } from '@app/core';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { getUnit, useAppStore } from '@/data';
import { AppText, Button, Card, ProgressBar, Screen, useTheme } from '@/ui';

type Notice = { kind: 'review' | 'checkpoint' | 'finished' } | null;

function useOpenLesson() {
  const router = useRouter();
  return (lessonId: string, stepIndex: number) =>
    router.push({ pathname: '/lesson/[id]', params: { id: lessonId, step: String(stepIndex) } });
}

function StatsCard() {
  const { theme } = useTheme();
  const streak = useAppStore((s) => s.displayedStreak());
  const todayXp = useAppStore((s) => s.todayXp);
  const minutes = useAppStore((s) => s.prefs.dailyGoalMinutes);
  const goal = dailyGoalProgress(todayXp, dailyGoalXp(minutes));
  return (
    <Card variant="flat" style={{ gap: theme.space.s3 }} testID="learn-stats">
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <AppText variant="heBodyStrong" color="streakText" testID="streak-value">{`🔥 רצף: ${streak}`}</AppText>
        <AppText variant="heBodyStrong" testID="xp-value">{`${goal.done}/${goal.goal} XP היום`}</AppText>
      </View>
      <ProgressBar ratio={goal.fraction} variant="thin" />
      <AppText variant="heBody" color="textSecondary">
        {goal.reached ? 'היעד היומי הושלם!' : `עוד ${goal.left} XP ליעד היומי`}
      </AppText>
    </Card>
  );
}

function PathRow({ step, index, onOpen }: { step: PathStep; index: number; onOpen: (lessonId: string, i: number) => void }) {
  const { theme } = useTheme();
  const c = theme.colors;
  const status = useAppStore((s) => stepStatus(s.path, index));
  const best = useAppStore((s) => (step.kind === 'lesson' ? s.lessonProgress[step.lessonId]?.bestAccuracy : undefined));

  const isLesson = step.kind === 'lesson';
  const lessonId = isLesson ? step.lessonId : '';
  const title = isLesson
    ? `שיעור ${lessonId.split('.l')[1] ?? ''}`
    : `נקודת ביקורת: ${getUnit(step.unitId)?.titleHe ?? ''}`;
  const tappable = isLesson && status !== 'locked';
  const stateLabel =
    status === 'done'
      ? best !== undefined
        ? `הושלם · דיוק ${Math.round(best * 100)}%`
        : 'הושלם'
      : status === 'current'
        ? isLesson
          ? 'השיעור הבא'
          : 'בקרוב'
        : 'נעול';
  const testID = `lesson-row-${isLesson ? lessonId : `checkpoint-${step.kind === 'checkpoint' ? step.unitId : ''}`}`;

  return (
    <Pressable
      testID={testID}
      disabled={!tappable}
      onPress={() => isLesson && onOpen(lessonId, index)}
      accessibilityRole={tappable ? 'button' : undefined}
      accessibilityState={{ disabled: !tappable }}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.space.s4,
        minHeight: 64,
        paddingHorizontal: theme.space.s4,
        borderRadius: theme.radius.lg,
        borderWidth: 2,
        borderColor: status === 'current' ? c.primary : c.border,
        backgroundColor: status === 'done' ? c.successSoft : status === 'current' ? c.primarySoft : c.bgSunken,
        opacity: status === 'locked' ? 0.65 : 1,
      }}
    >
      <AppText variant="heH2">{status === 'done' ? '✓' : status === 'current' ? '●' : '🔒'}</AppText>
      <View style={{ flex: 1 }}>
        <AppText variant="heBodyStrong">{title}</AppText>
        <AppText variant="heBody" color="textSecondary">
          {stateLabel}
        </AppText>
      </View>
    </Pressable>
  );
}

export default function LearnScreen() {
  const { theme } = useTheme();
  const open = useOpenLesson();
  const steps = useAppStore((s) => s.steps);
  const [notice, setNotice] = useState<Notice>(null);

  const onContinue = () => {
    const state = useAppStore.getState();
    const action = state.continueAction();
    setNotice(null);

    const openCurrent = () => {
      const i = state.path.nextIndex;
      const cur = state.steps[i];
      if (!cur) return setNotice({ kind: 'finished' });
      if (cur.kind === 'lesson') return open(cur.lessonId, i);
      setNotice({ kind: 'checkpoint' });
    };

    switch (action.kind) {
      case 'lesson':
        return open(action.lessonId, state.path.nextIndex);
      case 'review':
        // Review arrives in the next milestone: say so, then carry on with the next lesson.
        setNotice({ kind: 'review' });
        return openCurrent();
      case 'checkpoint':
        return setNotice({ kind: 'checkpoint' });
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
      <View style={{ gap: theme.space.s5 }}>
        <StatsCard />

        <Button testID="continue-path" title="המשך" onPress={onContinue} fullWidth />

        {notice?.kind === 'review' && (
          <Card variant="soft" testID="notice-review">
            <AppText variant="heBody">חזרה על מילים תגיע בגרסה הבאה. בינתיים ממשיכים לשיעור הבא.</AppText>
          </Card>
        )}
        {notice?.kind === 'checkpoint' && (
          <Card variant="soft" testID="notice-checkpoint">
            <AppText variant="heH3">בקרוב</AppText>
            <AppText variant="heBody">נקודת הביקורת (שיחה עם אבו סמיר) תגיע בגרסה הבאה.</AppText>
          </Card>
        )}
        {notice?.kind === 'finished' && (
          <Card variant="soft" testID="notice-finished">
            <AppText variant="heH3">כל הכבוד!</AppText>
            <AppText variant="heBody">סיימת את כל השיעורים שקיימים כרגע. עוד תוכן בדרך.</AppText>
          </Card>
        )}

        {groups.map((g) => {
          const unit = getUnit(g.unitId);
          return (
            <View key={g.unitId} style={{ gap: theme.space.s3 }}>
              <View style={{ gap: theme.space.s1, marginTop: theme.space.s4 }}>
                <AppText variant="heH2">{unit?.titleHe ?? g.unitId}</AppText>
                {unit?.goalHe ? (
                  <AppText variant="heBody" color="textSecondary">
                    {unit.goalHe}
                  </AppText>
                ) : null}
              </View>
              {g.items.map(({ step, index }) => (
                <PathRow key={index} step={step} index={index} onOpen={open} />
              ))}
            </View>
          );
        })}
      </View>
    </Screen>
  );
}
