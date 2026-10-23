import { Modal, StyleSheet, View } from 'react-native';

import { AppText, Button, radius, space, useTheme } from '@/ui';

interface Props {
  visible: boolean;
  /** At least one exercise was completed. */
  hasProgress: boolean;
  onStay: () => void;
  onLeave: () => void;
}

/** "לצאת מהשיעור?" confirm. Not dismissible by tapping the scrim (docs/screens/lesson-player.md §6). */
export function ExitDialog({ visible, hasProgress, onStay, onLeave }: Props) {
  const { theme } = useTheme();
  const c = theme.colors;
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onStay}>
      <View style={[styles.scrim, { backgroundColor: c.scrim }]}>
        <View testID="exit-dialog" accessibilityViewIsModal style={[styles.card, { backgroundColor: c.surfaceRaised }]}>
          <AppText variant="heH2" accessibilityRole="header" style={{ textAlign: 'auto' }}>
            לצאת מהשיעור?
          </AppText>
          <AppText variant="heBody" color="textSecondary" style={{ textAlign: 'auto' }}>
            {/* v1 deviation: progress is not snapshotted yet (docs §6 promises 24h), so don't promise it. */}
            {hasProgress ? 'ההתקדמות בשיעור הזה לא תישמר.' : 'לא {תפסיד|תפסידי} כלום.'}
          </AppText>
          <Button title="המשך השיעור" fullWidth testID="exit-stay" onPress={onStay} />
          <Button title="יציאה" variant="danger" fullWidth testID="exit-leave" onPress={onLeave} />
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: space.gutter },
  card: { width: '100%', maxWidth: 420, borderRadius: radius.xl, padding: space.s7, gap: space.s5 },
});
