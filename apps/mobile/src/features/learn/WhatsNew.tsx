import { heG } from '@app/core';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';

import { appVersion, changelog, useAppStore } from '@/data';
import { CollapseControl } from '@/features/whatsNew/CollapseControl';
import { useSessionOpen } from '@/features/whatsNew/sessionOpen';
import { AppText, Button, Icon, useTheme } from '@/ui';

/**
 * One-time "What's new" sheet after the installed version changes. A brand-new install records the version at the
 * end of onboarding, so it never sees this. A version without a changelog entry is recorded silently.
 */
export function WhatsNew() {
  const { theme } = useTheme();
  const ready = useAppStore((s) => s.ready);
  const onboarded = useAppStore((s) => s.prefs.onboarded);
  const lastSeen = useAppStore((s) => s.prefs.lastSeenVersion);
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const [open, setOpen] = useState(false);
  const [notesOpen, toggleNotes] = useSessionOpen('whats-new-modal', true);

  const entry = changelog.find((e) => e.version === appVersion);
  const changed = ready && onboarded && lastSeen !== appVersion;

  useEffect(() => {
    if (!changed) return;
    if (entry) setOpen(true);
    else void updatePrefs({ lastSeenVersion: appVersion });
  }, [changed, entry, updatePrefs]);

  const close = () => {
    setOpen(false);
    void updatePrefs({ lastSeenVersion: appVersion });
  };

  if (!entry) return null;
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={close}>
      <View style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'center', padding: theme.space.s7 }}>
        <View
          testID="whats-new"
          style={{ backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.xl, padding: theme.space.s7, gap: theme.space.s4, maxHeight: '85%' }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
            <Icon name="sparkles" size={22} color="primary" />
            <View style={{ flex: 1 }}>
              <CollapseControl
                title="מה חדש"
                variant="heH2"
                open={notesOpen}
                onToggle={toggleNotes}
                testID="whats-new-toggle"
              />
            </View>
            <AppText variant="heSmall" color="textSecondary">{`גרסה ${appVersion}`}</AppText>
          </View>
          {/* A long list scrolls inside the card; the button below always stays on screen (Ben, 1.9.68: the list ran
              past the bottom of the phone with no way to scroll). */}
          {notesOpen ? (
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: theme.space.s4 }} testID="whats-new-list">
              {entry.items.map((item) => (
                <View key={item} testID="whats-new-item" style={{ flexDirection: 'row', gap: theme.space.s3, alignItems: 'flex-start' }}>
                  <View style={{ paddingTop: 5 }}>
                    <Icon name="checkCircle" size={18} color="success" />
                  </View>
                  <AppText style={{ flex: 1 }}>{heG(item, useAppStore.getState().prefs.addressGender)}</AppText>
                </View>
              ))}
            </ScrollView>
          ) : null}
          <Button testID="whats-new-close" title="יופי, הבנתי" onPress={close} fullWidth />
        </View>
      </View>
    </Modal>
  );
}
