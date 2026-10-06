# Sign in with Google: owner setup

Accounts are optional (ADR 0007). A build without the settings below behaves exactly like the app before accounts:
guest only, fully offline, and Profile shows a quiet "not available" card. Nothing here blocks learning.

What you need: the backend deployed (`backend/api/README.md`, "One-time setup") and a Google Cloud project.

## 1. Google Cloud

1. APIs and services > OAuth consent screen: user type External, app name, support email, scopes `openid`, `email`,
   `profile` only (all non-sensitive, so no Google review is needed). While the app is in "Testing", add the Google
   accounts that may sign in as test users, then press "Publish app" when you are ready for everyone.
2. APIs and services > Credentials > Create credentials > OAuth client ID, three times:

| Client | Settings | Where its id goes |
|---|---|---|
| **Web application** | Authorized JavaScript origins: the Worker origin, e.g. `https://arabic-api.<account>.workers.dev` (add your custom domain too, and `http://localhost:8787` for `wrangler dev`). Authorized redirect URIs: `<origin>/v1/auth/google/web-callback` for each of those origins. | `extra.googleWebClientId` in `app.json` (Android and web both use it) and `GOOGLE_CLIENT_IDS` in `backend/api/wrangler.jsonc` |
| **Android** | Package name `com.bentzisla.arabicduolingo`, and the SHA-1 of every key that signs the app: the debug keystore for dev builds, and the **Play App Signing** key (Play Console > Setup > App signing) for store builds. | Nowhere in the app: Google checks package and SHA-1 against it. Add it to `GOOGLE_CLIENT_IDS` too if you like; the ID token's audience is the Web client id. |
| **iOS** (when there is an iOS build) | Bundle ID `com.bentzisla.arabicduolingo`. | `extra.googleIosClientId` in `app.json`, and `GOOGLE_CLIENT_IDS` |

The redirect URI matters: the web app signs in by redirect (a popup is unreliable in an iPhone home-screen web app),
so Google posts the sign-in result to `/v1/auth/google/web-callback` and refuses any URI that is not listed.

## 2. `apps/mobile/app.json`

```jsonc
"extra": {
  "apiBaseUrl": "https://arabic-api.<account>.workers.dev",   // native only; the web app calls its own origin
  "googleWebClientId": "<web client id>.apps.googleusercontent.com",
  "googleIosClientId": "",                                     // iOS builds only
  "privacyPolicyUrl": ""                                       // https URL of the policy; empty hides the link
}
```

And, for iOS builds only, replace the placeholder URL scheme of the plugin with the reversed iOS client id (for client
id `123-abc.apps.googleusercontent.com` it is `com.googleusercontent.apps.123-abc`):

```jsonc
["react-native-nitro-google-signin", { "iosUrlScheme": "com.googleusercontent.apps.REPLACE_WITH_IOS_CLIENT_ID" }]
```

The plugin throws at config time without an `iosUrlScheme` (or Firebase files), which is why the placeholder is there;
it is harmless in Android-only builds. No `google-services.json` is needed: the client ids are passed to the library
in code.

Accounts switch on per platform when their settings are present:

| Platform | Needs |
|---|---|
| Web | `googleWebClientId` (the API is the same origin) |
| Android | `apiBaseUrl` and `googleWebClientId` |
| iOS | `apiBaseUrl`, `googleWebClientId` and `googleIosClientId` |

## 3. Backend

`backend/api/wrangler.jsonc`: `vars.GOOGLE_CLIENT_IDS` = the comma-separated client ids (Web first), then
`wrangler secret put JWT_SECRET` and deploy (`backend/api/README.md`).

## 4. Building and running

