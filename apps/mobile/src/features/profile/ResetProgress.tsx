import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Modal, View } from 'react-native';

import { useAppStore } from '@/data';
import { useAccountStore } from '@/features/account';
import { AppText, Button, useTheme } from '@/ui';

export function ResetProgress() {
  const { theme } = useTheme();
  const router = useRouter();
  const resetProgress = useAppStore((s) => s.resetProgress);
  // A learner who is signed in has a copy of the progress in the account: a plain reset on this device would not end
  // it, the next sync would bring it back. They get the two things that do something instead (docs/screens/account.md).
  const signedIn = useAccountStore((s) => s.status) === 'signed-in';
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [busy, setBusy] = useState(false);

  const close = () => setStep(0);
  const go = (path: '/account?from=profile' | '/account/remove') => {
    close();
    router.push(path);
  };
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
          <View style={{ backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.xl, padding: theme.space.s6, gap: theme.space.s4 }}>
            {signedIn ? (
              <>
                <AppText variant="heH3" accessibilityRole="header">
                  ההתקדמות שמורה בחשבון
                </AppText>
                <AppText color="textSecondary" testID="reset-signed-in-note">
                  איפוס במכשיר הזה לא יסיים אותה: ההתקדמות מגובה בחשבון, והיא תחזור למכשיר בסנכרון הבא.
                </AppText>
                <AppText color="textSecondary">
                  כדי להסיר אותה מהמכשיר הזה, התנתקו והסירו אותה משם. כדי למחוק גם את הגיבוי, מחקו את החשבון.
                </AppText>
                <Button testID="reset-sign-out" title="התנתקות והסרה מהמכשיר" onPress={() => go('/account?from=profile')} />
                <Button testID="reset-delete-account" title="מחיקת החשבון" variant="secondary" onPress={() => go('/account/remove')} />
                <Button title="ביטול" variant="ghost" onPress={close} />
              </>
            ) : step === 1 ? (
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
                <AppText variant="heH3">{'{בטוח|בטוחה} לגמרי?'}</AppText>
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
