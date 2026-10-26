import { useEffect, useState } from 'react';
import { Modal, View } from 'react-native';

import { AppText, Button, Card, Icon, useTheme } from '@/ui';
import { Choice } from '@/features/onboarding/Choice';

import { copy } from './copy';

/**
 * The sign-out confirmation (docs/screens/account.md §3.6): keep this device's progress (the default; the learner
 * carries on as a guest) or remove it from this device. Removing warns first when something has not reached the
 * account yet (`unsynced`): what is left is sent as the learner confirms, but that needs the network. When it could not
 * all be sent, nothing is removed and the modal stays open saying so (`notSent`, audit DATA-02).
 */
export function SignOutModal({
  visible,
  busy,
  unsynced,
  notSent,
  onCancel,
  onConfirm,
}: {
  visible: boolean;
  busy: boolean;
  /** Some activity has not been sent to the account yet (`unsyncedCount > 0`). */
  unsynced: boolean;
  /** The last "remove" was refused: events are left unsent (`unsent`, or null when not known). Null: no refusal shown. */
  notSent: { unsent: number | null } | null;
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
        <View style={{ backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.xl, padding: theme.space.s6, gap: theme.space.s4 }} accessibilityViewIsModal>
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
          {notSent && removeLocal ? (
            <Card variant="soft" accessibilityLiveRegion="assertive" testID="signout-not-sent" style={{ backgroundColor: theme.colors.warningSoft, flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
              <View style={{ paddingTop: 3 }}>
                <Icon name="info" size={20} color="onWarningSoft" />
              </View>
              <AppText variant="heBody" color="onWarningSoft" style={{ flex: 1 }}>
                {copy.signOut.notSent(notSent.unsent)}
              </AppText>
            </Card>
          ) : removeLocal && unsynced ? (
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