- **Native**: `react-native-nitro-google-signin` is a native module. It does not run in Expo Go: make a development
  build or a release build (`npx expo prebuild`, then Gradle or EAS). Without the module the account button reports
  "unavailable" and nothing crashes. For Android builds follow `apps/mobile/AGENTS.md` (only the connected device's ABI).
- **Web**: `pnpm build-content && EXPO_OFFLINE=1 pnpm --filter @app/mobile export:web`. Expo's web build embeds
  `expo.extra` at export time **and Metro caches that**: after changing `extra` in `app.json`, export with `--clear`
  (`cd apps/mobile && EXPO_OFFLINE=1 npx expo export --clear --platform web --output-dir dist-web`) or the old values
  stay in the bundle. A fresh CI checkout is not affected.
- **Release builds (`APP_BUNDLE`)**: by default (`APP_BUNDLE=full`, or unset) the app bundles every unit and every
  audio clip, so it needs no backend and its size grows with the course (BUG-19). `APP_BUNDLE=section1 pnpm build-content`
  makes the app bundle only Section 0/1 (U00 to U08) with the whole lexicon and the course index; later units and their
  audio then come as content packs from the backend (ADR 0007 section 4). Use it for a store build once the backend is
  deployed and `extra.apiBaseUrl` is set: the build refuses to run with an empty `apiBaseUrl`, since a slim app without a
  backend would lose those units. Run `pnpm build-content` with the same value right before `expo export` or Gradle (it
  writes the app's inputs, `generated/content/app-course.json` and `app-tts-assets.ts`; `course.json` and the packs stay
  complete), and `pnpm --filter build-packs size` prints what each scope bundles against the 80 MB target.

## 5. How it signs in (for reference)

- **Native**: the library shows Google's account sheet and returns an ID token for the Web client id; the app posts it to
  `POST /v1/auth/google` and stores the answer in `expo-secure-store` (one value holding the access token, its expiry,
  and the refresh token, readable after first unlock; on iOS a this-device-only keychain item).
- **Web**: Google Identity Services draws Google's button (`ux_mode: "redirect"`, `login_uri` =
  `<origin>/v1/auth/google/web-callback`). Google makes the browser POST the ID token to that URL; the Worker checks the
  CSRF cookie, verifies the token like `/v1/auth/google`, and answers with a small page (script-hash CSP, `no-store`)
  that puts the session into `sessionStorage["auth.handoff"]` and moves on to `/account?signedIn=1`. The web app takes
  the value out and deletes it at start, then keeps the tokens in `localStorage` (`account.*` keys, apart from the
  progress data so a progress reset does not sign out). Tokens never appear in a URL.
- **Tokens**: the access token (1 hour) goes in `Authorization: Bearer`. On a 401 the app refreshes **once**, then
  retries once. The refresh is single flight per device (one shared in-flight request; on the web also across tabs via
  `navigator.locks`), and the new tokens are stored before any waiting request continues, because the backend ends a
  session whose old refresh token is used again. If the server refuses the refresh (`invalid_refresh`,
  `refresh_reused`) the tokens are deleted and the app shows "sign in again"; the learner's progress is untouched.
  Being offline or a server error never signs anyone out.

## 6. Checks after setting up

1. Web: open the Worker URL, Profile > Account: Google's button appears; sign in; you land on `/account` signed in.
2. Android dev build: Profile > Account > "Continue with Google"; the account sheet opens; the card shows your name.
3. Kill the app and reopen: still signed in (Profile card shows the account). Sign out and in again.
4. Account > "Delete account" removes the user from D1 (`wrangler d1 execute arabic --remote --command "select count(*) from users"`).

## 7. If it fails

| Symptom | Cause |
|---|---|
| Android: `DEVELOPER_ERROR` or the sheet closes at once | Wrong package name or SHA-1 on the Android client (check the key that signed this build), or the Android client id was used where the **Web** client id belongs. |
| Android: "unavailable" | The native module is not in this build (Expo Go, or a build from before it was added), or Play Services is missing. |
| Web: Google says "origin is not allowed" | The page's origin is not in the Web client's Authorized JavaScript origins. |
| Web: `redirect_uri_mismatch` | `<origin>/v1/auth/google/web-callback` is not in Authorized redirect URIs. |
| Web: lands on `/account?signInError=1` | The callback refused the post (CSRF cookie missing, token rejected, or the Worker is not configured: `GOOGLE_CLIENT_IDS`, `JWT_SECRET`). Check the response status in the browser's network tab. |
| App says Google sign-in "did not complete" right after the Google sheet | `POST /v1/auth/google` answered 401 `invalid_token`: the ID token's audience is not in `GOOGLE_CLIENT_IDS`, or the email is not verified. |
| App says "something went wrong on our side" | `POST /v1/auth/google` answered 503 (`GOOGLE_CLIENT_IDS` or `JWT_SECRET` not set, or Google's keys unreachable) or another server error. |
| Web sign-in button missing after editing `app.json` | Stale Metro cache: export with `--clear`. |
