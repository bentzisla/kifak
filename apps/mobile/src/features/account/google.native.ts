/*
 * Google sign-in on iOS and Android: `react-native-nitro-google-signin` (Credential Manager on Android, the Google
 * Sign-In SDK on iOS). It is a NATIVE module, so it is not there in Expo Go or in a build made before it was added:
 * the library is loaded lazily inside try/catch, and a missing module means "unavailable", never a crash.
 *
 * What we ask for: an OpenID Connect ID token for our Web client id (`extra.googleWebClientId`, the server client id).
 * The backend verifies it against Google's keys (ADR 0007 §1). No access token, no scopes, no server auth code.
 * Nothing from the result is logged.
 */
import type { AccountConfig } from './config';
import type { GoogleIdTokenResult } from './googleTypes';

export type { GoogleIdTokenResult } from './googleTypes';

type Library = typeof import('react-native-nitro-google-signin');

let library: Library | null | undefined;

function load(): Library | null {
  if (library !== undefined) return library;
  try {
    library = require('react-native-nitro-google-signin') as Library;
  } catch {
    library = null; // not linked in this build (Expo Go, an older dev build)
  }
  return library;
}

/** The native module is present in this build. */
export function googleSignInAvailable(): boolean {
  return load() !== null;
}

/**
 * Opens Google's account chooser and resolves with an ID token. Never throws: a dismissed dialog is `cancelled`,
 * a missing module or a misconfiguration is `unavailable`, a failed request is `network`.
 */
export async function requestGoogleIdToken(config: AccountConfig): Promise<GoogleIdTokenResult> {
  const lib = load();
  if (!lib) return { ok: false, reason: 'unavailable', detail: 'no-module' };
  if (!config.webClientId) return { ok: false, reason: 'unavailable', detail: 'no-web-client-id' };
  if (config.platform === 'ios' && !config.iosClientId) return { ok: false, reason: 'unavailable', detail: 'no-ios-client-id' };
  const { GoogleOneTapSignIn, isSuccessResponse, isNoSavedCredentialFoundResponse, isErrorWithCode, statusCodes } = lib;
  try {
    GoogleOneTapSignIn.configure({
      webClientId: config.webClientId,
      iosClientId: config.platform === 'ios' ? config.iosClientId : null,
    });
    await GoogleOneTapSignIn.checkPlayServices(); // Android: Play Services present and current; iOS: a no-op
    // The learner tapped "Continue with Google": show Google's explicit sign-in UI (Android: the "Sign in with
    // Google" sheet). With no Google account on the device, offer the account picker / "add account" flow instead.
    let response = await GoogleOneTapSignIn.presentExplicitSignIn();
    if (isNoSavedCredentialFoundResponse(response)) response = await GoogleOneTapSignIn.createAccount();
    if (isSuccessResponse(response)) return { ok: true, idToken: response.data.idToken };
    return { ok: false, reason: 'cancelled' };
  } catch (e) {
    if (isErrorWithCode(e)) {
      if (e.code === statusCodes.SIGN_IN_CANCELLED) return { ok: false, reason: 'cancelled' };
      if (e.code === statusCodes.ONE_TAP_START_FAILED) return { ok: false, reason: 'network' };
      // Play Services missing, a wrong SHA-1 or client id (DEVELOPER_ERROR), no activity: the code goes into the report.
      return { ok: false, reason: 'unavailable', detail: String(e.code) };
    }
    return { ok: false, reason: 'unavailable', detail: e instanceof Error ? e.name : 'unknown' };
  }
}

/** Clears the SDK's own session so the next sign-in shows the account picker. Best effort, never throws. */
export async function signOutOfGoogle(): Promise<void> {
  try {
    await load()?.GoogleOneTapSignIn.signOut();
  } catch {
    /* nothing to clear */
  }
}
