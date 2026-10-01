import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect } from 'react';
import { I18nManager, Platform } from 'react-native';

import { useAppStore } from '@/data';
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
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useAppFonts();
  const ready = useAppStore((s) => s.ready);

  useEffect(() => {
    useAppStore.getState().init().catch((e) => console.warn('[init] failed', e));
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      document.documentElement.dir = 'rtl';
      document.documentElement.lang = 'he';
    }
  }, []);

  const appReady = ready && (fontsLoaded || !!fontError);
  useEffect(() => {
    if (appReady) SplashScreen.hideAsync().catch(() => {});
  }, [appReady]);

  if (!appReady) return null;

  return (
    <ThemeProvider>
      <Stack screenOptions={{ headerShown: false }} />
    </ThemeProvider>
  );
}
