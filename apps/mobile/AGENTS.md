This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
# (no lint step: this project has no ESLint config, and `npx expo lint` would only offer to install one; do not run it)
npx tsc --noEmit            # typecheck (or `pnpm typecheck` from the repo root)
pnpm --filter @app/mobile test   # Vitest (pure and data layers)
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run typecheck and the tests before declaring any task done (`pnpm check` from the repo root is the CI gate). Use logical `start`/`end` styles, never physical `left`/`right`: nothing enforces it automatically.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Install on the connected phone

Do **not** build every ABI. Detect the device (`adb shell getprop ro.product.cpu.abi`) and pass only that architecture. The phone currently on adb is `arm64-v8a`. Leave `android/gradle.properties` `reactNativeArchitectures` as the full list (store builds); override on the command:

```
cd android
.\gradlew.bat installRelease -PreactNativeArchitectures=arm64-v8a
```

On this Windows machine use JDK 17 (`C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot`) and `GRADLE_USER_HOME=C:\Users\bentz\.gradle`.

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md
