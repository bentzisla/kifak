# 02 · Technical Architecture

Status: **baseline (2026-10), updated for the ADRs in [adr/README.md](adr/README.md) through 0024; checked against the code on 2026-10-28**. Changes to anything marked 🔒 require an ADR in `docs/adr/`.

## 1. Stack decisions

| Layer | Choice | Why |
|---|---|---|
| App 🔒 | **React Native + Expo (latest SDK), TypeScript strict, New Architecture** | One codebase for iOS/Android; mature RTL support. Android release APKs are built on the owner's PC with Gradle (`tools/phone-build`); EAS Build/Submit and OTA updates (`expo-updates`) are **not set up** (no `eas.json`). Installed apps learn of a new build from the Worker's update channel (`GET /v1/app/android/latest`, the APK in the R2 bucket `kifak-releases`, uploaded by phone-build) and offer to download it; content already updates through the packs. |
| Navigation | Expo Router (file-based) | Deep links, typed routes. |
| Animation / "juice" | Reanimated 4 (with `react-native-worklets`), Gesture Handler, expo-haptics; static character illustrations (SVG/PNG). Rive and Skia are **later** (ADR 0002) | Smooth, low-risk feel at 60fps on the UI thread. |
| Styling | Design tokens in `apps/mobile/src/ui/tokens.ts` (spec: docs/03) over plain React Native `StyleSheet`, read through `useTheme()` | Dark mode; dynamic type. No Unistyles/NativeWind. |
| State | Zustand (UI/session), split into slices | Small, testable. Server data (friends) is cached per account. |
| Local data 🔒 | **expo-sqlite + Drizzle ORM**, one database file per account (+ guest) | Source of truth for the UI. Progress is stored as immutable events (sessions, baseline, prefs); cards, path, streak and XP are derived (ADR 0007 §3). Web: per-account `localStorage` namespaces. |
| SRS | **ts-fsrs** (FSRS-5/6) | State-of-the-art scheduling for the Practice tab. |
| Backend 🔒 | **Cloudflare Worker `backend/api`** (Hono + Drizzle on **D1**), free tier (ADR 0007). Serves `/v1/*` (auth, sync, friends), `/content/*` packs and the web app as static assets | Optional accounts and sync; the app stays fully usable offline and signed out. Portable to Node/Bun/Deno + SQLite/Postgres. |
| Accounts 🔒 | **Optional Sign in with Google** (OIDC ID token verified by the Worker; own access + rotating refresh tokens; `expo-secure-store`). Native: `react-native-nitro-google-signin` (Credential Manager); web: Google Identity Services. Apple sign-in before an iOS store build | ADR 0007 §1. |
| Speech recognition (optional) | Device recognizer via `expo-speech-recognition` (ADR 0004); see §5. User can turn it off; "I said it right" always accepts | Levantine-locale support without ever blocking the learner. |
| Speaking fallback | **Record & compare** (expo-audio, local playback next to the native recording) when STT is off, offline, errors or times out (3 s) | Works offline. |
| Audio | Pre-generated clips: ElevenLabs Eleven v4 (`tools/tts-eleven`, [ADR 0015](adr/0015-elevenlabs-audio.md): unit by unit, every clip heard by Ben before it ships). **No new Azure clip, ever** (§5b): every new or changed key gets an ElevenLabs take; the Azure neural-TTS clips that remain are frozen in `tools/tts-azure/azure-legacy.json` (it only shrinks), and `tools/tts-eleven/azure-legacy.test.mjs` fails on any clip key that is neither an applied ElevenLabs take nor legacy. What the binary bundles is set by `APP_BUNDLE` at `pnpm build-content`: `full` (the default; phone builds of a branch) bundles every unit with its audio, only the mp3s the manifest lists; `section1` (phone builds of `origin/main` since 2026-11-01, `tools/phone-build/README.md`) bundles Sections 0–1 and leaves later units and their audio to per-unit packs downloaded from the Worker. The web app always bundles the text of Sections 0–1 only (`web-course.json`) and at startup fetches every later unit's pack from `/content/` of its own deploy, by the hashed file names of the manifest compiled into it (`apps/mobile/src/data/packs/store.web.ts`, audit PERF-12); its audio stays one static file per clip. expo-audio, one shared player. **No device-voice fallback**: a missing clip is silent, because the phone's Arabic voice reads script as MSA | Offline after download; app size stays small. `tts:generate` makes no Azure clip without `--allow-azure` and never revoices or prunes an applied key (see `tools/tts-azure/README.md`). |
| AI conversation (later) | A Worker route → Claude API (key only on the server), strict dialect system prompt + MSA-guard post-filter | Free practice with characters. |
| Analytics | **First-party only** ([ADR 0029](adr/0029-first-party-usage-analytics.md)): the device measures lesson time; one anonymous batch a day to our own Worker (`POST /v1/usage`), on by default with a Settings switch. No SDK, no third party. | Measures the course (lesson length, where lessons are left) with no privacy surface beyond our own server. |
| Crash/perf | Own error reports: the app posts scrubbed reports (no user or device id) to `POST /v1/client-errors`, which only writes Workers Logs; a daily GitHub Actions job alerts at 70% of the D1/Workers free limits | No third-party crash SDK (R-03; privacy, ADR 0007 §7). |
| Reminders | expo-notifications, **local** scheduled notification only | No push server. |
| CI/CD | GitHub Actions: `ci.yml` (job `check`: validate-content, build-content, typecheck, test; job `e2e-web`; job `deploy-api` runs `wrangler deploy` when `vars.CF_DEPLOY == '1'`) and `quota.yml` (daily free-tier check). ESLint (`eslint.config.mjs`, bugs only, no formatting rules) runs inside `pnpm check`; no store pipeline. **Actions are currently blocked by the account's billing**, so the merge gate is the local `pnpm check` (one command on the owner's PC since `managePackageManagerVersions: false` in `pnpm-workspace.yaml`); `tools/phone-build/phone-build.ps1` runs it and the audio gate (`node --test tools/tts-eleven`) on the commit it builds before Gradle, and every push to `main` deploys the Worker, the web app and the packs through Cloudflare Workers Builds (`backend/api/README.md`, "Deploy"), so only a commit that passed it is merged (`docs/release.md`). With Actions off, `quota.yml`'s free-tier alert does not run either: check D1 usage in the Cloudflare dashboard by hand | Content validation, typecheck, tests, web e2e, backend deploy. |
| Web app | Expo web export served by the Worker, installable from Safari (ADR 0007 §5) | iPhone users until an iOS store build exists. |

