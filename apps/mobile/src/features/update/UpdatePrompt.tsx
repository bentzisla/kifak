import type { AndroidRelease } from '@app/sync-protocol';
import Constants from 'expo-constants';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking, Modal, Platform, View } from 'react-native';

import { appVersion, useAppStore } from '@/data';
import { getRepo } from '@/data/stores';
import { readAccountConfig } from '@/features/account/config';
import { AppText, Button, Icon, useTheme } from '@/ui';

import { CHECK_INTERVAL_MS, fetchLatestRelease, megabytes, parseSnooze, UPDATE_SNOOZE_KEY, updateToOffer } from './offer';

const baseUrl = readAccountConfig(Constants.expoConfig?.extra, Platform.OS).baseUrl;
/** The Google Play build (`KIFAK_STORE=1`, app.config.js): Play updates it, and Play forbids any other update path. */
const storeBuild = (Constants.expoConfig?.extra as Record<string, unknown> | undefined)?.['storeBuild'] === true;

/**
 * "A new version is available" (Android builds outside Google Play only: the web app is always the newest, and Play updates its own build). Asks the
 * Worker's update channel on start and when the app comes back to the foreground, at most every CHECK_INTERVAL_MS, and
 * only after onboarding and the What's new sheet, so two sheets never stack. "Download" opens the APK's URL in the
 * browser, which downloads it for Android's installer; the APK is signed with the same key, so it installs over this
 * one and keeps the learner's progress. "Later" hides that version for SNOOZE_MS.
 */
export function UpdatePrompt() {
  const { theme } = useTheme();
  const ready = useAppStore((s) => s.ready);
  const onboarded = useAppStore((s) => s.prefs.onboarded);
  const whatsNewSeen = useAppStore((s) => s.prefs.lastSeenVersion === appVersion);
  const [offer, setOffer] = useState<AndroidRelease | null>(null);
  const lastCheck = useRef(0);

  const enabled = Platform.OS === 'android' && !__DEV__ && !storeBuild && baseUrl !== '' && ready && onboarded && whatsNewSeen;

  const check = useCallback(async () => {
    const now = Date.now();
    if (now - lastCheck.current < CHECK_INTERVAL_MS) return;
    lastCheck.current = now;
    const release = await fetchLatestRelease(baseUrl, fetch);
    const snooze = parseSnooze(await getRepo().getKv(UPDATE_SNOOZE_KEY));
    setOffer(updateToOffer(appVersion, release, snooze, Date.now()));
  }, []);

  useEffect(() => {
    if (!enabled) return;
    void check();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void check();
    });
    return () => sub.remove();
  }, [enabled, check]);

  if (!offer) return null;

  const later = () => {
    void getRepo().setKv(UPDATE_SNOOZE_KEY, JSON.stringify({ versionCode: offer.versionCode, atMs: Date.now() }));
    setOffer(null);
  };
  const download = () => {
    void Linking.openURL(`${baseUrl}${offer.apk}`);
    setOffer(null);
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={later}>
      <View style={{ flex: 1, backgroundColor: theme.colors.scrim, justifyContent: 'center', padding: theme.space.s7 }}>
        <View testID="update-prompt" style={{ backgroundColor: theme.colors.surfaceRaised, borderRadius: theme.radius.xl, padding: theme.space.s7, gap: theme.space.s4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: theme.space.s3 }}>
            <Icon name="download" size={22} color="primary" />
            <AppText variant="heH2" style={{ flex: 1 }}>יש גרסה חדשה</AppText>
            <AppText variant="heSmall" color="textSecondary">{`גרסה ${offer.version}`}</AppText>
          </View>
          <AppText>{`אפשר להוריד ולהתקין אותה עכשיו (${megabytes(offer.sizeBytes)}). ההתקדמות שלך נשמרת.`}</AppText>
          <AppText variant="heSmall" color="textSecondary">
            אחרי ההורדה פותחים את הקובץ ומאשרים התקנה. אם הטלפון שואל, מאשרים התקנה מהדפדפן.
          </AppText>
          <Button testID="update-download" title="להורדה" onPress={download} fullWidth />
          <Button testID="update-later" title="אחר כך" variant="ghost" onPress={later} fullWidth />
        </View>
      </View>
    </Modal>
  );
}
