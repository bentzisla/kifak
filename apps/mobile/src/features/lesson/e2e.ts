import { Platform } from 'react-native';

/**
 * Test-only switch for the web e2e harness (`e2e/course.web.mjs` sets `window.__E2E_PLAIN__ = true` with
 * `page.addInitScript`). The harness answers every exercise from the AUTHORED lesson list, so the challenge engine's
 * warm-ups and transforms (ADR 0008 §3-§4) would break it: with the flag on, the player builds its session with no
 * session options, i.e. exactly the authored exercises. Web only, always false on a device.
 */
export const e2ePlain: boolean = Platform.OS === 'web' && (globalThis as { __E2E_PLAIN__?: unknown }).__E2E_PLAIN__ === true;
