import { toLocalDay } from '@app/core';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useCallback, useEffect, useState } from 'react';
import { AppState, I18nManager, Platform } from 'react-native';

import { appVersion, contentDownloadsEnabled, deviceTimeZone, onConnectionChange, onNetworkBack, setReportTransport, setReviewStepsEnabled, setSectionRefreshEnabled, setSyncTransport, useAppStore } from '@/data';
import { accountAvailable, reportTransport, syncTransport, useAccountStore } from '@/features/account';
import { LaunchSplash } from '@/features/boot/LaunchSplash';
import { InitError } from '@/features/boot/InitError';
import { useNudgeFetching } from '@/features/friends/useNudges';
import { installErrorHandlers } from '@/features/errors/install';
import { installUsage, sendUsageIfDue, usageSendingAvailable } from '@/features/usage/usage';
import { reportError } from '@/features/errors/report';
import { e2ePlain } from '@/features/lesson/e2e';
import { cancelReminder, scheduleDailyReminder } from '@/features/reminder/reminder';
import { reminderSync, studiedToday } from '@/features/reminder/reminderLogic';
import { ReportHost } from '@/features/reports/ReportHost';
import { AppFrame, ThemeProvider, useAppFonts } from '@/ui';

SplashScreen.preventAutoHideAsync().catch(() => {});

