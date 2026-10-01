import { Platform } from 'react-native';

import { includesLocale, pickArabicLocale } from './locale';

/** Minimal slice of expo-speech-recognition that we use. Loaded lazily and only off web, so web never touches it. */
export type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

export interface Engine {
  module: SpeechModule;
  locale: string;
  onDevice: boolean;
}

let moduleRef: SpeechModule | null | undefined;

export function getSpeechModule(): SpeechModule | null {
  if (Platform.OS === 'web') return null;
  if (moduleRef !== undefined) return moduleRef;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    moduleRef = (require('expo-speech-recognition') as typeof import('expo-speech-recognition')).ExpoSpeechRecognitionModule ?? null;
  } catch {
    moduleRef = null;
  }
  return moduleRef;
}

/** Resolved once per app session (the chosen locale is cached, also a negative result). */
let cached: Promise<Engine | null> | undefined;
let cachedValue: Engine | null | undefined;

export function resolveEngine(): Promise<Engine | null> {
  cached ??= detect().then((e) => {
    cachedValue = e;
    return e;
  });
  return cached;
}

/** Synchronous view of the cache: undefined until `resolveEngine()` has settled. */
export function peekEngine(): Engine | null | undefined {
  return cachedValue;
}

async function detect(): Promise<Engine | null> {
  try {
    const module = getSpeechModule();
    if (!module || !module.isRecognitionAvailable()) return null;
    const { locales, installedLocales } = await module.getSupportedLocales({});
    // Android 12 and below reports an empty list (nothing to check against): let the recognizer try generic `ar`
    // and rely on the silent fallback if it cannot.
    const locale = locales.length === 0 ? 'ar' : pickArabicLocale(locales);
    if (!locale) return null;
    const onDevice = module.supportsOnDeviceRecognition() && includesLocale(installedLocales ?? [], locale);
    return { module, locale, onDevice };
  } catch {
    return null;
  }
}
