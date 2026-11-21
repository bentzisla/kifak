import { AppText } from '@/ui';

import { goalPaceText } from './levelFormat';
import { useLevel } from './useLevel';

/**
 * Under a daily-goal picker (onboarding, Settings): what the picked goal means in time to the next level and to B2,
 * and the recommended goal (ADR 0028 §4). The time is the lessons left at that many minutes a day, each as long as the
 * learner's measured lesson (ADR 0029 §1).
 */
export function GoalPaceNote({ minutes, testID, center }: { minutes: number; testID?: string; center?: boolean }) {
  const est = useLevel(minutes);
  const text = goalPaceText(minutes, est);
  if (text === '') return null;
  return (
    <AppText testID={testID} variant="heSmall" color="textSecondary" style={center ? { textAlign: 'center' } : undefined}>
      {text}
    </AppText>
  );
}
