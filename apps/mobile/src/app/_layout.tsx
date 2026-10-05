import { toLocalDay } from '@app/core';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { AppState, I18nManager, Platform } from 'react-native';

import { deviceTimeZone, useAppStore } from '@/data';
import { cancelReminder, scheduleDailyReminder } from '@/features/reminder/reminder';
import { ThemeProvider, useAppFonts } from '@/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

/** Expo's DevLoadingView is a 42×42 #1B1D1E square (fixed, bottom-left, z-index 9999). */
function hideExpoFastRefreshBadge() {
  if (typeof document === 'undefined' || document.querySelector('[data-hide-expo-fast-refresh]')) return;
  const style = document.createElement('style');
  style.setAttribute('data-hide-expo-fast-refresh', '');
  style.textContent = '.__expo_fast_refresh{display:none!important}';
  document.head.appendChild(style);
}

/**
 * The whole UI is Hebrew, so the layout is always RTL.
 * Native: `forceRTL` only takes effect after a native restart, so the very first launch after
 * install may still render LTR; every later launch is RTL. (`app.json` also sets `supportsRTL`/`forcesRTL`.)
 * Web: handled with `dir="rtl"` on <html> in an effect below.
 */
if (Platform.OS !== 'web') {
  I18nManager.allowRTL(true);
  I18nManager.forceRTL(true);
} else {
  hideExpoFastRefreshBadge();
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
      hideExpoFastRefreshBadge();
    }
  }, []);

  // Re-sync the local reminder whenever the app is ready or the setting changes (also reschedules on app start).
  useEffect(() => {
    if (!ready) return;
    (reminderEnabled ? scheduleDailyReminder(reminderTime, { requestPermission: false }) : cancelReminder()).catch((e) =>
      console.warn('[reminder] sync failed', e),
    );
  }, [ready, reminderEnabled, reminderTime]);

  // Day-dependent state (today's XP, goal, streak, due count) goes stale while the app sits in the background or
  // across midnight: refresh when the app becomes active and when the local day changes while it is active.
  useEffect(() => {
    if (!ready) return;
    const refresh = () => useAppStore.getState().refreshDay().catch((e) => console.warn('[refreshDay] failed', e));
    const localDay = () => toLocalDay(new Date(), deviceTimeZone());
    let day = localDay();
    let timer: ReturnType<typeof setInterval> | undefined;
    const stopTimer = () => {
      if (timer !== undefined) clearInterval(timer);
      timer = undefined;
    };
    const startTimer = () => {
      stopTimer();
      timer = setInterval(() => {
        const now = localDay();
        if (now === day) return;
        day = now;
        void refresh();
      }, 60_000);
    };
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        day = localDay();
        void refresh();
        startTimer();
      } else {
        stopTimer();
      }
    });
    if (AppState.currentState === 'active') startTimer();
    return () => {
      sub.remove();
      stopTimer();
    };
  }, [ready]);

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
