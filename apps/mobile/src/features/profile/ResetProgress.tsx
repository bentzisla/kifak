import { useState } from 'react';
import { Modal, View } from 'react-native';

import { useAppStore } from '@/data';
import { AppText, Button, useTheme } from '@/ui';

export function ResetProgress() {
  const { theme } = useTheme();
  const resetProgress = useAppStore((s) => s.resetProgress);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);

  const close = () => setStep(0);
  const confirm = async () => {
    setBusy(true);
    try {
      await resetProgress();
    } finally {
      setBusy(false);
      close();
    }
  };

  return (
    <>
      <Button testID="reset-progress" title="איפוס התקדמות" variant="secondary" size="sm" onPress={() => setStep(1)} />
      <Modal visible={step !== 0} transparent animationType="fade" onRequestClose={close}>
        <View
          style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'center', padding: 24 }}
        >
          <View style={{ backgroundColor: theme.colors.surface, borderRadius: 20, padding: 20, gap: 12 }}>
            {step === 1 ? (
              <>
                <AppText variant="heH3">לאפס את ההתקדמות?</AppText>
                <AppText color="textSecondary">
                  הרצף, ה-XP, השיעורים שהושלמו וההגדרות יימחקו מהמכשיר הזה.
                </AppText>
                <Button testID="reset-continue" title="המשך" variant="danger" onPress={() => setStep(2)} />
                <Button title="ביטול" variant="ghost" onPress={close} />
              </>
            ) : (
              <>
                <AppText variant="heH3">בטוחים לגמרי?</AppText>
                <AppText color="textSecondary">אי אפשר לשחזר את ההתקדמות אחרי האיפוס.</AppText>
                <Button
                  testID="reset-confirm"
                  title="כן, לאפס הכול"
                  variant="danger"
                  loading={busy}
                  onPress={confirm}
                />
                <Button title="ביטול" variant="ghost" onPress={close} />
              </>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}
