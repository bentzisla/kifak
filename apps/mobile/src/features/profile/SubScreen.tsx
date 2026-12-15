import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { startEdge } from '@/features/lesson/components/layout';
import { AppText, Icon, Screen, fonts, space } from '@/ui';

/**
 * The mockup's sub-screen of Me ("הרמה שלי", "הקול שלי", "השבוע שלך"): the name centred in heavy type, then the content.
 * The back mark is at the right edge pointing right, as on every screen (I56, Ben's decision 2026-11-21).
 */
export function SubScreen({ title, testID, children }: { title: string; testID?: string; children: ReactNode }) {
  const back = () => (router.canGoBack() ? router.back() : router.replace('/profile'));
  return (
    <Screen scroll>
      <View testID={testID} style={{ gap: space.s4 }}>
        <View style={styles.header}>
          <AppText accessibilityRole="header" style={styles.title}>
            {title}
          </AppText>
          <Pressable testID="sub-back" accessibilityRole="button" accessibilityLabel="אחורה" onPress={back} hitSlop={10} style={styles.back}>
            <Icon name="back" size={24} color="text" />
          </Pressable>
        </View>
        {children}
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  header: { height: 56, justifyContent: 'center', alignItems: 'center' },
  title: { fontFamily: fonts.fontUi[700], fontSize: 20, lineHeight: 28 },
  back: { position: 'absolute', [startEdge]: -12, top: 4, width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
});
