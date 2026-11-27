/** The one call of expo-speech-recognition a probe needs (pure: no React Native here, so it is unit-tested). */
export interface LocaleSource {
  getSupportedLocales(options: { androidRecognitionServicePackage?: string }): Promise<{ locales?: string[]; installedLocales?: string[] }>;
}

export interface Probe {
  service?: string;
  locales: string[];
  installed: string[];
  error?: string;
}

/** A recognition service that never answers `getSupportedLocales` counts as one without Arabic after this long. */
export const PROBE_TIMEOUT_MS = 3_000;

/**
 * Asks one service for its locales. A service that does not answer (audit PLY-04: the promise never settled, and every
 * speak exercise sat on "בודקים מיקרופון…" for the whole app session) is given `PROBE_TIMEOUT_MS`, then reported as an error.
 */
export async function probe(module: LocaleSource, service?: string, timeoutMs: number = PROBE_TIMEOUT_MS): Promise<Probe> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timedOut = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`no answer in ${timeoutMs} ms`)), timeoutMs);
    });
    const res = await Promise.race([module.getSupportedLocales(service ? { androidRecognitionServicePackage: service } : {}), timedOut]);
    return { service, locales: res.locales ?? [], installed: res.installedLocales ?? [] };
  } catch (err) {
    return { service, locales: [], installed: [], error: String(err) };
  } finally {
    if (timer !== undefined) clearTimeout(timer);
  }
}
