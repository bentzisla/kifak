# 02 · Technical Architecture

Status: **baseline (2026-10), updated for [ADR 0007](adr/0007-accounts-backend-sync-friends.md) and [ADR 0008](adr/0008-retention-and-challenge.md)**. Changes to anything marked 🔒 require an ADR in `docs/adr/`.

## 1. Stack decisions

| Layer | Choice | Why |
|---|---|---|
| App 🔒 | **React Native + Expo (latest SDK), TypeScript strict, New Architecture** | One codebase for iOS/Android, EAS Build/Submit for store pipelines, OTA updates for JS; mature RTL support. |
| Navigation | Expo Router (file-based) | Deep links, typed routes. |
| Animation / "juice" | Reanimated 3+, Gesture Handler, expo-haptics; static character illustrations (SVG/PNG). Rive and Skia are **later** (ADR 0002) | Smooth, low-risk feel at 60fps on the UI thread. |
| Styling | Design tokens (`packages/ui/tokens`) + Unistyles or NativeWind | Tokens shared with Figma; dark mode; dynamic type. |
| State | Zustand (UI/session), split into slices | Small, testable. Server data (friends) is cached per account. |
| Local data 🔒 | **expo-sqlite + Drizzle ORM**, one database file per account (+ guest) | Source of truth for the UI. Progress is stored as immutable events (sessions, baseline, prefs); cards, path, streak and XP are derived (ADR 0007 §3). Web: per-account `localStorage` namespaces. |
| SRS | **ts-fsrs** (FSRS-5/6) | State-of-the-art scheduling for the Practice tab. |
| Backend 🔒 | **Cloudflare Worker `backend/api`** (Hono + Drizzle on **D1**), free tier (ADR 0007). Serves `/v1/*` (auth, sync, friends), `/content/*` packs and the web app as static assets | Optional accounts and sync; the app stays fully usable offline and signed out. Portable to Node/Bun/Deno + SQLite/Postgres. |
| Accounts 🔒 | **Optional Sign in with Google** (OIDC ID token verified by the Worker; own access + rotating refresh tokens; `expo-secure-store`). Native: `react-native-nitro-google-signin` (Credential Manager); web: Google Identity Services. Apple sign-in before an iOS store build | ADR 0007 §1. |
| Speech recognition (optional) | Device recognizer via `expo-speech-recognition` (ADR 0004); see §5. User can turn it off; "I said it right" always accepts | Levantine-locale support without ever blocking the learner. |
| Speaking fallback | **Record & compare** (expo-audio, local playback next to the native recording) when STT is off, offline, errors or times out (3 s) | Works offline. |
| Audio | Azure neural TTS clips (`tools/tts-azure`), Section 1 bundled, later units in per-unit audio packs; expo-audio, one shared player; device `expo-speech` fallback | Offline after download; app size stays small. |
| AI conversation (later) | Edge Function → Claude API, strict dialect system prompt + MSA-guard post-filter | Free practice with characters. |
| Analytics | **None in v1** (ADR 0002) | Fewer SDKs and privacy forms. |
| Crash/perf | Own error reports: the app posts scrubbed reports (no user or device id) to `POST /v1/client-errors`, which only writes Workers Logs; a daily GitHub Actions job alerts at 70% of the D1/Workers free limits | No third-party crash SDK (R-03; privacy, ADR 0007 §7). |
| Reminders | expo-notifications, **local** scheduled notification only | No push server. |
| CI/CD | GitHub Actions + EAS Build/Submit/Update; `wrangler deploy` for the Worker (when `vars.CF_DEPLOY == '1'`) | Lint, typecheck, tests, content validation, store builds, backend deploy. |
| Web app | Expo web export served by the Worker, installable from Safari (ADR 0007 §5) | iPhone users until an iOS store build exists. |

## 2. Monorepo layout (pnpm workspaces + Turborepo)

```
apps/
  mobile/                 # Expo app (Expo Router: app/(tabs)/learn, practice, profile…)
packages/
  core/                   # PURE TS, no RN imports: lesson engine, answer-match, SRS adapter, XP/streak rules
  content-schema/         # Zod schema mirroring docs/05-content-schema.md + generated TS types
  ui/                     # design tokens + primitive components (Button, Tile, ArabicText, ProgressBar…)
  speech/                 # recorder + playback + STT client adapter (fallback to record & compare)
  db/                     # Drizzle schema (local SQLite) + migrations
  sync-protocol/          # Zod wire format shared by the app and the Worker (events, sync, auth)
backend/
  api/                    # Cloudflare Worker: /v1 auth, sync, friends; /content packs; web app assets (ADR 0007)
content/                  # course YAML (see 05)
tools/
  validate-content/       # schema + lint + pedagogy checks (CI gate)
  build-packs/            # YAML → JSON bundled into the app + versioned per-unit packs (JSON + audio bundle) for download
  translit/               # Arabic → Hebrew auto-transliterator (rule-based, used to verify/propose)
docs/
```

