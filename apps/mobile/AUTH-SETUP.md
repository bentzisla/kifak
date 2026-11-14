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
| **Android** | Package name `app.kifak` (since 2026-11-11; `com.bentzisla.kifak` before), and the SHA-1 of every key that signs the app, one Android client per key: the **release key** (section 1a) for the phone builds, the debug keystore for dev builds, and the **Play App Signing** key (Play Console > Setup > App signing) for store builds. | Not in the app, but **required in `GOOGLE_CLIENT_IDS`**: Google checks package and SHA-1 against the client, and the ID token an Android app gets names that Android client as its `azp`, which the Worker checks against `GOOGLE_CLIENT_IDS` (the `aud` stays the Web client id). Since 1.10.41 any client of the same Cloud project passes that check without being listed (§1c). |
| **iOS** (when there is an iOS build) | Bundle ID `app.kifak`. | `extra.googleIosClientId` in `app.json`, and `GOOGLE_CLIENT_IDS` |

The redirect URI matters: the web app signs in by redirect (a popup is unreliable in an iPhone home-screen web app),
so Google posts the sign-in result to `/v1/auth/google/web-callback` and refuses any URI that is not listed.

## 1a. Release signing key and the 2026-10-25 rename

The app was renamed **כיפכ** on 2026-10-25 (audit GAP-05): package and bundle id `com.bentzisla.kifak`, scheme `kifak` (the old package id and scheme are retired; invite
links made before the rename no longer open the app). Release builds are signed with the Kifak release key instead of the public debug keystore (SEC-06, OPS-09):

