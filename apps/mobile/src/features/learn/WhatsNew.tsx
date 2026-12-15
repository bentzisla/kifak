import { heG } from '@app/core';
import { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { appVersion, pendingWhatsNew, useAppStore, whatsNew, whatsNewItems } from '@/data';
import { mkFont, mkLine, mkRadius,  AppText, Button, SheetGrabber, SheetRise, fonts, mk, useTheme } from '@/ui';
import { textAlignStart } from '@/features/lesson/components/layout';

/**
 * One-time "What's new" sheet after the installed version changes. A brand-new install records the version at the
 * end of onboarding, so it never sees this. It lists the learner-facing entries since the last version the learner
 * saw (a learner who skipped updates sees all of them); when there is none, the version is recorded silently (D9).
 */
export function WhatsNew() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const ready = useAppStore((s) => s.ready);
  const onboarded = useAppStore((s) => s.prefs.onboarded);
  const lastSeen = useAppStore((s) => s.prefs.lastSeenVersion);
  const updatePrefs = useAppStore((s) => s.updatePrefs);
  const [open, setOpen] = useState(false);
  // Taken when the sheet opens: closing records appVersion, which must not empty the list while the sheet fades out.
  const [items, setItems] = useState<string[]>([]);

  const changed = ready && onboarded && lastSeen !== appVersion;

  useEffect(() => {
    if (!changed) return;
    const pending = whatsNewItems(pendingWhatsNew(whatsNew, lastSeen, appVersion));
    if (pending.length) {
      setItems(pending);
      setOpen(true);
    } else void updatePrefs({ lastSeenVersion: appVersion });
  }, [changed, lastSeen, updatePrefs]);

  const close = () => {
    setOpen(false);
    void updatePrefs({ lastSeenVersion: appVersion });
  };

  if (!items.length) return null;
  const c = theme.colors;
  const gender = useAppStore.getState().prefs.addressGender;
  return (
    <Modal visible={open} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      {/* The mockup's "מה חדש": a sheet from the bottom over Today, with a highlighter tag for the version. */}
      <View style={{ flex: 1, backgroundColor: c.scrim, justifyContent: 'flex-end' }}>
        <Pressable accessibilityElementsHidden importantForAccessibility="no" style={{ position: 'absolute', top: 0, bottom: 0, start: 0, end: 0 }} onPress={close} />
        <SheetRise
          testID="whats-new"
          accessibilityViewIsModal
          style={{ backgroundColor: c.surfaceRaised, borderTopLeftRadius: mkRadius(30), borderTopRightRadius: mkRadius(30), paddingHorizontal: mk(16), paddingTop: mk(12), paddingBottom: mk(16) + insets.bottom, gap: mk(8), maxHeight: '85%', width: '100%', maxWidth: 560, alignSelf: 'center' }}
        >
          <SheetGrabber />
          <View style={{ alignSelf: 'flex-start', borderRadius: 999, paddingHorizontal: mk(9), paddingVertical: mk(2), backgroundColor: c.mark }}>
            <Text style={{ fontFamily: fonts.fontUi[700], fontSize: mkFont(12), lineHeight: mkLine(17), letterSpacing: 0.5, color: c.onMark }}>{`גרסה ${appVersion.split('.').slice(0, 2).join('.')}`}</Text>
          </View>
          <AppText accessibilityRole="header" style={{ fontFamily: fonts.fontUi[900], fontSize: mkFont(19), lineHeight: mkLine(27), color: c.text, textAlign: textAlignStart }}>
            מה חדש
          </AppText>
          {/* A long list scrolls inside the sheet; the button below always stays on screen (Ben, 1.9.68). */}
          {items.length ? (
            <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={{ gap: mk(8) }} testID="whats-new-list">
              {items.map((item) => {
                const { title, body } = splitItem(heG(item, gender));
                return (
                  <View key={item} testID="whats-new-item">
                    {title ? <AppText style={{ fontFamily: fonts.fontUi[800], fontSize: mkFont(13.5), lineHeight: mkLine(20), color: c.text, textAlign: textAlignStart }}>{title}</AppText> : null}
                    <AppText style={{ fontFamily: fonts.fontUi[400], fontSize: mkFont(12.5), lineHeight: mkLine(18), color: c.textSecondary, textAlign: textAlignStart }}>{body}</AppText>
                  </View>
                );
              })}
            </ScrollView>
          ) : null}
          <View style={{ marginTop: mk(4) }}>
            <Button testID="whats-new-close" title="סגירה" onPress={close} fullWidth />
          </View>
        </SheetRise>
      </View>
    </Modal>
  );
}

/** "Title: the rest" becomes a heavy title over a quiet line (the mockup's `.gnew`); an item without a short lead stays one line. */
export function splitItem(item: string): { title: string | null; body: string } {
  const i = item.indexOf(': ');
  if (i > 0 && i <= 32 && !item.slice(0, i).includes('{')) return { title: item.slice(0, i), body: item.slice(i + 2) };
  return { title: null, body: item };
}