**Rule:** `packages/core` holds all learning logic and is 100% unit-testable without a device. The app is a thin rendering shell over it.

## 3. Lesson engine (packages/core)

```
LessonSession = buildSession(lesson, srsState, userPrefs)
  1. Take authored exercises.
  2. Apply prefs: "can't speak now" → skip speak* exercises; "can't listen now" → skip listen* exercises. Skipping only, no substitution.
  (ADR 0008 replaces the old "exactly as authored" rule with three bounded additions: up to 3 interleaved due
   reviews at the start of a lesson, whitelisted difficulty transforms from the challenge controller, and per-item
   transliteration fading. Generated exercises are single-item reviews built from lexicon data only.)
session.submit(answer) → { verdict: correct | almost | wrong, feedback, correctAnswer }
  - wrong → exercise re-queued at end (Duolingo pattern), item lapse recorded in FSRS.
session.finish() → { xp, accuracy, newItemsLearned, srsUpdates[], events[] }
```
Guided path (ADR 0003): progress is a single index into the linear lesson order; `Continue` = due review if ≥ 10 items due, else next lesson, else unit checkpoint.
Practice tab (optional): picks 10–15 due items by `importance weight × (1 − retrievability)` (ADR 0008) and reuses authored exercises from lessons the learner has played; items without one get a generated single-item exercise. Mastered items (ADR 0012, `isMastered`) are skipped by the section refresh, ranked last in extra practice and never warmed up before they are due; warm-ups and the refresh rank by neglect (`rankByNeglect`).

## 4. Data model

**Local (SQLite)** — the source of truth on the device:
`item_state(itemId, fsrs_card_json, due)`, `lesson_progress(lessonId, bestAccuracy, completedAt)`, `path(nextLessonIndex, includeSection0)`, `xp_log(id, amount, source, localDay)`, `streak(current, longest, lastDay)`, `user_prefs(name, addressGender, translitOn, …)`. Content is read from the bundled JSON, not SQLite.

**Events and sync (ADR 0007 §3):** user progress is written as immutable events with client UUIDv7 ids: `session` (one per finished lesson / review / checkpoint / warm-up, with per-item grades and timestamps), `baseline` (one-time snapshot of a pre-sync install) and `prefs` (account prefs, last writer wins). FSRS cards are a replayed cache; the path is the set of completed step ids (`lesson:u01.l1`, `checkpoint:u05`), never an index; streak and XP history derive from session days. Merging is a set union by event id (pure functions in `packages/core/src/sync`).

**Stores on one device (A-10):** the primary store (`arabic.db`, web prefix `arabic.`) is where a guest plays; the first account that signs in claims it (its events are pushed: the guest merge). Another account gets its own store (`arabic.<userId>.db`, web `arabic.<userId>.`). The owner is kept inside each store (kv `account_owner`); the active store is recorded in a device-level pointer (native: `documentDirectory/active_store`; web: `localStorage['device.active_store']`). A store that has an owner is never merged into another account. Clearing a store's log always gives it a new device id and no cursor, and so does every new sign-in (the server leaves a device's own events out of pulls). Tokens live outside the stores: `expo-secure-store` on native, `localStorage` keys `account.*` on web.

**Web sign-in:** Google Identity Services in redirect mode posts the ID token to `POST /v1/auth/google/web-callback` (double-submit CSRF cookie). The Worker answers with a small page (script-hash CSP, `no-store`) that puts the session into `sessionStorage["auth.handoff"]` and moves on to `/account?signedIn=1`; the app takes it out at start. Tokens never appear in a URL.

**Server (D1):** `users`, `auth_sessions` (hashed refresh tokens), `events` (`seq` cursor per user, `device_id`), `account_prefs`, `user_stats` (for friends and the daily insert budget), and the friends tables (`follows`, `blocks`, `invite_codes`, `reports`). One finished session = one event row + one stats upsert (free-tier write budget); per-user size, count and daily limits keep one account from filling the free database (docs/plans/2026-10-security-review.md). Account deletion hard-deletes every row (foreign-key cascades).

