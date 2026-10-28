# phone-build

Builds the Android release APK of a git ref and installs it on Ben's phone over adb. This is **the** way to put the app on
the phone; `docs/release.md` says when.

```powershell
powershell -File tools\phone-build\phone-build.ps1 [-Ref origin/main] [-Worktree C:\dev\ArabicLearning-build]
               [-ForcePrebuild] [-NoInstall] [-KeepDaemon] [-SkipChecks] [-Arch arm64-v8a]
```

What it does, in order (the script's header has the details):

1. Checks out `-Ref` (default `origin/main`) in the build worktree `C:\dev\ArabicLearning-build`, never the working tree,
   so unmerged changes never reach the phone. One build at a time: a lock file in the worktree names the process holding it.
2. Installs dependencies when the lockfile changed, builds the content, and runs the release gate (`pnpm check` and
   `node --test tools/tts-eleven`). A failure stops the build. `-SkipChecks` only to rebuild a commit that already passed.
3. Runs `expo prebuild --clean` only when the native fingerprint (`fingerprint.mjs`: native dependencies and config)
   differs from the one `android/` was generated from (`-ForcePrebuild` to force it); otherwise Gradle builds
   incrementally, about 4 minutes.
4. Builds only the phone's ABI (`-Arch`, default `arm64-v8a`; read a new phone's with `adb shell getprop ro.product.cpu.abi`).
   `android/gradle.properties` keeps the full list for store builds; the script overrides it on the command line.
5. Installs with `adb install -r` and starts the app. The install is refused when the phone has a higher versionCode;
   the app is never uninstalled (that wipes local progress).

## The PC it runs on

- JDK 17 (`C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot`, `-JavaHome`), not JDK 24.
- Gradle's home is the default `C:\Users\bentz\.gradle`. Never a longer one (a sandbox's Gradle cache): Ninja paths must stay under 260 characters.
- Release builds are signed with the Kifak key when `~/.gradle/gradle.properties` has `KIFAK_UPLOAD_*`
  (`apps/mobile/AUTH-SETUP.md`). The package is `com.bentzisla.kifak`; the old `com.bentzisla.arabicduolingo` stays
  installed as a separate app.
- Build alone: tests, agents or another Gradle build at the same time make it 5 to 10 times slower. The script warns
  below 6 GB of free RAM.
- The phone drops off adb when it locks: re-enable Wireless debugging. With two adb entries for the same phone, set
  `ANDROID_SERIAL`.
