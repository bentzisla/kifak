import { heG } from '@app/core';

import { useAppStore } from '@/data';

import { BarSlotLink } from './BottomBar';

/** "I can't listen now": the player drops the remaining listening exercises (they don't count toward accuracy). In the bar (R7). */
export function CantListenButton({ onPress, disabled }: { onPress?: () => void; disabled: boolean }) {
  const gender = useAppStore((s) => s.prefs.addressGender);
  if (!onPress || disabled) return null;
  return <BarSlotLink label={heG('לא {יכול|יכולה} להקשיב עכשיו', gender)} testID="cant-listen" onPress={onPress} />;
}
