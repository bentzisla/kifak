import { useFonts } from 'expo-font';
// One import per weight: the package index requires every weight (audit PERF, fonts.ts), these ship only the six used.
import { Heebo_400Regular } from '@expo-google-fonts/heebo/400Regular';
import { Heebo_500Medium } from '@expo-google-fonts/heebo/500Medium';
import { Heebo_600SemiBold } from '@expo-google-fonts/heebo/600SemiBold';
import { Heebo_700Bold } from '@expo-google-fonts/heebo/700Bold';
import { Heebo_800ExtraBold } from '@expo-google-fonts/heebo/800ExtraBold';
import { Heebo_900Black } from '@expo-google-fonts/heebo/900Black';
import {
  NotoNaskhArabic_500Medium,
  NotoNaskhArabic_700Bold,
} from '@expo-google-fonts/noto-naskh-arabic';

/**
 * useAppFonts: loads Heebo (the one Hebrew UI family, 400–900; Ben chose it over Rubik on 2026-11-05) and Noto Naskh
 * Arabic (the one Arabic face; Ben chose it over Scheherazade New on 2026-10-20).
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
    NotoNaskhArabic_500Medium,
    NotoNaskhArabic_700Bold,
  });
}