// Expo Router's error boundary for the whole app: a retry screen instead of a crash, and the failure is reported.
export { ErrorBoundary } from '@/features/errors/ErrorBoundary';
// Uncaught errors and unhandled promise rejections, reported once and then handled as before.
installErrorHandlers();
// ADR 0029: tells the data layer whether this build sends anonymous usage data at all (a release build with a backend).
installUsage();
// The web e2e harness plays the authored path only: no section refresh before the next section (ADR 0009 §3).
setSectionRefreshEnabled(!e2ePlain);
// ... and no review steps inside a unit (ADR 0019 §2).
setReviewStepsEnabled(!e2ePlain);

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
  const initError = useAppStore((s) => s.initError);
  const themePref = useAppStore((s) => s.prefs.theme);
  const reminderEnabled = useAppStore((s) => s.prefs.reminderEnabled);
  const reminderTime = useAppStore((s) => s.prefs.reminderTime);
  // Studied today: today's reminder is not sent (re-planned after each session, when this turns true).
  const studied = useAppStore((s) => studiedToday(s, toLocalDay(new Date(), deviceTimeZone())));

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

  // Sync (ADR 0007 §3): the data layer gets its HTTP client from the account feature (it never imports it), and is told
  // when a sync is worth trying: the app becomes active (at most every 2 minutes, the store throttles it) and the network
  // comes back. The other triggers (after the start, after a session, "sync now") live in the store. Nothing here waits
  // for the network or shows anything: a build without accounts, or a guest, syncs nothing.
  useEffect(() => {
    if (!ready || !accountAvailable) return;
    setSyncTransport(syncTransport, { appVersion });
    setReportTransport(reportTransport); // problem reports (ADR 0011) go through the same API client
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') void useAppStore.getState().syncNow('foreground');
    });
    const stopNetwork = onNetworkBack(() => void useAppStore.getState().syncNow('network'));
    return () => {
      appState.remove();
      stopNetwork();
      setSyncTransport(null);
      setReportTransport(null);
    };
  }, [ready]);

  // Anonymous usage data (ADR 0029 §2-§4): the finished days of the usage log go to our Worker, at most once a day, when
  // the app starts or comes back to the front. Guests included; the learner's switch (Settings) is checked by the sender.
  // The request carries no account and no token, so it does not go through the sync transport.
  useEffect(() => {
    if (!ready || !usageSendingAvailable()) return;
    sendUsageIfDue();
    const appState = AppState.addEventListener('change', (state) => {
      if (state === 'active') sendUsageIfDue();
    });
    return () => appState.remove();
  }, [ready]);

  // Content packs (docs/screens/offline-storage.md §5): a download that waited for the network or for Wi-Fi starts
  // when the connection changes, not only at the next lesson. Nothing listens in a build without downloads (web).
  useEffect(() => {
    if (!ready || !contentDownloadsEnabled()) return;
    return onConnectionChange((connection) => useAppStore.getState().retryWaitingDownloads(connection));
  }, [ready]);

  // Nudges from friends (ADR 0010 §2): fetched for a signed-in learner who has them on; a guest makes no request.
  useNudgeFetching(ready);

  // Accounts are optional: read the saved session once the app is usable (local storage only, never the network;
  // the profile refreshes in the background). A build without a backend settles at 'unavailable' and does nothing.
  useEffect(() => {
    if (!ready) return;
    useAccountStore.getState().init().catch((e) => console.warn('[account] init failed', e));
  }, [ready]);

  // Re-sync the local reminders whenever the app is ready, the setting changes, the learner has studied today, and every
  // time the app comes back to the foreground: today's reminder is dropped once there is nothing left to remind about,
  // and the 30-day window moves forward with each opening, so an active learner never runs out (it stops only after a
  // month without opening the app). On the foreground the day is refreshed first, so "studied today" is not yesterday's.
  useEffect(() => {
    if (!ready) return;
    const sync = () => {
      const s = useAppStore.getState();
      const plan = reminderSync({
        enabled: s.prefs.reminderEnabled,
        time: s.prefs.reminderTime,
        studiedToday: studiedToday(s, toLocalDay(new Date(), deviceTimeZone())),
      });
      (plan.action === 'schedule'
        ? scheduleDailyReminder(plan.time, { requestPermission: false, studiedToday: plan.studiedToday })
        : cancelReminder()
      ).catch((e) => console.warn('[reminder] sync failed', e));
    };
    sync();
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') return;
      useAppStore
        .getState()
        .refreshDay()
        .catch((e) => console.warn('[refreshDay] failed', e))
        .then(sync);
    });
    return () => sub.remove();
  }, [ready, reminderEnabled, reminderTime, studied]);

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

  // If loading the saved progress fails, show a retry screen instead of a blank app behind the splash.
  // `init()` clears `initError` while it retries, so remember the last message and the retry itself to avoid a blank flash.
  const [retrying, setRetrying] = useState(false);
  const [lastError, setLastError] = useState('');
  useEffect(() => {
    if (initError !== undefined) {
      setLastError(initError);
      reportError('init', { name: 'InitError', message: initError });
    }
  }, [initError]);
  const retry = useCallback(() => {
    setRetrying(true);
    useAppStore
      .getState()
      .init()
      .catch((e) => console.warn('[init] retry failed', e))
      .finally(() => setRetrying(false));
  }, []);

  const fontsOk = fontsLoaded || !!fontError;
  const appReady = ready && fontsOk;
  const showInitError = !ready && fontsOk && (initError !== undefined || retrying);
  // On a phone the native splash stays until the launch overlay is drawn over it (LaunchSplash hides it); the web has none.
  const [launching, setLaunching] = useState(Platform.OS !== 'web');
  const launchDone = useCallback(() => setLaunching(false), []);
  useEffect(() => {
    if (showInitError || (appReady && !launching)) SplashScreen.hideAsync().catch(() => {});
  }, [appReady, showInitError, launching]);

  if (showInitError) {
    return (
      <ThemeProvider scheme={themePref === 'system' ? undefined : themePref}>
        <InitError message={initError ?? lastError} busy={retrying} onRetry={retry} />
      </ThemeProvider>
    );
  }

  if (!appReady) return null;

  return (
    <ThemeProvider scheme={themePref === 'system' ? undefined : themePref}>
      <ReportHost>
        <AppFrame>
        <Stack screenOptions={{ headerShown: false }}>
          {/* The one-time "save your progress" offer after the first lesson is a sheet over the screen below it (the mockup's `.ccard`). */}
          <Stack.Screen
            name="account/index"
            options={({ route }) =>
              (route.params as { from?: string } | undefined)?.from === 'first-lesson' ? { presentation: 'transparentModal', animation: 'fade' } : {}
            }
          />
        </Stack>
        </AppFrame>
      </ReportHost>
      {launching && <LaunchSplash onDone={launchDone} />}
    </ThemeProvider>
  );
}
