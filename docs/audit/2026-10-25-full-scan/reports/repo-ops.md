# Repo hygiene, build, CI and test strategy audit (OPS)

Auditor: read-only agent, 2026-10-24. Scope: package scripts, pnpm pin, .npmrc, tsconfig, lint/format, CI, .gitignore/.gitattributes, binaries and repo size, worktrees/branches, test coverage, dependency versions, Node pinning, release/versioning, phone-build and web-deploy reproducibility.

**Baseline:** the local checkout (`main` c78e4bbb, 1.9.66/1.9.67) is 67 commits behind `origin/main` (1.9.80, 2026-10-24 22:23). Every finding below was re-checked against `origin/main` (`git diff main origin/main` for package.json, .npmrc, pnpm-workspace.yaml, .gitignore, .gitattributes, .github/, tsconfig*, vitest configs, tools/*/package.json, tools/phone-build: unchanged except `apps/mobile/package.json` gaining `react-native-view-shot` and test files added under audio/speech). NEW/KNOWN tags use `origin/main:docs/open-items.md` (where E3 is already gone) and `docs/plans/2026-10-audit.md` (all T1–T17 done).

Nothing in the repo was edited. Experiments ran only in the scratchpad (`pmtest/`). Commands run in the repo were read-only (`git`, `tsc --noEmit`, `vitest run` for core).

## Counts

| Severity | Count |
|---|---|
| critical | 0 |
| high | 2 |
| medium | 8 |
| low | 8 |
| nit | 3 |

---

## Findings

### OPS-01 No automated gate at all: CI never runs, and the release builds don't test either
- **Severity:** high. **Confidence:** high. **Tag:** KNOWN(E1) for the billing block; the gap it leaves (nothing else gates `main`, phone build or deploy) is NEW.
- **Location:** `.github/workflows/ci.yml`; `tools/phone-build/phone-build.ps1`; the web-deploy flow lives only in the memory note `web-deploy-per-release.md`.
- **Evidence:** open-items E1: "GitHub Actions is blocked by the account's billing: CI never runs". Memory "merge without asking": Ben approves merging green PRs, but with no CI, "green" means an agent saying it ran the four-part check by hand. `phone-build.ps1` steps: checkout, install, content, (prebuild), gradle, adb. No validate/typecheck/test step. The web deploy (memory) is export, assemble, `wrangler deploy`, also with no test step. `e2e:web` (the only UI-level test, 9 e2e scripts) runs only when someone remembers. `e2e:challenge`, `e2e:testout`, `e2e:sync` and `e2e:dialogue-skip` are not even in the CI file.
- **Why it matters:** 67 commits landed on `origin/main` in about a day, from many parallel agents. A broken `main` goes straight to Ben's phone and the public web app, and nobody finds out until it is used. The local check can't run as one command either (OPS-02), so each agent runs its own subset.
- **Best fix (in order):**
  1. Make the local gate one command that always runs: fix OPS-02 so `pnpm check` works, then add a `-Check` switch to `phone-build.ps1` that is on by default and runs `pnpm check` in the build worktree before Gradle. Do the same in a scripted `deploy-web` (OPS-15). Cost: about 5 minutes per release. Effort S.
  2. Post the result to GitHub: a `tools/local-ci` script that runs `pnpm check` on a PR head in a clean worktree and calls `gh api repos/:owner/:repo/statuses/<sha> -f state=success|failure -f context=local-check`. The PR then shows a real green or red check, and branch protection can require `local-check`. This uses the GitHub API, not Actions minutes. Effort S–M.
  3. Fix the billing, or register a **self-hosted runner** on Ben's PC (self-hosted runners use no hosted minutes; check whether a payment-failed account still schedules them). Effort S once billing is clear.
- **Trade-offs:** (1) slows each release a little. (2) needs a clean worktree so local edits don't leak into the result. (3) a self-hosted runner competes with Gradle for RAM (memory: builds get 5–10x slower), so give it one job at a time.

### OPS-02 The pnpm pin can be fixed in one line; the env-var workaround in CLAUDE.md doesn't reach nested pnpm
- **Severity:** high (it breaks the project's own gate command). **Confidence:** high (reproduced). **Tag:** NEW. The quirk is described in CLAUDE.md and in memory but has no open-items row.
- **Location:** `package.json` (`"packageManager": "pnpm@10.28.0"`), `.npmrc` (only `node-linker=hoisted`), `pnpm-workspace.yaml`; CLAUDE.md "The owner's PC" paragraph.
- **Evidence:**
  - Global pnpm is 10.34.6 on Node v26.9.0. Every `pnpm` call tries to switch to 10.28.0 and fails: `spawnSync C:\Users\bentz\AppData\Local\pnpm\.tools\pnpm\10.28.0\bin\pnpm ENOENT`. This is a pnpm-on-Windows bug: `10.28.0` is a symlink to a `_tmp_` directory, and it spawns `bin\pnpm` without the `.CMD` extension.
  - Each failed switch leaves a directory behind. There are **76** leaked `10.28.0_tmp_*` directories (37 MB) in `%LOCALAPPDATA%\pnpm\.tools\pnpm\`.
  - Scratchpad experiment, a package with `packageManager: pnpm@10.28.0` and a script `outer` = `pnpm run inner`:
    - `npm_config_manage_package_manager_versions=false pnpm run outer` → the outer call works, the **nested one fails** with the same switch error. pnpm does not pass that env var to scripts. That is exactly why `check`, `build-content`, `typecheck`, `test` and `importance` fail.
    - `.npmrc` with `manage-package-manager-versions=false` → outer and nested both print `10.34.6`. ✔
    - `pnpm-workspace.yaml` with `managePackageManagerVersions: false` → outer and nested both work. ✔
    - Pin bumped to `pnpm@10.34.6` (matching the global) → works. ✔
  - Side observation: `node_modules/.modules.yaml` lists `ignoredBuilds: workerd, esbuild` (pnpm 10 blocks dependency build scripts). They work today through their optional platform packages, but this is implicit.
- **Why it matters:** `pnpm check` is the documented gate (CLAUDE.md, CI) and can't run on the only machine that gates anything. Agents hand-assemble the parts, and the hand-assembled versions differ: CLAUDE.md's build-content fallback passes `../../generated/packs`, the phone build's content step doesn't.
- **Best fix:**
  1. Add `managePackageManagerVersions: false` to `pnpm-workspace.yaml`. It is the forward-compatible place: pnpm 11+ reads pnpm settings only from the workspace file, not `.npmrc`. While there, move `node-linker=hoisted` to `nodeLinker: hoisted` and add `onlyBuiltDependencies: []` / `ignoredBuiltDependencies: [esbuild, workerd]` so the build-script decision is explicit.
  2. Bump `packageManager` to `pnpm@10.34.6` (or the latest 10.x, 10.34.8) so CI (`pnpm/action-setup` reads the field) and the PC run the same version. With (1), a later drift only prints a warning.
  3. Rewrite the CLAUDE.md "owner's PC" paragraph to "`pnpm check` works". Drop the env var from `phone-build.ps1` and from memory.
  4. Ben can delete the 76 `10.28.0_tmp_*` directories (outside the repo).
- **Trade-offs:** turning the switch off means a dev with a very different pnpm major won't be forced onto the pinned one. Acceptable: the lockfile format (v9) is shared across pnpm 9–10, and CI still pins. Corepack is no alternative here: it is not installed (`which corepack` finds nothing; nvm's Node 26 no longer bundles it), and `COREPACK_ENABLE_AUTO_PIN=0` is set. **Effort S.**

### OPS-03 Node version drift: the PC runs Node 26, CI Node 22, and nothing pins it
- **Severity:** medium. **Confidence:** high. **Tag:** NEW (T17 only bumped `engines`).
- **Location:** root `package.json` `engines.node ">=22.6"`; `tools/translit`, `tools/unit-pack` and `tools/validate-content` still say `">=20"`; `ci.yml` `node-version: 22` (three jobs plus quota.yml); no `.nvmrc`, `.node-version`, `devEngines` or `engine-strict`.
- **Evidence:** `node --version` on the PC is `v26.9.0` (nvm). Tests are therefore only ever run on 26, while CI (when it runs) and the docs assume 22. Some behaviour differs between the two: type stripping is on by default from 22.18/23.6, and `tts:manifest` passes `--experimental-strip-types`.
- **Why it matters:** "works on my machine" differences between the only test environment and the declared one, and agents in fresh worktrees use whatever Node is active.
- **Best fix:** choose one LTS line (Node 24 "Active LTS", or 26 now that it enters LTS) and pin it everywhere:
  - `.nvmrc` / `.node-version` with that major.
  - `"devEngines": {"runtime": {"name": "node", "version": "^24", "onFail": "error"}}` in the root package.json (pnpm 10.14+ honours it).
  - `node-version-file: .nvmrc` in all CI jobs.
  - The three `>=20` engines aligned to the root.
- **Trade-offs:** nvm-windows doesn't auto-switch on `.nvmrc`, but `devEngines` makes a mismatch fail loudly. **Effort S.**

### OPS-04 Worktree and branch sprawl: 87 worktrees, 59 full installs, 380+ merged branches
- **Severity:** medium. **Confidence:** high (counts); disk size not measured (`du` timed out after more than 100 s on a single worktree). **Tag:** NEW.
- **Location:** `.claude/worktrees/` (git-ignored), sibling directories `C:\dev\ArabicLearning-{b,build,catchup,fixes,gfix,s4,split,temp}`.
- **Evidence:**
  - Worktrees: `git worktree list` shows **88** (main + 8 siblings + **79** under `.claude/worktrees`). **59** of the 79 have their own hoisted `node_modules`. **62** of the 79 worktree branches are already merged into `origin/main`. `.claude/worktrees/` also holds **17 loose files** (`e2e-133.log`, `pr-133.md`, `long-report.txt`, …).
  - Branches: **226** local branches, 186 merged into local `main`; **199** remote branches, **195** merged into `origin/main`. GitHub's "Automatically delete head branches" is evidently off.
  - The desktop app's storage report sees only 19 app-made worktrees (1.3 GB). The CLI agent worktrees above are not counted there.
- **Why it matters:** gigabytes of duplicate `node_modules` (hardlinks soften this, and Windows Defender scans them: E2). Slow `git` operations (`git worktree list`, `branch -a`, `for-each-ref`). Agents pick the wrong worktree or branch. Ripgrep across the repo timed out in this audit.
- **Best fix:**
  1. One-off cleanup: for each worktree whose branch is merged into `origin/main` and whose tree is clean, run `git worktree remove` (or `rmdir /s /q \\?\…` for long paths, as memory notes), then `git worktree prune`. Delete merged local branches with `git branch --merged origin/main | xargs git branch -d`. Delete merged remote branches. **Only after their PRs are merged** (memory: deleting the branch first closes the PR).
  2. Turn on "Automatically delete head branches" in the repo settings.
  3. Add a `tools/cleanup-worktrees` script (dry-run by default) and run it after each release.
  4. Agents should put logs in the scratchpad, not `.claude/worktrees/`.
- **Trade-offs:** some unmerged worktrees hold live work (`section4`, `catchup-lessons`); the script must skip unmerged or dirty trees. **Effort S.**

### OPS-05 The owner's main checkout drifts far behind `origin/main` and is shared by concurrent sessions
- **Severity:** medium. **Confidence:** high. **Tag:** NEW.
- **Location:** `C:\dev\ArabicLearning` (branch `main`).
- **Evidence:** local `main` is c78e4bbb (1.9.66 in commit messages, `app.json` 1.9.67). `origin/main` is 1.9.80, **67 commits ahead**, 768 files changed. Memory: "Another Claude session often works in `C:\dev\ArabicLearning` at the same time and switches its branch". Releases build from `C:\dev\ArabicLearning-build` at `origin/main`, so nothing forces the main checkout forward.
- **Why it matters:** sessions that start here read stale docs (open-items, CLAUDE.md), stale code and stale `generated/content`. Audits and briefs are written against an old tree (this audit had to re-check everything). A branch cut from the local `main` starts 67 commits back and invites conflicts on `app.json` and `changelog.ts`.
- **Best fix:**
  - Treat the main checkout as read-only and always current: a `SessionStart` hook (or the first step of every brief) runs `git fetch` and warns when `HEAD` is behind `origin/main`. Agents always branch from `origin/main` (`git worktree add -b x ../wt origin/main`), never from local `main`.
  - Optionally `git pull --ff-only` in the hook when the tree is clean and on `main`.
- **Trade-offs:** an auto-pull under a running session can surprise it; warn-only is safer. **Effort S.**

### OPS-06 No linter or formatter anywhere
- **Severity:** medium. **Confidence:** high. **Tag:** NEW. The audit's D10/M17 closed the doc side by removing the claimed rule; nothing was added.
- **Location:** repo-wide. No `eslint*`, `prettier*`, `biome*`, `.editorconfig` or `lint-staged`/husky. No lint script in any package.json.
- **Evidence:** `git ls-files | grep -iE "eslint|prettier|editorconfig|biome"` is empty. Styles visibly differ: `backend/api/vitest.config.ts` uses double quotes, `apps/mobile/vitest.config.ts` single. The previous audit found bug classes a linter catches mechanically: M2 (recorder not stopped on unmount), M8 (`setTimeout` never cleared), M15 (dead props), M17 (physical `left/right` styles).
- **Why it matters:** about 300 React files edited by many parallel agents with no `react-hooks/rules-of-hooks` or `exhaustive-deps` check, no unused-code detection and no consistent formatting. Diffs grow noisy and hook bugs reach the phone.
- **Best fix:**
  - ESLint flat config: `eslint-config-expo` (flat) + `eslint-plugin-react-hooks` + `@typescript-eslint` (type-aware only for `packages/core` if speed matters).
  - A tiny local rule or `no-restricted-syntax` banning `left`/`right`/`marginLeft`/`paddingRight` style keys in favour of `start`/`end` (the RTL rule docs/03 used to promise).
  - Prettier (or Biome for both lint and format at about 20x the speed, with less RN-specific coverage) with one `.editorconfig`.
  - Add `lint` to every package and to `pnpm check`.
  - Land it in two PRs: (1) config plus a one-time format commit listed in `.git-blame-ignore-revs`, (2) fix or suppress existing lint errors, ratcheting warnings to errors.
- **Trade-offs:** the one-time format commit touches every file and conflicts with open branches (`section4`, `catchup-lessons`), so land it right after those merge. **Effort M.**

### OPS-07 UI code has no automated tests except a manually run e2e; several feature areas have none at all
- **Severity:** medium. **Confidence:** high. **Tag:** NEW.
- **Location:** `apps/mobile/vitest.config.ts` (`include: ['src/**/*.test.ts']`, `environment: 'node'`), `apps/mobile/src/**`, `apps/mobile/e2e/`.
- **Evidence (origin/main):**

  | Area | Source files | Test files |
  |---|---|---|
  | components (`features`/`data`/`ui` .tsx) | 103 | **0** (no `*.test.tsx` exists; the include glob would not even run one) |
  | `src/app` routes | 23 | 0 |
  | `features/characters` | 4 | 0 |
  | `features/onboarding` | 2 | 0 |
  | `features/whatsNew` | 2 | 0 |
  | `features/boot` | 1 | 0 (the init-error screen guarding saved progress) |
  | `features/practice` | 1 | 0 |
  | `features/audio` | 6 | 1 (`listenWindow` only; the shared-player and missing-clip-is-silent logic is untested) |
  | `features/speech` | 6 | 1 |
  | `core/signals` | 4 | 1 |
  | `core/sync` | 8 | 1 (but 839 lines) |
  | `tools/tts-azure` | 6 | 0 (no `test` script) |
  | `tools/unit-pack` | 1 | 0 |

  By contrast, core has 63 test files and 1411 tests, all passing (run here: 146 s wall, 313 s cumulative import under load). `backend/api` has 26 test files for 47 sources, `mobile/data` 49 for 91.
  
  e2e: `e2e:web` (course for m and f) is in CI (which never runs). `e2e:challenge`, `e2e:testout`, `e2e:sync` and `e2e:dialogue-skip` are referenced nowhere outside package.json.
- **Why it matters:** the "rendering shell" holds real logic (player state, audio lifecycle, report sheet, onboarding). Nothing catches a regression there before Ben's phone, and the e2e that would is run "only after large changes".
- **Best fix:**
  1. Add a second vitest project for `*.test.tsx` with `@testing-library/react-native` (jest-expo preset is the beaten path; vitest + RNTL works with `react-native-web` aliasing). Start with smoke renders of each exercise component over a fixture exercise, the boot error screen, and `whatsNew`.
  2. Put all e2e scripts behind one `e2e:all` and run it in the release script for releases that touch the player/engine (as CLAUDE.md already intends), recording the result in the PR.
  3. Add `test` scripts to `tts-azure` (manifest key derivation against `tts-eleven/lines.mjs`) and `unit-pack` (round trip, T8's history).
- **Trade-offs:** an RN component-test harness has setup cost (mocks for expo-audio, expo-sqlite, reanimated). Keep component tests few and behavioural. **Effort M.**

### OPS-08 Course audio lives in git and grows with every re-voice and every unit
- **Severity:** medium. **Confidence:** high. **Tag:** NEW.
- **Location:** `apps/mobile/assets/audio/tts/*.mp3`; `tools/tts-azure/manifest.json` (930 KB, the largest text file).
- **Evidence:** `origin/main` tree: 72.3 MB in total, of which **3652 mp3 files are 58.4 MB**. `git rev-list --objects --all -- apps/mobile/assets/audio` lists **7268** mp3 objects, so about half the audio blobs in history are superseded takes. ElevenLabs takes overwrite the Azure clip of the same key (ADR 0015), and retakes overwrite again. Pack size is 113 MB, plus 34 MB loose (`git count-objects -vH`), at u29 of 82 planned units.
- **Why it matters:** clone, fetch and worktree-creation time and disk scale with it: every new worktree checks out all 58 MB, and there are 87 worktrees. By C2 the history plausibly passes 0.5–1 GB. GitHub warns at 1 GB repo size and blocks single files over 100 MB.
- **Best fix (in order of payoff and effort):**
  1. Now: `git gc` / `git maintenance start` (2738 prune-packable objects), and `git clone --filter=blob:none` / sparse checkout for agent worktrees that don't need audio. Content and code agents rarely do.
  2. Medium term: keep generated audio outside git. Store the mp3s in R2 (the Worker already serves `/content/*` packs, ADR 0007 §4), keyed by the clip hash the app already uses. Commit only the `applied/*.json` manifests, and fetch the clips in `build-content` / `phone-build` with hash checks.
  3. Git LFS is the off-the-shelf alternative, but on GitHub it bills storage and bandwidth, and the account's billing is already blocked (E1), so LFS would fail the same way.
- **Trade-offs:** (2) adds a network dependency to builds (cache locally) and loses "git log shows which take shipped" unless the applied JSON records it, which it already does by key. **Effort M** for (2), **S** for (1).

### OPS-09 Release APKs are signed with the public debug keystore
- **Severity:** medium. **Confidence:** high. **Tag:** NEW.
- **Location:** generated `apps/mobile/android/app/build.gradle` (git-ignored, from `expo prebuild`), as built in `C:\dev\ArabicLearning-build`: `release { signingConfig signingConfigs.debug }`. No signing config or plugin in `app.json` or the repo.
- **Evidence:** lines 110–115 of the build worktree's `build.gradle`, with the template comment "In production, you need to generate your own keystore file."
- **Why it matters:** Ben's rule is "never uninstall (that wipes local progress)". Any future properly signed build (Play Store, a shared APK, EAS) has a different signature and **cannot install over** the debug-signed app without an uninstall. The debug key is also public, so anyone can sign an APK that installs over his. The longer this runs, the more local-only progress is at stake (guests have no sync).
- **Best fix:** generate an upload/release keystore now and keep it outside the repo (password manager plus backup). Wire it through a small config plugin or `android/gradle.properties` that prebuild preserves (e.g. `expo-build-properties` is not enough; use a custom plugin that injects `signingConfigs.release` reading `ARABIC_KEYSTORE_*` env vars). Do one planned migration: sign in and sync, or export progress, then uninstall and install the release-signed build. **Effort S–M.**
- **Trade-offs:** one-time progress migration on the phone. A lost keystore means the same problem later, so back it up.

### OPS-10 Version numbers collide across parallel branches, releases are not tagged, and nothing ties the changelog to `app.json`
- **Severity:** medium. **Confidence:** high. **Tag:** NEW.
- **Location:** `apps/mobile/app.json` `expo.version`; `apps/mobile/src/data/changelog.ts` ("Add an entry with every version bump"); `phone-build.ps1` (versionCode = major·10000 + minor·100 + patch).
- **Evidence:**
  - Commit subjects: 8 version numbers were used by more than one release commit (`1.9.59` ×4; `1.9.15`, `1.9.20`, `1.9.28`, `1.9.29`, `1.9.56`, `1.9.60`, `1.9.66` ×2 each), e.g. `56fc910b 1.9.66: lesson names…` and `4c9120dc 1.9.66: عبراني…`, resolved by a merge that bumped to 1.9.67.
  - `git tag` is empty.
  - No test checks `changelog[0].version === app.json expo.version` (grep for `changelog` in `*.test.*` on origin/main finds nothing).
  - The versionCode formula caps minor and patch at 99. At the current pace (about 14 patch releases a day on 2026-10-24) 1.9.99 is days away. The script throws, so it's caught, but someone must then decide to go to 1.10.0.
- **Why it matters:** two different builds share one versionCode or name, so Ben can't tell which is on the phone. The phone refuses a "lower" versionCode after a collision. Learner problem reports carry an app version that is ambiguous. No tags means no easy `git diff v1.9.79 v1.9.80` for what shipped.
- **Best fix:**
  1. Bump the version at release time, not on feature branches. A `tools/release` script (run on `origin/main` in the build worktree) bumps `expo.version`, moves an "Unreleased" changelog block to that version, commits, tags `v1.9.81`, pushes, then runs phone-build and the web deploy. Feature PRs only add to "Unreleased".
  2. A unit test asserting that the changelog head equals `app.json` and that versions strictly decrease.
  3. Plan the 1.10.0 rollover (or change the formula to major·1,000,000 + minor·1,000 + patch, which still fits Android's 2.1e9 limit and stays monotonic).
- **Trade-offs:** changes the "bump on every PR" habit in memory and briefs. **Effort S–M.**

### OPS-11 Mobile is less strict than the packages; tool `.mjs` code is untyped
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Location:** `apps/mobile/tsconfig.json` (extends `expo/tsconfig.base`, adds only `strict: true`). `tsconfig.base.json` (packages, backend, tools) has `strict` and `noUncheckedIndexedAccess`. `tools/validate-content/index.mjs` (68 KB, "the authority"), `tools/tts-eleven/*.mjs`, `tools/unit-pack/index.mjs`, e2e `.mjs` have no `// @ts-check` / `checkJs`.
- **Evidence:** `tsc --noEmit -p apps/mobile` on the local (stale) checkout gives 1 error: `src/features/profile/ProfileScreen.tsx(95,42): '"/settings"' is not assignable` to the typed-routes union. That is probably stale generated `.expo/types` typed routes, since the tsconfig includes `.expo/types/**/*.ts`, which is git-ignored and machine-local. Typecheck results therefore depend on whether `expo start` or `export` regenerated the types. With `--noUncheckedIndexedAccess` there is exactly one more: `src/data/packs/update.test.ts(157,5): Object is possibly 'undefined'`. So the stricter flag costs **one** fix. Separately, make typed routes deterministic: run `npx expo customize`/`expo-router` type generation in `typecheck`, or exclude `.expo/types` and turn typed routes off in tsc.
- **Why it matters:** cheap safety left on the table. The validator is the content authority and is untyped JS.
- **Best fix:** add `"noUncheckedIndexedAccess": true` to the mobile tsconfig (about one fix). Add `// @ts-check` plus JSDoc to the validator and tts tools, or a `tsconfig.tools.json` with `allowJs` + `checkJs` included in `typecheck`. **Effort S** for mobile, **M** for checkJs on the tools.

### OPS-12 Duplicate and split dependency versions
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Location:** `pnpm-lock.yaml`, package.json files.
- **Evidence:**
  - TypeScript `~6.0.3` in `apps/mobile` vs `~5.9.0` everywhere else. The lock has `typescript@5.9.3` and `@6.0.3`, and the hoisted `node_modules/typescript` is 5.9.3. npm `latest` is 7.0.2.
  - `zod@3.25.76` (transitive), `zod@4.4.3` (transitive) and `zod@4.6.5` (direct) all present.
  - `wrangler@4.124.0` (pulled by `@cloudflare/vitest-pool-workers`, whose workerd lags; `backend/api/vitest.config.ts` pins an older `compatibilityDate` for tests) and `@4.147.0` (direct).
- **Why it matters:** two TypeScript majors mean the mobile typecheck and the package typecheck use different compilers on the same shared source (mobile compiles `@app/core` from source). Minor bundle and confusion cost for zod.
- **Best fix:** align on one TypeScript (6.0.x workspace-wide via root devDependency plus `pnpm.overrides`/catalog; evaluate TS 7's Go compiler separately, since the typecheck takes minutes here). Use a pnpm **catalog** (`catalog:` in pnpm-workspace.yaml) for typescript, vitest, zod, @types/node so versions are declared once. Bump `@cloudflare/vitest-pool-workers` when a release matches wrangler 4.147. **Effort S.**

### OPS-13 Expo SDK 57 is one major behind
- **Severity:** low. **Confidence:** high (npm registry). **Tag:** NEW.
- **Location:** `apps/mobile/package.json` (`expo ~57.0.26`, RN 0.86.3, React 19.2.3).
- **Evidence:** `npm view expo dist-tags`: `latest` 58.0.19 (58.0.0 published 2026-09-29), `sdk-57` 57.0.31. The app is on 57.0.26 (5 patches behind on its own line).
- **Why it matters:** Expo supports roughly the current and previous SDK. SDK 57 drops out when 59 ships (about Q1 2027). Patch releases on 57 carry fixes (expo-audio and expo-router are in active use).
- **Best fix:** now, `npx expo install --fix` to take the 57.0.x patches (no native fingerprint change for most, so no prebuild). Schedule SDK 58 as its own PR after `section4` and `catchup` merge. It forces `prebuild --clean` and a full Gradle build, so run the e2e. **Effort S** for patches, **M** for SDK 58.

### OPS-14 `.claude/` and `tools/tts-triage` are half in, half out of git
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Location:** root `.gitignore` ignores only `.claude/settings.local.json` and `.claude/worktrees/`. Untracked: `.claude/skills/triage-reports/SKILL.md` (a project skill), `.claude/p4/p4-google-token.html` (a 160 KB explainer figure; despite the name, no token inside), `tools/tts-triage/` (11 Python files with their own `.gitignore` for `.venv/` and `out/`, no `requirements.txt`).
- **Evidence:** `git status`: `?? .claude/`, `?? tools/tts-triage/`.
- **Why it matters:** the `triage-reports` skill exists only in this checkout, so every worktree and agent clone lacks it. A careless `git add -A` would commit scratch HTML. `tts-triage` (the Gemini second-ear tooling in memory) can't be reproduced without its pip deps.
- **Best fix:** commit `.claude/skills/` (and a shared `.claude/settings.json` if one is wanted). Add `.claude/*` with `!.claude/skills/` and `!.claude/settings.json` to `.gitignore`. Either commit `tools/tts-triage` with a `requirements.txt` (pinned) and a README, or move it out of the repo tree. **Effort S.**

### OPS-15 Web-deploy and release procedures live only in memory notes, not in the repo
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Location:** memory `web-deploy-per-release.md` and `dev-env-quirks.md`, vs `backend/api/README.md` "Deploy" (which documents `pnpm --filter @app/api run deploy` and the CI job). The CI `deploy-api` job is the only scripted version, and it can't run (E1).
- **Evidence:** the real steps only in memory:
  - build in `C:\dev\ArabicLearning-build` at origin/main;
  - `EXPO_OFFLINE=1 … export:web` (with `--clear` when `expo.extra` changed);
  - `wrangler d1 migrations list --remote` first;
  - `node scripts/assemble-public.mjs`, then **wait until the dist-public file count settles**, because "deploy right after assemble hit Windows 'missing file' errors";
  - `env -u CLOUDFLARE_API_TOKEN npx wrangler deploy`;
  - smoke checks `/` 200, `/v1/me` 401, `/content/manifest.json` contentVersion.
  
  Also: deploying from a tree without `dist-web` replaces production with the placeholder page.
- **Why it matters:** not reproducible by anyone without this memory. Easy to deploy a placeholder or stale web app. The "wait for the file count" step points at a real race in `assemble-public.mjs` on Windows, which a script should fix rather than work around.
- **Best fix:** a `tools/release/deploy-web.ps1` (or `.mjs`) that refuses unless the tree is clean at `origin/main`, runs the export with `--clear`, asserts `dist-web/index.html` exists, lists pending migrations and stops if there are any (applying stays a human call), assembles and verifies file counts and hashes, deploys, then runs the three smoke checks. Investigate why assemble returns before its copies are flushed (an un-awaited async copy or an antivirus lock), make it await, and add a post-assemble check. Merge it with OPS-10's release script. **Effort S–M.**

### OPS-16 CI workflow details (for when it runs again)
- **Severity:** low. **Confidence:** medium. **Tag:** NEW (T11 added permissions, timeouts and concurrency).
- **Location:** `.github/workflows/ci.yml`, `quota.yml`.
- **Evidence:**
  - `actions/checkout@v4`, `setup-node@v4`, `pnpm/action-setup@v4`, `upload-artifact@v4`: the v4 actions run on the Node 20 Actions runtime, which GitHub is retiring; current majors exist.
  - Node 22 hard-coded in four places (OPS-03).
  - The `check` job runs only `validate-content`, `build-content`, `typecheck`, `test`. There is no doc-lint job of its own (it runs inside `pnpm test`, fine) and no lint (OPS-06).
  - e2e runs only `e2e:web`; the other four e2e scripts never run (OPS-07).
  - Playwright browsers are re-downloaded every run (no cache).
  - `deploy-api` repeats a full install, build and export instead of reusing artifacts from `e2e-web`.
- **Why it matters:** low today (CI is off), but the file should be correct when billing returns, and for a self-hosted runner.
- **Best fix:**
  - Bump the actions majors and use `node-version-file`.
  - Cache `~/.cache/ms-playwright` keyed on the playwright version.
  - Have `e2e-web` upload `dist-web` and have `deploy-api` download it (one export, the one that was tested). Note that e2e exports with `E2E_NO_ACCOUNTS=1` while production must not, so it needs two exports or a runtime flag.
  - Add a nightly `e2e:all` schedule.
- **Effort S.**

### OPS-17 Core test suite is slow for a pure-TS package
- **Severity:** low. **Confidence:** medium (measured under heavy parallel load). **Tag:** NEW.
- **Location:** `packages/core` (no vitest config, so defaults apply).
- **Evidence:** `npx vitest run`: 63 files, 1411 tests, **146 s** wall, `transform 137 s, import 313 s, tests 309 s`. The import time dominates, consistent with many test files each importing the compiled `generated/content/course.json` and engine modules.
- **Why it matters:** the gate is run by hand many times a day by parallel agents. Memory reports vitest 5 s timeouts when several agents run at once.
- **Best fix:** profile with `vitest --reporter=verbose --logHeapUsage`. Load `course.json` once in a `globalSetup`/shared module and inject it (`provide`/`inject`). Consider `pool: 'threads'` with `isolate: false` for pure core tests (safe when tests don't mutate module state, and core is immutable by design). **Effort S–M.**

### OPS-18 Machine-specific paths and a mangled path in tracked files
- **Severity:** nit. **Confidence:** high. **Tag:** NEW.
- **Location:** CLAUDE.md and `tools/char-art/index.mjs:7` say "`C:devCharacters`" (backslashes lost). `tools/phone-build/phone-build.ps1` defaults `-Worktree C:\dev\ArabicLearning-build` and `-JavaHome C:\Program Files\Microsoft\jdk-17.0.20.101-hotspot`.
- **Why it matters:** the char-art source path is unreadable as written. The phone-build defaults break on any other machine or JDK patch update.
- **Best fix:** write `C:\dev\Characters` correctly, or read it from an env var. In phone-build, take JDK from `JAVA_HOME` when set and fall back to the hard-coded path. **Effort S.**

### OPS-19 CLAUDE.md "owner's PC" guidance is wrong in a detail and will go stale
- **Severity:** nit. **Confidence:** high. **Tag:** NEW.
- **Location:** CLAUDE.md "The owner's PC" paragraph; memory `dev-env-quirks.md`.
- **Evidence:** it says that with the env var set, "`pnpm -r …` and `pnpm --filter …` run". True for direct calls, but any script that re-invokes pnpm still fails, because the env var isn't passed to nested pnpm (OPS-02 experiment). Once OPS-02 lands, the paragraph and the memory note should be deleted.
- **Best fix:** with OPS-02. **Effort S.**

### OPS-20 `.gitattributes` / CRLF is fine now; one leftover
- **Severity:** nit. **Confidence:** high. **Tag:** KNOWN (E3, already deleted on origin/main by 615b06ca).
- **Evidence:** `git ls-files --eol`: 1233 `i/lf`, 3252 `i/-text`, **0** `i/crlf` or `i/mixed`. `.gitattributes` has `* text=auto eol=lf` plus binaries. Local `core.autocrlf=true` is overridden by `eol=lf`. `.webp`, `.wav` and `.ico` aren't listed as binary, but `text=auto` detects them, so it is harmless.
- **Best fix:** optionally add `*.webp binary`, `*.wav binary` for explicitness. Nothing else. **Effort S.**

### OPS-21 Lockfile and phone-build reproducibility details
- **Severity:** low. **Confidence:** medium. **Tag:** NEW.
- **Location:** `phone-build.ps1` steps "install" and "content".
- **Evidence:**
  - The install step skips `pnpm install` when the lockfile hash is unchanged. A change to `.npmrc` or `pnpm-workspace.yaml` settings (e.g. OPS-02's `nodeLinker` move) or a manually broken `node_modules` is then not repaired.
  - The content step runs build-packs with only two arguments (no packs dir), while CLAUDE.md's fallback passes `../../generated/packs`, and the web deploy needs packs ("packs come from the phone build's content step" in memory, which doesn't write packs if the third argument is what produces them).
  - `-Ref origin/main` builds whatever is there, with no check (OPS-01).
- **Why it matters:** the deploy may ship stale `generated/packs` left from an earlier build.
- **Best fix:**
  - Hash `pnpm-lock.yaml` + `.npmrc` + `pnpm-workspace.yaml` for the skip decision.
  - Call the package's own `build` script (`pnpm --filter build-packs build`, working after OPS-02), so phone build, CI and deploy produce identical `generated/`.
  - Verify the build-packs CLI's default when the third argument is missing. Its `index.ts` decides; not read here, so confidence is medium.
- **Effort S.**

---

## Improvement ideas

1. **A single `release` command** (OPS-01/10/15/21 together), run on `origin/main` in the build worktree: `pnpm check` → bump version + changelog "Unreleased" → commit + tag → phone-build → deploy-web (with pending-migration stop and smoke checks) → post a summary. Today's release is about eight manual steps spread over memory notes.
2. **Local CI that posts commit statuses** (`gh api …/statuses`) so PRs show a real check even while Actions is blocked, and branch protection can require it.
3. **pnpm catalogs** for shared dev tool versions (typescript, vitest, zod, @types/node, tsx).
4. **Sparse/partial clones for agent worktrees** (`--filter=blob:none`, sparse-checkout without `apps/mobile/assets/audio`) plus a shared, read-only `node_modules` strategy. Memory says junctions break `@app/*` resolution; a `pnpm install --offline` from the store is about 3 minutes. Together these would cut worktree cost sharply.
5. **`.git-blame-ignore-revs`** with the formatter introduction (OPS-06).
6. **A nightly scheduled e2e:all** (via the self-hosted runner or a local scheduled task) so player regressions surface within a day without slowing each PR.
7. **Renovate or Dependabot** (grouped, monthly) once CI runs, mainly for Expo SDK patch lines and Cloudflare tooling. Until then, a monthly `npx expo install --check` in the release checklist.
8. **Coverage reporting** (`vitest --coverage` with v8) for core and mobile data, printed in the release summary, to watch the trend rather than gate on a number.

## Appendix: commands used (all read-only)
`git worktree list`, `git branch [-r] --merged`, `git ls-files --eol`, `git ls-tree -r -l origin/main`, `git rev-list --objects --all -- apps/mobile/assets/audio`, `git count-objects -vH`, `git diff --stat main origin/main -- <config paths>`, `npm view expo|typescript|pnpm dist-tags`, `npx vitest run` (packages/core), `npx tsc --noEmit -p apps/mobile [--noUncheckedIndexedAccess]`, pnpm switch experiments in the scratchpad `pmtest/` directories.
