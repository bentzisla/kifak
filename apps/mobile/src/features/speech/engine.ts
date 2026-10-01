import { Platform } from 'react-native';

import { includesLocale, pickArabicLocale } from './locale';

/** Minimal slice of expo-speech-recognition that we use. Loaded lazily and only off web, so web never touches it. */
export type SpeechModule = typeof import('expo-speech-recognition').ExpoSpeechRecognitionModule;

export interface Engine {
  module: SpeechModule;
  locale: string;
  onDevice: boolean;
  /** Android recognition service package to use; undefined = the system default. */
  service?: string;
  /** Android on-device service that lists Arabic but has not downloaded it yet. */
  needsDownload?: boolean;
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
  /** The on-device Arabic model can be downloaded from Settings. */
  canDownload: boolean;
}

let status: SpeechStatus | undefined;

export function getSpeechStatus(): SpeechStatus | undefined {
  return status;
}

function settle(e: Engine | null, label: string, detail: string): Engine | null {
  status = { ok: !!e && !e.needsDownload, label, detail, canDownload: !!e?.needsDownload };
  console.warn(`[speech] ${e ? 'available' : 'unavailable'}: ${detail}`);
  return e;
}

const GOOGLE_APP = 'com.google.android.googlequicksearchbox';
const ON_DEVICE = 'com.google.android.as';

interface Probe {
  service?: string;
  locales: string[];
  installed: string[];
  error?: string;
}

async function probe(module: SpeechModule, service?: string): Promise<Probe> {
  try {
    const res = await module.getSupportedLocales(service ? { androidRecognitionServicePackage: service } : {});
    return { service, locales: res.locales ?? [], installed: res.installedLocales ?? [] };
  } catch (err) {
    return { service, locales: [], installed: [], error: String(err) };
  }
}

const isArabic = (l: string) => l.toLowerCase().startsWith('ar');
const pick = (locales: string[]) => pickArabicLocale(locales) ?? locales.find(isArabic)?.replace('_', '-');

/**
 * Finds a recognizer that knows Arabic. The phone's default service often lists only the installed or system
 * languages (on a Hebrew Galaxy: 31 locales, no Arabic), so the other services are asked too: the Google app
 * (online, many locales) and Android System Intelligence (on-device, Arabic after a model download).
 */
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

  let services: string[] = [];
  if (Platform.OS === 'android') {
    try {
      services = module.getSpeechRecognitionServices();
    } catch {
      // keep empty
    }
  }
  const candidates: (string | undefined)[] = [undefined];
  for (const s of [GOOGLE_APP, ...services, ON_DEVICE]) if (!candidates.includes(s)) candidates.push(s);
  if (Platform.OS !== 'android') candidates.splice(1);

  const probes: Probe[] = [];
  for (const service of candidates) probes.push(await probe(module, service));
  const seen = probes
    .map((p) => `${p.service ?? 'default'}: ${p.error ? `error ${p.error}` : `${p.locales.length} locales, arabic=[${p.locales.filter(isArabic).join(',')}] installed=[${p.installed.filter(isArabic).join(',')}]`}`)
    .join(' | ');
  let onDeviceOk = false;
  try {
    onDeviceOk = module.supportsOnDeviceRecognition();
  } catch {
    // keep false
  }

  // 1) A service that already lists Arabic, preferring one that does not need a model download.
  const ready = probes.find((p) => pick(p.locales) && (p.service !== ON_DEVICE || p.installed.some(isArabic)));
  if (ready) {
    const locale = pick(ready.locales)!;
    const onDevice = onDeviceOk && includesLocale(ready.installed, locale);
    return settle(
      { module, locale, onDevice, service: ready.service },
      `פעיל (${locale}${onDevice ? ', בתוך המכשיר' : ''})`,
      `chose ${ready.service ?? 'default'} ${locale} onDevice=${onDevice}; ${seen}`,
    );
  }
  // 2) The Google app could not list its locales (it often cannot): try it with Jordanian Arabic; a failure falls
  //    back silently to record & compare.
  const google = probes.find((p) => p.service === GOOGLE_APP);
  if (google && services.includes(GOOGLE_APP) && google.locales.length === 0) {
    return settle({ module, locale: 'ar-JO', onDevice: false, service: GOOGLE_APP }, 'פעיל (ar-JO, דרך Google)', `trying ${GOOGLE_APP} ar-JO; ${seen}`);
  }
  // 3) On-device service knows Arabic but has not downloaded it: Settings offers the download.
  const needs = probes.find((p) => p.service === ON_DEVICE && pick(p.locales));
  if (needs) {
    const locale = pick(needs.locales)!;
    return settle(
      { module, locale, onDevice: true, service: ON_DEVICE, needsDownload: true },
      'צריך להוריד את חבילת הערבית לזיהוי דיבור',
      `on-device ${locale} needs download; ${seen}`,
    );
  }
  // 4) No service lists Arabic. The lists can be the on-device set only (a Hebrew Galaxy reports 31 locales
  //    without Arabic) while online recognition still accepts Arabic, so try the default service with Jordanian
  //    Arabic. If it answers "language not supported", markUnsupported() turns the check off for the session.
  return settle(
    { module, locale: 'ar-JO', onDevice: false },
    'בניסיון (ar-JO, דרך האינטרנט)',
    `no Arabic listed; trying default ar-JO online; ${seen}`,
  );
}

/** The recognizer rejected Arabic at runtime: stop offering the automatic check for the rest of the app session. */
export function markUnsupported(reason: string): void {
  cachedValue = null;
  cached = Promise.resolve(null);
  settle(null, 'אין ערבית בזיהוי הדיבור של הטלפון', `runtime: ${reason}`);
}

/** Starts the on-device Arabic model download (Android 13+). Re-probes on the next app start. */
export async function downloadArabicModel(): Promise<string> {
  const e = await resolveEngine();
  if (!e?.needsDownload) return 'not needed';
  try {
    const res = await e.module.androidTriggerOfflineModelDownload({ locale: e.locale });
    return res.status;
  } catch (err) {
    return `error ${String(err)}`;
  }
}
