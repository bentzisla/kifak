/*
 * Where error reports go (POST /v1/client-errors, backend/api/src/routes/clientErrors.ts). Pure: `report.ts` passes the
 * account config in, so this runs in unit tests without React Native or Expo.
 */
import { accountConfigured, type AccountConfig } from '../account/config';

export const CLIENT_ERRORS_PATH = '/v1/client-errors';

/**
 * The URL to send reports to, or null when this build has no backend (then reporting does nothing at all).
 * - native: `expo.extra.apiBaseUrl`, whatever else is configured (a report needs no sign-in and no Google client id);
 * - web: the page's own origin, but only when the app is served by the Worker, which is the condition the account code
 *   uses to decide that the API is available (`accountConfigured`: the build has the web client id). A static export
 *   served from anywhere else has no API behind its own origin, so there it sends nothing.
 */
export function reportEndpoint(cfg: AccountConfig): string | null {
  if (cfg.platform === 'web') return accountConfigured(cfg) ? CLIENT_ERRORS_PATH : null;
  return cfg.baseUrl ? `${cfg.baseUrl}${CLIENT_ERRORS_PATH}` : null;
}
