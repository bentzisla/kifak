/** What asking Google for an ID token can come back with (both platforms of `google.ts` and the button use it). */
export type GoogleIdTokenResult =
  | { ok: true; idToken: string }
  | { ok: false; reason: 'cancelled' | 'network' }
  /** `detail`: Google's error code (`DEVELOPER_ERROR`, `PLAY_SERVICES_NOT_AVAILABLE`, ...) or `no-module`, for the error report only. */
  | { ok: false; reason: 'unavailable'; detail?: string };

export type GoogleSignInButtonProps = {
  /** Called with Google's answer. On web the page leaves for Google and comes back: only load failures arrive here. */
  onResult: (result: GoogleIdTokenResult) => void;
  /** The backend exchange that follows Google is running: dots, and no second tap. (Native.) */
  loading?: boolean;
  /** The device is offline: tapping reports `network` at once instead of opening Google's dialog. (Native.) */
  offline?: boolean;
  testID?: string;
};