## 2. Monorepo layout (pnpm workspaces, Turborepo for `pnpm check`)

```
apps/
  mobile/                 # Expo app (Expo Router: src/app, src/ui tokens + primitives, src/data stores/repo/sync, src/features/*)
    e2e/                  # Playwright scripts against the web export (*.web.mjs)
packages/
  core/                   # PURE TS, no RN imports: engine/ (lesson session, KIND_TRAITS per exercise kind), lesson/ (glosses
                          # and hints), answer-match/, srs/, progress/ (XP, streak, path, Continue), practice/, challenge/,
                          # sync/, signals/, text/, tts/
  content-schema/         # Zod schema mirroring docs/05-content-schema.md + generated TS types
  sync-protocol/          # Zod wire format shared by the app and the Worker (events, sync, auth)
backend/
  api/                    # Cloudflare Worker: /v1 auth, sync, friends; /content packs; web app assets (ADR 0007)
content/                  # course YAML (see 05)
generated/                # build output (course.json, packs, clip map); not hand-edited
tools/
  validate-content/       # schema + lint + pedagogy checks (CI gate)
  build-packs/            # YAML → JSON bundled into the app + versioned per-unit packs (JSON + audio bundle) for download
  translit/               # Arabic → Hebrew auto-transliterator (rule-based, used to verify/propose)
  importance/             # drafts lexicon importance tiers (ADR 0008)
  unit-pack/              # import/export a whole unit as one .pack.yaml
  tts-azure/              # clip manifest, the frozen Azure legacy list (no new Azure clip, ADR 0015 §5b)
  tts-eleven/             # ElevenLabs clips (per unit, every new or changed line) -> apps/mobile/assets/audio/tts
  phone-build/            # Android release build + adb install on the owner's PC (prebuild only when the native fingerprint changes)
docs/
```
There are no separate UI, speech or database packages: the design tokens and primitives live in `apps/mobile/src/ui`, speech in `apps/mobile/src/features/speech`, and the local SQLite schema and repo in `apps/mobile/src/data` (`db/`, `repo.*.ts`).

