/*
 * Google sign-in on web: Google Identity Services (GIS), `https://accounts.google.com/gsi/client`.
 *
 * It uses `ux_mode: 'redirect'`, not a popup: popups are unreliable in an iOS home-screen web app. The learner taps
 * Google's own button, Google asks them to choose an account, and then the BROWSER POSTS the result to
 * `${origin}/v1/auth/google/web-callback` (our Worker). That page hands the session to this app through
 * sessionStorage (see handoff.ts) and returns to /account. So no ID token ever reaches this page's JavaScript, and
 * nothing here calls `onResult` with a token: `requestGoogleIdToken` has no web counterpart.
 */
import type { AccountConfig } from './config';
import type { GoogleIdTokenResult } from './googleTypes';

export type { GoogleIdTokenResult } from './googleTypes';

const GIS_SRC = 'https://accounts.google.com/gsi/client';
/** Where Google posts the credential. Must be an "Authorized redirect URI" of the Web client (AUTH-SETUP.md). */
export const WEB_CALLBACK_PATH = '/v1/auth/google/web-callback';

type GisId = {
  initialize(config: Record<string, unknown>): void;
  renderButton(parent: HTMLElement, options: Record<string, unknown>): void;
  disableAutoSelect(): void;
};
type GisWindow = { google?: { accounts?: { id?: GisId } } };
const gis = (): GisId | undefined => (globalThis as unknown as GisWindow).google?.accounts?.id;

export function googleSignInAvailable(): boolean {
  return typeof document !== 'undefined';
}

/** Web signs in by redirect: there is no token to request from the page. */
export async function requestGoogleIdToken(_config?: AccountConfig): Promise<GoogleIdTokenResult> {
  return { ok: false, reason: 'unavailable' };
}

export async function signOutOfGoogle(): Promise<void> {
  try {
    gis()?.disableAutoSelect(); // a signed-out learner is not signed straight back in by Google
  } catch {
    /* GIS not loaded */
  }
}

let scriptPromise: Promise<void> | undefined;

/** Loads the GIS script once. Rejects when it cannot be loaded (offline, blocked); a later call tries again. */
export function loadGoogleIdentityScript(): Promise<void> {
  if (gis()) return Promise.resolve();
  scriptPromise ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_SRC;
    script.async = true;
    script.defer = true;
    script.onload = () => (gis() ? resolve() : reject(new Error('gis-missing')));
    script.onerror = () => {
      script.remove();
      scriptPromise = undefined;
      reject(new Error('gis-load-failed'));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

let initializedFor: string | undefined;

/** Draws Google's official button into `parent` (GIS `renderButton`): 'standard', 'outline', 'large', "continue with". */
export function renderGoogleButton(parent: HTMLElement, config: AccountConfig, width: number): void {
  const id = gis();
  if (!id) throw new Error('gis-missing');
  const loginUri = `${location.origin}${WEB_CALLBACK_PATH}`;
  const key = `${config.webClientId}|${loginUri}`;
  if (initializedFor !== key) {
    id.initialize({
      client_id: config.webClientId,
      ux_mode: 'redirect',
      login_uri: loginUri,
      auto_select: false,
    });
    initializedFor = key;
  }
  parent.replaceChildren();
  id.renderButton(parent, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    logo_alignment: 'left',
    locale: 'he',
    width: Math.max(200, Math.min(400, Math.floor(width))),
  });
}
