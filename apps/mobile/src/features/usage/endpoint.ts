/*
 * Where the anonymous usage batch goes (POST /v1/usage, backend/api/src/routes/usage.ts). Pure, like the error
 * reporter's `endpoint.ts`, and with the same rule for which builds have a backend.
 */
import { accountConfigured, type AccountConfig } from '../account/config';

export const USAGE_PATH = '/v1/usage';

/** The URL to send batches to, or null when this build has no backend (then nothing is noted and nothing is sent). */
export function usageEndpoint(cfg: AccountConfig): string | null {
  if (cfg.platform === 'web') return accountConfigured(cfg) ? USAGE_PATH : null;
  return cfg.baseUrl ? `${cfg.baseUrl}${USAGE_PATH}` : null;
}