**Rule:** `packages/core` holds all learning logic and is 100% unit-testable without a device. The app is a thin rendering shell over it.

## 3. Lesson engine (packages/core)

```
state = createSession(lesson, prefs, opts)          // packages/core/src/engine/session.ts; immutable state
  1. Take the authored exercises.
  2. Apply prefs: "can't speak now" → skip speak* exercises; "can't listen now" → skip listen* exercises. Skipping only,
     no substitution (skipSpeakingFromHere / skipListeningFromHere do the same mid-lesson).
  (ADR 0008 replaces the old "exactly as authored" rule with three bounded additions: 3 to 8 warm-up reviews at the
   start of a lesson, more under review pressure (warmupSizeFor, ADR 0019 §2), whitelisted difficulty transforms from the challenge controller, and
   per-item transliteration fading. Generated exercises are single-item reviews built from lexicon data only.)
current(state) → the exercise to show; submit(state, answer) → new state with { verdict: correct | almost | wrong, correctAnswer, diff? }
  - wrong → exercise re-queued at the end (the common pattern in short-lesson apps); advance(state) moves on.
finishSession(state, lesson) → SessionSummary { accuracy, xp, newItemsLearned, itemGrades[] (one FSRS grade per item), graded, … }
  (packages/core/src/engine/finish.ts; the app records it as a `session` event and pays XP v2 via sessionXp)
```
A `story` lesson (ADR 0013/0014: `story` exercise + one comprehension question + one `speak_respond`) runs through the same engine; the app plays the `story` exercise in its own story player (`apps/mobile/src/features/lesson`, `storyFlow.ts`).
Guided path (ADR 0003, amended by ADR 0008, 0009, 0019, 0023, 0025 and 0036): the path is the fixed linear list of lesson and checkpoint steps and the next step is the first one not yet completed. For a learner whose reading track is on the path (ADR 0025 §3), the reading units `r01`–`r06` come first; u00 is never on the path. **This paragraph is the one description of Continue; other docs link here.** `Continue` is core's `continueAction` (`packages/core/src/progress/path.ts`), in this order: (1) the **section-refresh gate** (ADR 0009 §3, `sectionRefreshGate` in `packages/core/src/progress/sectionRefresh.ts`): while the finished section has unused items, Continue starts the refresh session and no later step opens by any route; (2) a **review step inside the unit** (ADR 0019 §2, `reviewStepGate`): while review pressure is 15 or more, up to two per unit, recorded against the lesson they follow, gone when the queue is light; (3) a **catch-up lesson**: the one the next lesson needs, else any open one in path order (ADR 0023 §4 as amended 2026-11-15, `catchUpGateState`); (4) an **extension lesson of a level in the path** (ADR 0036 §6, `extrasGate` in `packages/core/src/progress/levelLine.ts`): for a level whose extension words the learner put in the path, its first open extension lesson whose unit's goal is reached, played off the path (step -1) so `nextIndex` and the steps stay the same; (5) otherwise the next lesson; (6) otherwise the unit's checkpoint; (7) at the end of the path, "finished". ADR 0009 §2's "a due review before every next step" was withdrawn on 2026-10-07; outside the review step of (2), due items come back through lesson warm-ups, the Practice tab and the refresh.
Deep lesson (ADR 0026, `packages/core/src/deep`): `planDeepLesson` picks the chapters (`deep.yaml`) of the path lessons from the next step on for 20, 40 or 60 minutes; `buildChapterLesson` turns one into a lesson (`deep.<chapter id>`, teaching beats as `tip_card` slots, played in authored order) that runs through this engine; `chapterPassed` reads its check, and the app records the chapter as a play of its lesson that completes the step only when passed (`writeSession` `completes`).
Practice tab (optional): picks 10–15 due items by `importance weight × (1 − retrievability)` (ADR 0008) and reuses authored exercises from lessons the learner has played; items without one get a generated single-item exercise. Mastered items (ADR 0012, `isMastered`) are skipped by the section refresh, ranked last in extra practice and never warmed up before they are due; warm-ups and the refresh rank by neglect (`rankByNeglect`).

