import { useFonts } from 'expo-font';
import {
  Rubik_400Regular,
  Rubik_500Medium,
  Rubik_600SemiBold,
  Rubik_700Bold,
} from '@expo-google-fonts/rubik';
import {
  NotoNaskhArabic_500Medium,
  NotoNaskhArabic_700Bold,
} from '@expo-google-fonts/noto-naskh-arabic';

/**
 * useAppFonts: loads Rubik (the one Hebrew UI family, 400–700) and Noto Naskh Arabic (the one Arabic face; Ben chose it
 * over Scheherazade New on 2026-10-20, docs/plans/2026-10-ui-redesign.md §9).
 * Returns [fontsLoaded, fontError] like expo-font's useFonts. Call this early in your app (e.g., before hiding splash screen).
 */
export function useAppFonts() {
  return useFonts({
    Rubik_400Regular,
    Rubik_500Medium,
    Rubik_600SemiBold,
    Rubik_700Bold,
    NotoNaskhArabic_500Medium,
    NotoNaskhArabic_700Bold,
  });
}
