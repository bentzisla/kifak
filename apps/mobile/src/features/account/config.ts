/*
 * Where accounts are available and how to reach the backend (ADR 0007). Pure: the platform wiring in `runtime.ts`
 * passes `expo.extra` and `Platform.OS` in, so this runs in unit tests without React Native or Expo.
 */

export type AccountPlatform = 'web' | 'ios' | 'android';

export type AccountConfig = {
  platform: AccountPlatform;
  /** Origin of the API without a trailing slash. '' on web (the web app is served by the Worker: one origin). */
  baseUrl: string;
  /** The Web OAuth client id: the server client id on native (the ID token audience), the GIS client id on web. */
  webClientId: string;
  /** The iOS OAuth client id (native iOS only). */
  iosClientId: string;
};

/** An http(s) origin without a path or trailing slash, or '' for anything else (an empty or malformed setting). */
export function normalizeBaseUrl(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const url = new URL(trimmed);
    if (url.protocol !== 'https:' && url.protocol !== 'http:') return '';
    return url.origin;
  } catch {
    return '';
  }
}

const clientId = (raw: unknown): string => (typeof raw === 'string' ? raw.trim() : '');

/** Reads `expo.extra` (app.json). Missing or malformed values become '' and turn accounts off. */
export function readAccountConfig(extra: unknown, os: string): AccountConfig {
  const e = (typeof extra === 'object' && extra !== null ? extra : {}) as Record<string, unknown>;
  const platform: AccountPlatform = os === 'ios' ? 'ios' : os === 'android' ? 'android' : 'web';
  return {
    platform,
    baseUrl: platform === 'web' ? '' : normalizeBaseUrl(e['apiBaseUrl']),
    webClientId: clientId(e['googleWebClientId']),
    iosClientId: clientId(e['googleIosClientId']),
  };
}

/**
 * Whether accounts can work at all in this build. Without a backend and the Google client ids the app behaves exactly
 * as it did before accounts: guest only, fully offline.
 * - web: needs the Web client id (the API is the same origin);
 * - android: needs the API origin and the Web client id (Credential Manager asks Google for an ID token for it);
 * - ios: additionally needs the iOS client id.
 */
export function accountConfigured(cfg: AccountConfig): boolean {
  if (!cfg.webClientId) return false;
  if (cfg.platform === 'web') return true;
  if (!cfg.baseUrl) return false;
  return cfg.platform === 'android' || cfg.iosClientId !== '';
}