## 4. Data model

**Local (SQLite, `apps/mobile/src/data/db/migrations.ts`)** — the source of truth on the device:
- `events(id, type, created_at, local_day, payload, …)`: the immutable event log (below); everything else is derived from it or is device state.
- Derived caches, rebuilt from the log: `item_state(item_id, fsrs_card_json, due)`, `completed_steps(step_id, completed_at, best_accuracy)`, `lesson_progress(lesson_id, best_accuracy, completed_at)`, `xp_log(amount, source, local_day)`, `streak(current, longest, last_day)`, `user_prefs(name, address_gender, translit_on, …)`.
- Device state: `sync_state(cursor, last_sync_at, device_id)`, `kv(key, value)` (account owner, flags, the speaking counts `spoken_by_day`, the list of the learner's own recordings `voice_recordings`).
- The learner's own recordings (ADR 0016 §4): the first and the latest recording of each unit's final `speak_respond`, as files in `documentDirectory/voice/<store>/` (web: IndexedDB `arabic-voice`), at most 50 files (a unit's first one is never pruned). Device only: never synced, never in a report or a pack; deleted with the store's `resetAll` (`apps/mobile/src/data/voice`).
- `path(next_lesson_index, include_section0)` is the pre-event (ADR 0003) table, still created by the migrations; the path is now `completed_steps`.

Content is read from the bundled JSON and downloaded packs, not SQLite. Web keeps the same records in IndexedDB (`repo.web.ts` over `webKv.ts`, audit #30): read into memory once per store and written through, one IndexedDB transaction per repo transaction; a write IndexedDB refuses goes to `localStorage` and moves back on the next start, and an older build's `localStorage` data moves on the first start. Without IndexedDB (node, tests) it is `localStorage`. A write is durable a few milliseconds after the call, not at once.

**Events and sync (ADR 0007 §3):** user progress is written as immutable events with client UUIDv7 ids: `session` (one per finished lesson / review / checkpoint / warm-up, with per-item grades and timestamps), `baseline` (one-time snapshot of a pre-sync install) and `prefs` (account prefs, last writer wins). FSRS cards are a replayed cache; the path is the set of completed step ids (`lesson:u01.l1`, `checkpoint:u05`), never an index; streak and XP history derive from session days. Merging is a set union by event id (pure functions in `packages/core/src/sync`).

**Stores on one device (A-10):** the primary store (`arabic.db`, web prefix `arabic.`) is where a guest plays; the first account that signs in claims it (its events are pushed: the guest merge). Another account gets its own store (`arabic.<userId>.db`, web `arabic.<userId>.`). The owner is kept inside each store (kv `account_owner`); the active store is recorded in a device-level pointer (native: `documentDirectory/active_store`; web: `localStorage['device.active_store']`). A store that has an owner is never merged into another account. Clearing a store's log always gives it a new device id and no cursor, and so does every new sign-in (the server leaves a device's own events out of pulls). Tokens live outside the stores: `expo-secure-store` on native, `localStorage` keys `account.*` on web.

**Web sign-in:** Google Identity Services in redirect mode posts the ID token to `POST /v1/auth/google/web-callback` (double-submit CSRF cookie). The Worker answers with a small page (script-hash CSP, `no-store`) that puts the session into `sessionStorage["auth.handoff"]` and moves on to `/account?signedIn=1`; the app takes it out at start. Tokens never appear in a URL.

**Server (D1):** `users`, `auth_sessions` (hashed refresh tokens), `events` (`seq` cursor per user, `device_id`), `account_prefs`, `user_stats` (for friends and the daily insert budget), the friends tables (`follows`, `blocks`, `invite_codes`, `reports`), `nudges` (ADR 0010) and `problem_reports` (ADR 0011). One finished session = one event row + one stats upsert (free-tier write budget); per-user size, count and daily limits keep one account from filling the free database (docs/plans/2026-10-security-review.md). Account deletion hard-deletes every row (foreign-key cascades).

**Backup (P2, not implemented):** user-initiated export/import of a single JSON file via the OS share sheet. Signed-in learners already have their progress on the server.

## 5. Speaking pipeline

**v1 (ADR 0003 §2, replaced by [ADR 0004](adr/0004-on-device-speech-recognition.md)):** the pipeline below runs when Settings → "Automatic speech check" is on (default) and the device has a recognizer with an Arabic locale. There is **no backend and no `stt-proxy`** (nothing is uploaded). On any failure (no recognizer, no Arabic model, permission denied, error, nothing heard twice in a row) it falls back silently to record & compare; after listening stops, a text that already passes is scored at once, and otherwise the recognizer's last result is awaited for 1.5 s before the interim text is scored, and "I said it right" always accepts. Code: `apps/mobile/src/features/speech` (device probe and locale choice `engine.ts`/`locale.ts`, the hook `useSpeechCheck.ts`) and `scoreSpeech` in `packages/core/src/answer-match/match.ts`.

```
device recognizer (expo-speech-recognition; locale ar-PS, then ar-JO, ar-LB, ar-SY, ar-IL, ar; on-device when the device offers it;
                   phrase hints = expected sentence + accepted variants; listening ends on the recognizer's end-of-speech or the
                   learner's tap, hard stop after 8 s)
 → best of the recognizer's alternatives → scoreSpeech(transcript, expected[]):
     normalize both (05 §answer-match) + phonetic fold: ق/ء→ك, ث/س→ت, ذ/ز/ظ/ض→د, ح→ه (also a glottal and a Hebrew-accent fold; word boundaries ignored)
     → order-preserving token alignment (a token matches within 1 edit per 4 characters)
     → score = matched tokens / expected tokens, best over the accepted answers
 → engine/answers.ts: score ≥ 0.8 is correct, anything lower is wrong (no "almost" in speech); the learner can still accept with "I said it right"
```
Only on the unit's final `speak_respond` (`voiceCaptureOf`) the recognizer also writes what it heard to a file (`recordingOptions.persist`, Android 13+ and iOS), which the device keeps for Profile's "your voice" card (ADR 0016 §4); a failure there turns that off for the rest of the app session.

"I can't speak now" (before a lesson, or from here on in the middle of one) drops `speak` / `speak_respond` exercises, with no XP penalty.

## 6. Non-functional requirements

| Area | Target |
|---|---|
| Cold start | < 2s on mid-range Android (Pixel 6a class) |
| Lesson load | < 300ms from tap (content is bundled) |
| Animation | 60fps sustained; no JS-thread animations |
| App size | < 80MB install with Section 0–1 content and audio bundled (`APP_BUNDLE=section1`). Phone builds of `origin/main` use `section1` since 2026-11-01 (audit D9): about 11 MB of audio bundled instead of 56 MB; before that `full` gave an APK of about 120 MB |
| Offline | Everything works offline once content is on the device (Section 1 bundled; completed, current and next 2 units kept as packs). Sign-in, sync, friends and pack downloads need the network and never block learning |
| Accessibility | WCAG 2.2 AA; screen reader labels on every tile (Arabic spoken via `accessibilityLanguage="ar"`); dynamic type up to 200%; reduce-motion respected |
| Privacy | GDPR + Israeli Privacy Protection Law (Amendment 13). Accounts are optional; server stores only Google `sub`, email, display name, optional avatar URL and learning events; no personal data in logs; in-app and web account deletion; anonymous first-party usage counts only (ADR 0029: a random id unrelated to the account, 180 days, a switch in Settings), no third-party analytics |
| Security | No vendor keys or secrets in the app (only public Google client ids). The app talks to one backend, the Worker (`/v1/*`, `/content/*`): Google ID token → short-lived access JWT + rotating hashed refresh tokens (`expo-secure-store`), per-user size, count and daily limits, scrubbed client error reports (ADR 0007, `docs/plans/2026-10-security-review.md`). Speech is recognized by the device's own recognizer (ADR 0004): the app never uploads audio (record & compare plays the recording back locally), and the only audio it keeps is the learner's recording of each unit's final `speak_respond`, on the device (ADR 0016 §4); a platform recognizer may itself use the network. No attestation or `stt-proxy` exists |

## 7. Store readiness checklist (drives Phase 3 in roadmap)

- iOS: `NSMicrophoneUsageDescription` / `NSSpeechRecognitionUsageDescription` in Hebrew, privacy manifest (`PrivacyInfo.xcprivacy`), App Privacy labels (anonymous diagnostics; the app uploads no audio, but the platform speech recognizer may send it to Apple for processing, so declare that). Account deletion in-app and on the web (ADR 0007); Sign in with Apple required before an iOS store build (guideline 4.8). No purchases (ADR 0001 §1).
- Android: target latest API level required by Play, Data Safety form, `RECORD_AUDIO` runtime permission with rationale screen.
- Both: age rating (4+/Everyone; not directed at children → no COPPA kid-category), Hebrew + English store listings, screenshots RTL, accessibility statement (Israeli regulation 5568).

## 8. Testing strategy

- `packages/core`: Vitest, high coverage — lesson engine, answer matching for tiles/selection/transliteration, SRS, streak/XP rules (local-day edge cases). Other Vitest suites: `packages/content-schema`, `packages/sync-protocol`, `tools/*` (except `tools/tts-eleven`, which uses `node --test`), the app's pure and data layers (`apps/mobile`, `pnpm --filter @app/mobile test`; no component-rendering tests, no React Native Testing Library) and the Worker (`pnpm --filter @app/api test`, `@cloudflare/vitest-pool-workers` with a local D1).
- `tools/validate-content`: CI runs `pnpm validate-content`, `pnpm build-content`, `pnpm typecheck`, `pnpm test` on every PR (the four parts of `pnpm check`). While Actions are blocked by billing, run the same four parts locally before merging (on the owner's PC `pnpm check` itself cannot switch pnpm versions).
- App end-to-end: **Playwright** against the web export in Chromium (`apps/mobile/e2e/*.web.mjs`: `e2e:web` plays every unit and checkpoint for m and f, `e2e:challenge`, `e2e:testout`, `e2e:sync`); the job runs in CI as `pnpm --filter @app/mobile e2e:web` and is slow, so locally only after large changes. No Maestro and no device/emulator tests.
- Speech: no automated tests of the recognizer itself (it is the device's). `scoreSpeech` and the locale choice are unit-tested; the eval set of learner recordings is the open spike S1.

## 9. Planned spikes (before committing)

S3 and S4 are done (they ended in the current fonts, docs/06). S1 tunes STT thresholds but doesn't gate shipping (ADR 0003). S2 gates only Rive (later).

| ID | Question | Exit criterion |
|---|---|---|
| S1 | STT accuracy on Hebrew-accented learner Levantine | ≥ 85% correct pass/fail vs. human judgment on eval set |
| S2 | Rive + Reanimated performance on low-end Android | 60fps on lesson screen with character idle |
| S3 | RTL mixed-script rendering (Arabic + Hebrew niqqud + tiles) | Correct shaping, line-breaking, font fallback on iOS & Android |
| S4 | Arabic font choice for learners | Legible vocalized text at 18–40pt; candidates: Noto Naskh Arabic, IBM Plex Sans Arabic, Readex Pro |
