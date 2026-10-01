import { useFonts } from 'expo-font';
import {
  Rubik_400Regular,
  Rubik_500Medium,
  Rubik_700Bold,
  Rubik_800ExtraBold,
} from '@expo-google-fonts/rubik';
import {
  NotoNaskhArabic_500Medium,
  NotoNaskhArabic_700Bold,
} from '@expo-google-fonts/noto-naskh-arabic';

/**
 * useAppFonts: loads all required fonts (Rubik UI and Noto Naskh Arabic).
 * Returns [fontsLoaded, fontError] like expo-font's useFonts.
 * Call this early in your app (e.g., before hiding splash screen).
 */
export function useAppFonts() {
  return useFonts({
    // Rubik weights for Hebrew UI
    Rubik_400Regular,
    Rubik_500Medium,
    Rubik_700Bold,
    Rubik_800ExtraBold,
    // Noto Naskh Arabic weights for Arabic content
    NotoNaskhArabic_500Medium,
    NotoNaskhArabic_700Bold,
  });
}
