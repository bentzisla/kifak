# phone-build

Builds the Android release APK of a git ref and installs it on Ben's phone over adb. This is **the** way to put the app on
the phone; `docs/release.md` says when.

```powershell
powershell -File tools\phone-build\phone-build.ps1 [-Ref origin/main] [-Worktree C:\dev\ArabicLearning-build]
               [-ForcePrebuild] [-NoInstall] [-KeepDaemon] [-SkipChecks] [-NoPublish] [-Arch arm64-v8a]
               [-Bundle section1|full] [-Store]
```

**`-Store`: the Google Play build.** Same steps 1–5, but Gradle runs `bundleRelease` (an `.aab` with every ABI, which
Play splits per phone) with `KIFAK_STORE=1`, so `extra.storeBuild` turns off the in-app "new version" prompt (Play forbids
an app that updates itself outside Play). It never installs or publishes: upload
`android\app\build\outputs\bundle\release\app-release.aab` in the Play Console. Every Play upload needs a higher
versionCode, so bump `expo.version` first as for any release. The rest of the store steps: `docs/store/google-play.md`.

What it does, in order (the script's header has the details):

1. Checks out `-Ref` (default `origin/main`) in the build worktree `C:\dev\ArabicLearning-build`, never the working tree,
   so unmerged changes never reach the phone. One build at a time: a lock file in the worktree names the process holding it.
   If the copy of `phone-build.ps1` that was started differs from the one `-Ref` just checked out (the working tree is
   often on an old branch), it hands over to the checked-out copy with the same arguments, so the script that runs is
   always the one of the commit it builds.
2. Installs dependencies when the lockfile changed, builds the content, and runs the release gate (`pnpm check` and
   `node --test tools/tts-eleven`). A failure stops the build. `-SkipChecks` only to rebuild a commit that already passed.
   Then it rebuilds the app's content for `-Bundle` (`APP_BUNDLE`, `tools/build-packs/src/app-bundle.ts`). A build of
   `origin/main` defaults to `section1`: the APK holds Sections 0–1 (U00–U08) and their audio, about 11 MB of the 56 MB,
   and the app downloads every later unit with its audio from the Worker (ADR 0007 §4, audit D9): the units with a
   completed step, the current one and the next two. Any other ref defaults to `full`, because the Worker only has packs
   for what `main` deployed and the app ignores packs built for an older version than itself, so a branch build would
   lose U09 and later. The gate always runs on the full course (the app's tests assume it). Right after a merge the
   Worker's deploy may still be running: until it lands the app downloads nothing and tries again on its next refresh.
3. Runs `expo prebuild --clean` only when the native fingerprint (`fingerprint.mjs`: native dependencies and config)
   differs from the one `android/` was generated from (`-ForcePrebuild` to force it); otherwise Gradle builds
   incrementally, about 4 minutes.
4. Builds only the phone's ABI (`-Arch`, default `arm64-v8a`; read a new phone's with `adb shell getprop ro.product.cpu.abi`).
   `android/gradle.properties` keeps the full list for store builds; the script overrides it on the command line.
5. **R8 check** (`r8-check.mjs`): reads R8's `mapping.txt` and stops the build when R8 removed or renamed a class the app
   only loads by name, such as Google sign-in's Credential Manager provider (lost from 1.9.87 to 1.9.96, while every test
   passed). A new library that loads a class by name adds its keep rule to `apps/mobile/app.json`
   (`expo-build-properties` `extraProguardRules`) and the class to `REQUIRED`. `node --test tools/phone-build` tests it.
6. Installs with `adb install -r` and starts the app. The install is refused when the phone has a higher versionCode;
   the app is never uninstalled (that wipes local progress).
7. **Publishes** a build of `origin/main` to the app's update channel (`backend/api/src/routes/appRelease.ts`): uploads
   `kifak-<version>.apk` and then `android/latest.json` to the R2 bucket `kifak-releases` with `wrangler r2 object put`.
   Every installed app (1.9.90 and later) then offers the new version on the Learn screen, and
   `https://arabic-api.arabic-v1.workers.dev/download` always downloads the newest APK (the link for a new learner).
   A branch build, `-NoPublish`, or a version lower than the one already published is not published. The APK holds only
   `-Arch` (arm64-v8a: almost every phone since 2017); a 32-bit-only phone cannot install it.
8. Ends with a reminder to sign out and sign in again with Google on the phone: no test covers that chain, and a refresh
   token keeps an old session alive, so a broken sign-in once went unseen for 10 days.

## The PC it runs on

- JDK 17 (`C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot`, `-JavaHome`), not JDK 24.
- Gradle's home is the default `C:\Users\bentz\.gradle`. Never a longer one (a sandbox's Gradle cache): Ninja paths must stay under 260 characters.
- Release builds are signed with the Kifak key when `~/.gradle/gradle.properties` has `KIFAK_UPLOAD_*`
  (`apps/mobile/AUTH-SETUP.md`). The package is `app.kifak` (since 1.10.29, 2026-11-11); the apps
  under the older ids (`com.bentzisla.kifak`, and the one from before 2026-10-25) stay installed as separate apps.
- Publishing needs wrangler signed in to the Cloudflare account (`npx wrangler login` once, from `backend/api`).
- Build alone: tests, agents or another Gradle build at the same time make it 5 to 10 times slower. The script warns
  below 6 GB of free RAM.
- The phone drops off adb when it locks: re-enable Wireless debugging. With two adb entries for the same phone, set
  `ANDROID_SERIAL`.
