import { continueAction, continueLabel, type ContinueAction } from '@app/core';
import { View } from 'react-native';

import { course, getLesson, getUnit, useAppStore } from '@/data';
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
  return continueAction({ path: steps, state: { nextIndex }, dueReviewCount: dueCount, reviewPressure });
}

/** Primary Learn CTA: one Continue control plus a caption that names the next path step. */
export function ContinuePath({ onContinue }: { onContinue: () => void }) {
  const { theme } = useTheme();
  const includeSection0 = useAppStore((s) => s.prefs.includeSection0);
  const action = useContinueAction();
  const unitId = unitIdOf(action);
  const unit = unitId ? getUnit(unitId) : undefined;
  const lesson = action.kind === 'lesson' ? getLesson(action.lessonId) : undefined;
  const label = continueLabel(action, {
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
