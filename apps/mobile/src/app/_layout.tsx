import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { I18nManager, Platform } from 'react-native';

import { useAppStore } from '@/data';
import { cancelReminder, scheduleDailyReminder } from '@/features/reminder/reminder';
import { ThemeProvider, useAppFonts } from '@/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

/**
 * The whole UI is Hebrew, so the layout is always RTL.
 * Native: `forceRTL` only takes effect after a native restart, so the very first launch after
 * install may still render LTR; every later launch is RTL. (`app.json` also sets `supportsRTL`/`forcesRTL`.)
 * Web: handled with `dir="rtl"` on <html> in an effect below.
 */
if (Platform.OS !== 'web') {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
} else if (typeof document !== 'undefined' && !document.querySelector('[data-hide-expo-fast-refresh]')) {
  // Expo's DevLoadingView (`.__expo_fast_refresh`) is a 42×42 #1B1D1E square:
  // position:fixed; bottom:8px; left:8px; z-index:9999. After bundle events it
  // often stays on screen and covers the tab bar / bottom button row.
  const style = document.createElement('style');
  style.setAttribute('data-hide-expo-fast-refresh', '');
  style.textContent = '.__expo_fast_refresh{display:none!important}';
  document.head.appendChild(style);
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useAppFonts();
  const ready = useAppStore((s) => s.ready);
  const themePref = useAppStore((s) => s.prefs.theme);
  const reminderEnabled = useAppStore((s) => s.prefs.reminderEnabled);
  const reminderTime = useAppStore((s) => s.prefs.reminderTime);

  useEffect(() => {
    useAppStore.getState().init().catch((e) => console.warn('[init] failed', e));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'he';
    }
  }, []);

  // Re-sync the local reminder whenever the app is ready or the setting changes (also reschedules on app start).
  useEffect(() => {
    if (!ready) return;
    (reminderEnabled ? scheduleDailyReminder(reminderTime, { requestPermission: false }) : cancelReminder()).catch((e) =>
      console.warn('[reminder] sync failed', e),
    );
  }, [ready, reminderEnabled, reminderTime]);

  const appReady = ready && (fontsLoaded || !!fontError);
  useEffect(() => {
    if (appReady) SplashScreen.hideAsync().catch(() => {});
  }, [appReady]);

  if (!appReady) return null;

  return (
    <ThemeProvider scheme={themePref === 'system' ? undefined : themePref}>
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
