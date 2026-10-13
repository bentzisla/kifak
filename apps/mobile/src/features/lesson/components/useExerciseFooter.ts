import { useCallback, useEffect, useRef } from 'react';

import type { ExerciseProps } from '../types';

/**
 * Reports an exercise's bottom-bar button to the shell. `spec` is null while the exercise wants no button; `onPress` may
 * change on every render (the reported callback stays the same and calls the latest one), so the shell is only told when the
 * label, the disabled flag or the testID change.
 */
export function useExerciseFooter(
  setFooter: ExerciseProps['setFooter'],
  spec: { label: string; disabled?: boolean; testID?: string } | null,
  onPress: () => void,
): void {
  const latest = useRef(onPress);
  latest.current = onPress;
  const press = useCallback(() => latest.current(), []);
  const label = spec?.label;
  const disabled = spec?.disabled ?? false;
  const testID = spec?.testID;
  useEffect(() => {
    if (!setFooter) return;
    setFooter(label === undefined ? null : { label, disabled, testID, onPress: press });
  }, [setFooter, label, disabled, testID, press]);
}
