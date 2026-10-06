import { continueAction, continueLabel, stepIdOf, type ContinueAction } from '@app/core';
import { useMemo } from 'react';
import { View } from 'react-native';

import { course, getLesson, getUnit, sectionRefreshItems, useAppStore } from '@/data';
import { e2ePlain } from '@/features/lesson/e2e';
import { AppText, Button, useTheme } from '@/ui';

function unitIdOf(action: ContinueAction): string | undefined {
  if (action.kind === 'lesson') return action.lessonId.split('.')[0];
  if (action.kind === 'checkpoint') return action.unitId;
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

export function useContinueAction(): ContinueAction {
  const steps = useAppStore((s) => s.steps);
  const nextIndex = useAppStore((s) => s.path.nextIndex);
  const dueCount = useAppStore((s) => s.dueCount);
  // The same inputs as the store's `continueAction()`, so the caption always names where Continue really goes.
  const reviewPressure = useAppStore((s) => s.reviewPressure);
  const reviewedStepId = useAppStore((s) => s.reviewedStepId);
  const next = steps[nextIndex];
  const reviewDone = next !== undefined && stepIdOf(next) === reviewedStepId;
  return continueAction({ path: steps, state: { nextIndex }, dueReviewCount: dueCount, reviewPressure, reviewDone });
}

/**
 * What has to come before the next new step, if anything: the section refresh at the end of a section (ADR 0009 §3),
 * or the review Continue starts when enough items are due.
 */
export function useReviewFirst(): { kind: 'refresh'; count: number } | { kind: 'review' } | null {
  const steps = useAppStore((s) => s.steps);
  const path = useAppStore((s) => s.path);
  const cards = useAppStore((s) => s.cards);
  const lessonProgress = useAppStore((s) => s.lessonProgress);
  const action = useContinueAction();
  const count = useMemo(
    // The e2e harness plays the authored path only (see features/lesson/e2e.ts).
    () => (e2ePlain ? 0 : sectionRefreshItems({ steps, path, cards, lessonProgress }, new Date()).length),
    [steps, path, cards, lessonProgress],
  );
  if (count > 0) return { kind: 'refresh', count };
  return action.kind === 'review' ? { kind: 'review' } : null;
}

/** Primary Learn CTA: one Continue control plus a caption that names the next path step. */
export function ContinuePath({ onContinue }: { onContinue: () => void }) {
  const { theme } = useTheme();
  const includeSection0 = useAppStore((s) => s.prefs.includeSection0);
  const action = useContinueAction();
  const unitId = unitIdOf(action);
  const unit = unitId ? getUnit(unitId) : undefined;
  const lesson = action.kind === 'lesson' ? getLesson(action.lessonId) : undefined;
  const first = useReviewFirst();
  const label =
    first?.kind === 'refresh'
      ? {
          caption: 'רענון סוף הסקשן',
          detail: `${first.count} מילים שלא תרגלתם מזמן`,
          accessibilityLabel: 'המשך, רענון סוף הסקשן',
        }
      : continueLabel(action, {
          lessonType: lesson?.type,
          unitTitleHe: unit?.titleHe,
          unitNumber: unitId ? unitNumberOf(unitId, includeSection0) : undefined,
        });

  if (!label) return null;

  return (
    <View style={{ gap: theme.space.s2 }} testID="continue-block">
      <Button
        testID="continue-path"
        title="המשך"
        onPress={onContinue}
        fullWidth
        accessibilityLabel={label.accessibilityLabel}
      />
      <AppText variant="heSmall" color="textSecondary" testID="continue-caption" style={{ textAlign: 'center' }}>
        {label.caption}
      </AppText>
      {label.detail ? (
        <AppText variant="heCaption" color="textTertiary" testID="continue-detail" style={{ textAlign: 'center' }}>
          {label.detail}
        </AppText>
      ) : null}
    </View>
  );
}
