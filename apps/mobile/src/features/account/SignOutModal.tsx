import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';

import { AppText, Button, Card, Icon, useTheme } from '@/ui';
import { Choice } from '@/features/onboarding/Choice';

import { copy } from './copy';

/**
 * The sign-out confirmation (docs/screens/account.md §3.6): keep this device's progress (the default; the learner
 * carries on as a guest) or remove it from this device. Removing warns first, because nothing is synced to the
 * account yet: until the sync engine exists every bit of progress counts as "not yet saved".
 */
export function SignOutModal({
  visible,
  busy,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  busy: boolean;
  onCancel: () => void;
  /** `removeLocal`: also reset this device's progress after signing out. */
  onConfirm: (removeLocal: boolean) => void;
}) {
  const { theme } = useTheme();
  const [removeLocal, setRemoveLocal] = useState(false);
  useEffect(() => {
    if (visible) setRemoveLocal(false); // "keep" is the default every time it opens
  }, [visible]);

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={busy ? undefined : onCancel}>
      <View style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'center', padding: theme.space.s7 }}>
        <View style={{ backgroundColor: theme.colors.surface, borderRadius: 20, padding: theme.space.s6, gap: theme.space.s4 }} accessibilityViewIsModal>
          <AppText variant="heH3" accessibilityRole="header" testID="signout-title">
            {copy.signOut.title}
          </AppText>
          <AppText variant="heBody" color="textSecondary">
            {copy.signOut.body}
          </AppText>
          <Choice
            testID="signout-keep"
            title={copy.signOut.keepTitle}
            subtitle={copy.signOut.keepNote}
            selected={!removeLocal}
            onPress={() => setRemoveLocal(false)}
          />
          <Choice
            testID="signout-remove"
            title={copy.signOut.removeTitle}
            subtitle={copy.signOut.removeNote}
            selected={removeLocal}
            onPress={() => setRemoveLocal(true)}
          />
          {removeLocal ? (
            <Card variant="soft" accessibilityLiveRegion="polite" style={{ backgroundColor: theme.colors.warningSoft, flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
              <View style={{ paddingTop: 3 }}>
                <Icon name="info" size={20} color="onWarningSoft" />
              </View>
              <AppText variant="heBody" color="onWarningSoft" style={{ flex: 1 }}>
                {copy.signOut.unsynced}
              </AppText>
            </Card>
          ) : null}
          <Button
            testID="signout-confirm"
            title={removeLocal ? copy.signOut.removeConfirm : copy.signOut.confirm}
            variant={removeLocal ? 'danger' : 'primary'}
            fullWidth
            loading={busy}
            onPress={() => onConfirm(removeLocal)}
          />
          <Button title={copy.signOut.cancel} variant="ghost" fullWidth disabled={busy} onPress={onCancel} testID="signout-cancel" />
        </View>
      </View>
    </Modal>
  );
}