| | |
|---|---|
| Keystore | `%USERPROFILE%\.android-keys\kifak-release.jks` (PKCS12, RSA 4096, valid to 2056), alias `kifak` |
| Password | `%USERPROFILE%\.android-keys\kifak-release.txt` |
| Backup | `OneDrive\ArabicLearning-backup\signing\` (both files). **Losing the key means no update can install over the app.** Never commit either file. |
| Wiring | `apps/mobile/plugins/withReleaseSigning.js` (config plugin, re-applied by every `expo prebuild --clean`) reads `KIFAK_UPLOAD_STORE_FILE`, `KIFAK_UPLOAD_KEY_ALIAS`, `KIFAK_UPLOAD_STORE_PASSWORD` and `KIFAK_UPLOAD_KEY_PASSWORD` from `%USERPROFILE%\.gradle\gradle.properties`. Without them a release build is signed with the debug key (other machines, CI). |
| SHA-1 | `22:C8:B8:75:BE:31:66:45:05:EC:A6:E3:C7:4B:E5:68:50:59:8A:54` |
| SHA-256 | `BB:7B:0C:9F:45:12:4D:C4:7F:03:6B:D3:0F:30:5F:10:CD:90:17:3F:56:E7:32:3B:75:07:78:2A:45:3D:CA:D7` |

Print them again with `keytool -list -v -keystore %USERPROFILE%\.android-keys\kifak-release.jks -alias kifak` (it asks
for the password). Check which key signed an APK with `apksigner verify --print-certs app-release.apk` (Android
build-tools).

**Google Cloud, once, before Google sign-in works in the renamed app** (the existing Android client names the old
package, so the new app gets `DEVELOPER_ERROR` until this is done):

1. https://console.cloud.google.com, the project of the Web client `787077342280-…` > APIs and services > Credentials.
2. Create credentials > OAuth client ID > Application type **Android**. Name: `Kifak Android (release key)`. Package
   name: `com.bentzisla.kifak`. SHA-1 certificate fingerprint: the SHA-1 above. Create. Nothing to copy into the app
   (Google matches package + SHA-1, and the app keeps using the Web client id), but **add the new client id to
   `GOOGLE_CLIENT_IDS` in `backend/api/wrangler.jsonc` and redeploy the Worker**: the ID token names the Android client
   as `azp`, and the Worker refuses an `azp` it does not know. Done on 2026-10-25 for `787077342280-a4iltdmk…`. The phone's tokens name a second Android client, `787077342280-cji50tocc…`, as `azp` (found 2026-11-04 from the Worker's `google_sign_in_refused` log line); it is in `GOOGLE_CLIENT_IDS` too. Which of the two is the duplicate is for Ben to check in the Cloud Console.
3. Optional, only for debug builds (`npx expo run:android`, or a machine without the key): one more Android client with
   the same package and the debug keystore's SHA-1 (`keytool -list -v -keystore apps/mobile/android/app/debug.keystore
   -storepass android`, after a prebuild).
4. Keep the Android client of the old (pre-rename) package until the old app is gone from the phone, then delete it.
5. Optional: Google Auth Platform > Branding > App name `כיפכ`, so Google's account sheet shows the new name.

Nothing changes on the Web client or in `app.json` `extra`: the ID token's audience is still the Web client id. Every
Android client (one per signing key) goes into `GOOGLE_CLIENT_IDS`. When the app goes to Google Play, enrol in Play App
Signing with this key as the upload key, add one more Android client with the Play App Signing key's SHA-1 (Play Console
> Setup > App signing), and add that client id to `GOOGLE_CLIENT_IDS` too.

**On the phone:** a new package is a new app. The old "ערבית מדוברת" app stays installed with its data; guest progress
does not move. Sign in on the old app first (so it syncs), then sign in on כיפכ to get the progress back.

## 1b. Second rename: `app.kifak` (2026-11-11, 1.10.29)

Before the first Google Play upload the package and bundle id became `app.kifak` (Ben: no personal name in the id; Play
shows it in the app's URL and it can never change after the first upload). Same key, same SHA-1, same scheme `kifak`.

**Google Cloud, once, before Google sign-in works in 1.10.29** (until then the new app gets `DEVELOPER_ERROR`):

1. Credentials > Create credentials > OAuth client ID > **Android**. Name `Kifak Android app.kifak (release key)`,
   package `app.kifak`, SHA-1 `22:C8:B8:75:BE:31:66:45:05:EC:A6:E3:C7:4B:E5:68:50:59:8A:54` (section 1a). Create.
2. Add the new client id to `GOOGLE_CLIENT_IDS` in `backend/api/wrangler.jsonc`; the merge to `main` redeploys the Worker. Done 2026-11-11: `787077342280-svf10h72…`.
3. When no phone runs `com.bentzisla.kifak` any more, delete its two Android clients (`a4iltdmk…`, `cji50tocc…`, open
   item E6) in the Console and drop them from `GOOGLE_CLIENT_IDS`.

**On phones:** `app.kifak` installs next to the old app. The old app's update prompt offers the new APK, which installs
as the second app. Progress moves through the account only: sign in on the old app (it syncs), then sign in on the new
one. Guest progress stays in the old app. Uninstall the old app afterwards.

## 1c. Google Play (2026-11-14: closed-test testers could not sign in)

Play App Signing re-signs every install from Google Play with **Play's app signing key**, unless the key Play holds is
our own release key. An install from Play is therefore signed with a key whose SHA-1 no Android client may list yet, and
Credential Manager then refuses it, often not as `DEVELOPER_ERROR` but as a plain "cancelled" right after the learner
picks an account (the library's troubleshooting notes this): nothing happens on screen and nothing is reported.

1. Play Console > the app > Test and release > App integrity > Play app signing > **App signing key certificate**: copy
   its SHA-1. If it equals the release key's SHA-1 (§1a), the key is ours and nothing is needed here; otherwise go on.
2. Cloud Console > APIs and services > Credentials > Create credentials > OAuth client ID > **Android**. Name
   `Kifak Android app.kifak (Play app signing)`, package `app.kifak`, the SHA-1 from step 1. Create.
3. Nothing else: since 1.10.41 the Worker accepts as `azp` any OAuth client of the same Cloud project as a client in
   `GOOGLE_CLIENT_IDS` (`azpAllowed` in `backend/api/src/auth/google.ts`; Google issues a token for our Web client id only
   to clients of that project), so a new signing key's client needs no Worker deploy. Listing it in `GOOGLE_CLIENT_IDS`
   anyway is harmless.
4. OAuth consent screen (Google Auth Platform > Audience): while the publishing status is **Testing**, only the accounts
   listed as test users can sign in. Either press **Publish app** (openid, email and profile need no Google review), or
   add every tester's Google account as a test user.

Google may take a few minutes (rarely hours) to apply a new client; the tester then retries, no reinstall needed.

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
  complete), and `pnpm --filter build-packs size` prints what each scope bundles against the 80 MB target. The web app
  ignores `APP_BUNDLE`: it always imports `web-course.json` (Section 0/1) and fetches the later units from `/content/` of
  its own deploy.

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
| Android, installed from Google Play: the account sheet closes after picking an account, no message | The Play app signing key's SHA-1 has no Android client, or the consent screen is in Testing and the account is not a test user (§1c). |
| Android: "unavailable" | The native module is not in this build (Expo Go, or a build from before it was added), or Play Services is missing. |
| Web: Google says "origin is not allowed" | The page's origin is not in the Web client's Authorized JavaScript origins. |
| Web: `redirect_uri_mismatch` | `<origin>/v1/auth/google/web-callback` is not in Authorized redirect URIs. |
| Web: lands on `/account?signInError=1` | The callback refused the post (CSRF cookie missing, token rejected, or the Worker is not configured: `GOOGLE_CLIENT_IDS`, `JWT_SECRET`). Check the response status in the browser's network tab. |
| App says Google sign-in "did not complete" right after the Google sheet | `POST /v1/auth/google` answered 401 `invalid_token`. Run `npx wrangler tail` (backend/api) during a sign-in: the `google_sign_in_refused` line names the failed check, e.g. `azp <client id>` (add that client id to `GOOGLE_CLIENT_IDS`). |
| App says "something went wrong on our side" | `POST /v1/auth/google` answered 503 (`GOOGLE_CLIENT_IDS` or `JWT_SECRET` not set, or Google's keys unreachable) or another server error. |
| Web sign-in button missing after editing `app.json` | Stale Metro cache: export with `--clear`. |
