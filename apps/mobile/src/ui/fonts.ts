import { useEffect, useState } from 'react';
import * as Font from 'expo-font';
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
import {
  ScheherazadeNew_500Medium,
  ScheherazadeNew_700Bold,
} from '@expo-google-fonts/scheherazade-new';

import { arabicFaceStore } from './arabicFace';
import { ARABIC_FACE_SCALE, parseArabicFace, type ArabicFace } from './arabicFaceCore';

const ARABIC_FILES: Record<ArabicFace, { 500: number; 700: number }> = {
  naskh: { 500: NotoNaskhArabic_500Medium, 700: NotoNaskhArabic_700Bold },
  scheherazade: { 500: ScheherazadeNew_500Medium, 700: ScheherazadeNew_700Bold },
};

/** The family names that render one face regardless of the device choice (the side-by-side sample in Settings). */
export const ARABIC_SAMPLE_FAMILY: Record<ArabicFace, string> = {
  naskh: 'NotoNaskhArabic_500Medium',
  scheherazade: 'ScheherazadeNew_500Medium',
};

let current: ArabicFace = 'naskh';

/** The Arabic face loaded at startup (fixed for the app's lifetime; a change applies on the next start). */
export function currentArabicFace(): ArabicFace {
  return current;
}

/** Size factor of the loaded face, applied with `prefs.arabicScale` by `ArabicText` and inline Arabic in `AppText`. */
export function arabicFaceScale(): number {
  return ARABIC_FACE_SCALE[current];
}

/**
 * useAppFonts: loads Rubik (Hebrew UI) and the Arabic face the device chose, under the alias families `ArabicUI_500` /
 * `ArabicUI_700` that the `type.ar*` tokens use, plus both faces under their own names for the Settings sample.
 * Returns [fontsLoaded, fontError] like expo-font's useFonts; call it before hiding the splash screen.
 */
export function useAppFonts(): [boolean, Error | null] {
  const [state, setState] = useState<[boolean, Error | null]>([false, null]);
  useEffect(() => {
    let alive = true;
    (async () => {
      current = parseArabicFace(await arabicFaceStore.read());
      const files = ARABIC_FILES[current];
      await Font.loadAsync({
        Rubik_400Regular,
        Rubik_500Medium,
        Rubik_600SemiBold,
        Rubik_700Bold,
        ArabicUI_500: files[500],
        ArabicUI_700: files[700],
        [ARABIC_SAMPLE_FAMILY.naskh]: NotoNaskhArabic_500Medium,
        [ARABIC_SAMPLE_FAMILY.scheherazade]: ScheherazadeNew_500Medium,
      });
      if (alive) setState([true, null]);
    })().catch((e: unknown) => {
      if (alive) setState([false, e instanceof Error ? e : new Error(String(e))]);
    });
    return () => {
      alive = false;
    };
  }, []);
  return state;
}
