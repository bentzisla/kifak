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

/** Why the speech check is (un)available, for Settings and logcat. Set once the probe settles. */
export interface SpeechStatus {
  ok: boolean;
  /** Short Hebrew text for Settings. */
  label: string;
  /** Raw details for debugging (locales seen, errors). */
  detail: string;
}

let status: SpeechStatus | undefined;

export function getSpeechStatus(): SpeechStatus | undefined {
  return status;
}

function settle(e: Engine | null, label: string, detail: string): Engine | null {
  status = { ok: !!e, label, detail };
  console.warn(`[speech] ${e ? 'available' : 'unavailable'}: ${detail}`);
  return e;
}

async function detect(): Promise<Engine | null> {
  const module = getSpeechModule();
  if (!module) return settle(null, 'לא נתמך במכשיר הזה', 'no native module');
  let available = false;
  try {
    available = module.isRecognitionAvailable();
  } catch (err) {
    return settle(null, 'אין שירות זיהוי דיבור בטלפון', `isRecognitionAvailable threw: ${String(err)}`);
  }
  if (!available) return settle(null, 'אין שירות זיהוי דיבור בטלפון', 'isRecognitionAvailable() = false');

  let locales: string[] = [];
  let installed: string[] = [];
  let listError = '';
  try {
    const res = await module.getSupportedLocales({});
    locales = res.locales ?? [];
    installed = res.installedLocales ?? [];
  } catch (err) {
    listError = String(err);
  }
  const arabic = locales.filter((l) => l.toLowerCase().startsWith('ar'));
  // Prefer a Levantine locale; any other Arabic locale is better than none. When the device cannot list its
  // locales (older Android, or the service does not answer), try Jordanian anyway: a failure falls back silently.
  const locale =
    pickArabicLocale(locales) ?? arabic[0]?.replace('_', '-') ?? (locales.length === 0 ? 'ar-JO' : undefined);
  const seen = `locales=${locales.length} arabic=[${arabic.join(',')}] installed=[${installed.filter((l) => l.toLowerCase().startsWith('ar')).join(',')}]${listError ? ` listError=${listError}` : ''}`;
  if (!locale) return settle(null, 'אין ערבית בזיהוי הדיבור של הטלפון', seen);
  let onDevice = false;
  try {
    onDevice = module.supportsOnDeviceRecognition() && includesLocale(installed, locale);
  } catch {
    // keep false
  }
  return settle({ module, locale, onDevice }, `פעיל (${locale}${onDevice ? ', בתוך המכשיר' : ''})`, `chose ${locale} onDevice=${onDevice}; ${seen}`);
}
