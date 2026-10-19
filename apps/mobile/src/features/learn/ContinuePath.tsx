import { continueAction, type ContinueAction } from '@app/core';
import { useMemo } from 'react';
import { View } from 'react-native';

import { course, getLesson, reviewStepState, sectionRefreshState, useAppStore } from '@/data';
import { rowFromRight } from '@/features/lesson/components/layout';
import { AppText, Button, Card, useTheme } from '@/ui';

import { HERO_CAPTION, heroSubtitle, heroTitle, waitingLine } from './continueHero';
import { GoalRing } from './GoalRing';

function unitIdOf(action: ContinueAction): string | undefined {
  if (action.kind === 'lesson') return action.lessonId.split('.')[0];
  if (action.kind === 'checkpoint' || action.kind === 'review') return action.unitId;
  return undefined;
}

/** Planned unit number (section 0 is 0; later units count from 1). */
export function unitNumberOf(unitId: string, includeSection0: boolean): number | undefined {
  let n = 0;
  for (const s of course.course.sections) {
    if (!includeSection0 && s.id === 0) continue;
    for (const u of s.units) {
      if (s.id === 0) {
        if (u.id === unitId) return 0;
        continue;
      }
      n += 1;
      if (u.id === unitId) return n;
    }
  }
}

/**
 * The same decision as the store's `continueAction()` (core's `continueAction` over the section refresh gate, ADR 0009
 * §3), from the store fields it reads, so the caption always names where Continue really goes and the screen follows
 * every change of them.
 */
export function useContinueAction(): ContinueAction {
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const cards = useAppStore((s) => s.cards);
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const sectionRefreshes = useAppStore((s) => s.sectionRefreshes);
  return useMemo(
    () => {
      const input = { steps, path, cards, lessonProgress, sectionRefreshes };
      const now = new Date();
      return continueAction({ path: steps, state: path, sectionRefresh: sectionRefreshState(input, now).gate, reviewStep: reviewStepState(input, now).gate });
    },
    [steps, path, cards, lessonProgress, sectionRefreshes],
  );
}

/**
 * What has to come before the next new step, with its number of items, or null: the section refresh (ADR 0009 §3) or a
 * review step inside the unit (ADR 0019 §2, with the step id of the lesson it follows).
 */
export function useReviewFirst(): { kind: 'refresh'; count: number } | { kind: 'review'; count: number; stepId: string } | null {
  const action = useContinueAction();
  if (action.kind === 'refresh') return { kind: 'refresh', count: action.count };
  if (action.kind === 'review') return { kind: 'review', count: action.count, stepId: action.stepId };
  return null;
}

/**
 * Primary Learn CTA, a hero card: the next step (caption, title, unit and minutes), the daily-goal ring at the end, a
 * line that says what is waiting (`waitingLine`), and one full-width Continue button underneath. `testID="continue-path"` stays on the button the e2e presses.
 */
export function ContinuePath({ onContinue }: { onContinue: () => void }) {
  const { theme } = useTheme();
  const includeSection0 = useAppStore((s) => s.prefs.includeSection0);
  const todayXp = useAppStore((s) => s.todayXp);
  const goalXp = useAppStore((s) => s.goalXp);
  const dueCount = useAppStore((s) => s.dueCount);
  const action = useContinueAction();
  const unitId = unitIdOf(action);
  const lesson = action.kind === 'lesson' ? getLesson(action.lessonId) : undefined;

  // The path is finished and nothing is due: LearnScreen shows the "כל הכבוד" notice instead.
  if (action.kind === 'finished') return null;

  const unitNumber = unitId ? unitNumberOf(unitId, includeSection0) : undefined;
  const title = heroTitle(action, { lessonType: lesson?.type });
  const subtitle = heroSubtitle(action.kind, { unitNumber, refreshCount: action.kind === 'refresh' || action.kind === 'review' ? action.count : undefined });
  const waiting = waitingLine(action.kind, dueCount);

  return (
    <Card variant="raised" style={{ gap: theme.space.s4 }} testID="continue-block">
      <View style={{ flexDirection: rowFromRight, alignItems: 'center', gap: theme.space.s4 }}>
        <View style={{ flex: 1, gap: theme.space.s1 }}>
          <AppText variant="heCaption" color="textSecondary">
            {HERO_CAPTION}
          </AppText>
          <AppText variant="heH2" testID="continue-caption">
            {title}
          </AppText>
          <AppText variant="heSmall" color="textSecondary" testID="continue-detail">
            {subtitle}
          </AppText>
        </View>
        <GoalRing todayXp={todayXp} goalXp={goalXp} />
      </View>
      {/* What is waiting, in words (ADR 0016 §3): the due reviews, then the step Continue starts. */}
      {waiting ? (
        <AppText variant="heSmall" color="textSecondary" testID="continue-waiting">
          {waiting}
        </AppText>
      ) : null}
      <Button
        testID="continue-path"
        title="המשך"
        size="lg"
        onPress={onContinue}
        fullWidth
        accessibilityLabel={`המשך, ${title}, ${subtitle}`}
      />
    </Card>
  );
}
