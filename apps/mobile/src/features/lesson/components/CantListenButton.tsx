import { heG } from '@app/core';
import { Pressable, StyleSheet } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, space } from '@/ui';

/** "I can't listen now": the player drops the remaining listening exercises (they don't count toward accuracy). */
export function CantListenButton({ onPress, disabled }: { onPress?: () => void; disabled: boolean }) {
  const gender = useAppStore((s) => s.prefs.addressGender);
  if (!onPress || disabled) return null;
  return (
    <Pressable testID="cant-listen" accessibilityRole="button" onPress={onPress} style={styles.ghost}>
      <AppText variant="heSmall" color="primary">
        {heG('לא {יכול|יכולה} להקשיב עכשיו', gender)}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  ghost: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: space.s5 },
});