**Backup (P2):** user-initiated export/import of a single JSON file via the OS share sheet.

## 5. Speaking pipeline

**v1 (ADR 0003):** the pipeline below runs when "Automatic speech check" is on (default). On any failure it falls back to record & compare, and "I said it right" always accepts.

```
record (expo-audio, 16kHz mono, VAD auto-stop, ≤ 8s)
 → upload to stt-proxy (Edge Fn, device-attested, rate-limited per install; audio discarded after transcription)
 → STT (locale ar-PS, phrase hints = expected sentence + accepted variants)
 → normalize both (05 §answer-match) + phonetic fold: ق/ء/ك, ث/ت/س, ذ/د/ز, ظ/ض/ز, ح/ه tolerance per level
 → word-level alignment (Levenshtein on tokens)
 → score = matched tokens / expected tokens; ≥ 0.8 pass, 0.5–0.8 "almost" (highlight missed words), < 0.5 retry
 → after 2 failed attempts: "skip speaking for 15 min" offered (Duolingo pattern), no XP penalty
```
Latency budget: < 1.5s from stop to verdict (p75). Offline: speaking exercises auto-swapped (see §3).

## 6. Non-functional requirements

| Area | Target |
|---|---|
| Cold start | < 2s on mid-range Android (Pixel 6a class) |
| Lesson load | < 300ms from tap (content is bundled) |
| Animation | 60fps sustained; no JS-thread animations |
| App size | < 80MB install with Section 0–1 content and audio bundled |
| Offline | Everything works offline once content is on the device (Section 1 bundled; completed, current and next 2 units kept as packs). Sign-in, sync, friends and pack downloads need the network and never block learning |
| Accessibility | WCAG 2.2 AA; screen reader labels on every tile (Arabic spoken via `accessibilityLanguage="ar"`); dynamic type up to 200%; reduce-motion respected |
| Privacy | GDPR + Israeli Privacy Protection Law (Amendment 13). Accounts are optional; server stores only Google `sub`, email, display name, optional avatar URL and learning events; no personal data in logs; in-app and web account deletion; no product analytics |
| Security | No secrets in app; vendor calls only through attested (App Attest / Play Integrity), per-install rate-limited Edge Functions; audio discarded after transcription |

## 7. Store readiness checklist (drives Phase 3 in roadmap)

- iOS: `NSMicrophoneUsageDescription` / `NSSpeechRecognitionUsageDescription` in Hebrew, privacy manifest (`PrivacyInfo.xcprivacy`), App Privacy labels (anonymous diagnostics; audio sent for processing, not stored). Account deletion in-app and on the web (ADR 0007); Sign in with Apple required before an iOS store build (guideline 4.8). No purchases (ADR 0001 §1).
- Android: target latest API level required by Play, Data Safety form, `RECORD_AUDIO` runtime permission with rationale screen.
- Both: age rating (4+/Everyone; not directed at children → no COPPA kid-category), Hebrew + English store listings, screenshots RTL, accessibility statement (Israeli regulation 5568).

## 8. Testing strategy

- `packages/core`: Vitest, high coverage — lesson engine, answer matching for tiles/selection/transliteration, SRS, streak/XP rules (local-day edge cases).
- `tools/validate-content`: runs on every PR touching `content/`.
- App: React Native Testing Library for components; **Maestro** E2E flows (onboarding → first lesson → streak) on CI emulators.
- Speech: offline eval set (≥ 300 learner recordings, labelled) — regression gate when changing STT vendor or thresholds.

## 9. Planned spikes (before committing)

S3 and S4 block v1. S1 tunes STT thresholds but doesn't gate shipping (ADR 0003). S2 gates only Rive (later).

| ID | Question | Exit criterion |
|---|---|---|
| S1 | STT accuracy on Hebrew-accented learner Levantine | ≥ 85% correct pass/fail vs. human judgment on eval set |
| S2 | Rive + Reanimated performance on low-end Android | 60fps on lesson screen with character idle |
| S3 | RTL mixed-script rendering (Arabic + Hebrew niqqud + tiles) | Correct shaping, line-breaking, font fallback on iOS & Android |
| S4 | Arabic font choice for learners | Legible vocalized text at 18–40pt; candidates: Noto Naskh Arabic, IBM Plex Sans Arabic, Readex Pro |
