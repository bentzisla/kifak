import { useFonts } from 'expo-font';
// One import per weight: the package index requires every weight (audit PERF, fonts.ts), these ship only the six used.
import { Heebo_400Regular } from '@expo-google-fonts/heebo/400Regular';
import { Heebo_500Medium } from '@expo-google-fonts/heebo/500Medium';
import { Heebo_600SemiBold } from '@expo-google-fonts/heebo/600SemiBold';
import { Heebo_700Bold } from '@expo-google-fonts/heebo/700Bold';
import { Heebo_800ExtraBold } from '@expo-google-fonts/heebo/800ExtraBold';
import { Heebo_900Black } from '@expo-google-fonts/heebo/900Black';
import { NotoSansArabic_500Medium } from '@expo-google-fonts/noto-sans-arabic/500Medium';
import { NotoSansArabic_700Bold } from '@expo-google-fonts/noto-sans-arabic/700Bold';

/**
 * useAppFonts: loads Heebo (the one Hebrew UI family, 400–900; Ben chose it over Rubik on 2026-11-05) and Noto Sans
 * Arabic (the one Arabic face; Ben chose it on 2026-12-19 over Noto Naskh Arabic, IBM Plex Sans Arabic and Readex Pro:
 * Naskh read as old-fashioned and too big).
 * Returns [fontsLoaded, fontError] like expo-font's useFonts. Call this early in your app (e.g., before hiding splash screen).
 */
export function useAppFonts() {
  return useFonts({
    Heebo_400Regular,
    Heebo_500Medium,
    Heebo_600SemiBold,
    Heebo_700Bold,
    Heebo_800ExtraBold,
    Heebo_900Black,
    NotoSansArabic_500Medium,
    NotoSansArabic_700Bold,
  });
}
