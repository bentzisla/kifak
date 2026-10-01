# 02 · Technical Architecture

Status: **proposed baseline (2026-10)**. Changes to anything marked 🔒 require an ADR in `docs/adr/`.

## 1. Stack decisions

| Layer | Choice | Why |
|---|---|---|
| App 🔒 | **React Native + Expo (latest SDK), TypeScript strict, New Architecture** | One codebase for iOS/Android, EAS Build/Submit for store pipelines, OTA updates for JS; mature RTL support. |
| Navigation | Expo Router (file-based) | Deep links, typed routes. |
| Animation / "juice" | Reanimated 3+, Gesture Handler, expo-haptics; static character illustrations (SVG/PNG). Rive and Skia are **later** (ADR 0002) | Smooth, low-risk feel at 60fps on the UI thread. |
| Styling | Design tokens (`packages/ui/tokens`) + Unistyles or NativeWind | Tokens shared with Figma; dark mode; dynamic type. |
| State | Zustand (UI/session) | Small, testable. No server state in v1. |
| Local data 🔒 | **expo-sqlite + Drizzle ORM** | Progress, SRS state, streak/XP. Content is bundled JSON, read-only. |
| SRS | **ts-fsrs** (FSRS-5/6) | State-of-the-art scheduling for the Practice tab. |
| Backend 🔒 | **Only `stt-proxy`** in v1 (ADR 0003): a stateless Edge Function. No auth, no user database (ADR 0001). Later: `ai-conversation` | The app stays fully usable offline; the proxy only adds the optional speech check. |
| Speech recognition (v1, optional) | Edge Function proxy → Google Cloud STT (Chirp, `ar-PS`/`ar-IL`); see §5. User can turn it off; "I said it right" always accepts | Levantine-locale support without ever blocking the learner. |
| Speaking fallback | **Record & compare** (expo-audio, local playback next to the native recording) when STT is off, offline, errors or times out (3 s) | Works offline. |
| Audio | **Human native recordings** (2+ voices), AAC/Opus 64kbps, bundled in the app (v1); expo-audio | Pedagogical quality. TTS (voice-clone of our own speakers, labelled) only for long-tail. |
| AI conversation (later) | Edge Function → Claude API, strict dialect system prompt + MSA-guard post-filter | Free practice with characters. |
| Analytics | **None in v1** (ADR 0002) | Fewer SDKs and privacy forms. |
| Crash/perf | Sentry | |
| Reminders | expo-notifications, **local** scheduled notification only | No push server. |
| CI/CD | GitHub Actions + EAS Build/Submit/Update | Lint, typecheck, tests, content validation, store builds. |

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
backend/
  functions/              # stt-proxy (v1); ai-conversation later. Stateless, attested, rate-limited
content/                  # course YAML (see 05)
tools/
  validate-content/       # schema + lint + pedagogy checks (CI gate)
  build-packs/            # YAML → JSON bundled into the app build (v1); CDN packs later
  translit/               # Arabic → Hebrew auto-transliterator (rule-based, used to verify/propose)
docs/
```

**Rule:** `packages/core` holds all learning logic and is 100% unit-testable without a device. The app is a thin rendering shell over it.

## 3. Lesson engine (packages/core)

```
LessonSession = buildSession(lesson, srsState, userPrefs)
  1. Take authored exercises.
  2. Apply prefs: "can't speak now" → skip speak* exercises; "can't listen now" → skip listen* exercises. Skipping only, no substitution.
  (v1 runs lessons exactly as authored: no injected SRS reviews, no per-item transliteration fading. ADR 0002.)
session.submit(answer) → { verdict: correct | almost | wrong, feedback, correctAnswer }
  - wrong → exercise re-queued at end (Duolingo pattern), item lapse recorded in FSRS.
session.finish() → { xp, accuracy, newItemsLearned, srsUpdates[], events[] }
```
Guided path (ADR 0003): progress is a single index into the linear lesson order; `Continue` = due review if ≥ 10 items due, else next lesson, else unit checkpoint.
Practice tab (v1, optional): picks 10–15 due items (FSRS) and reuses authored exercises (excluding `intro_card`) from each item's source lesson. No dynamic exercise generation in v1.

## 4. Data model

**Local (SQLite)** — the only store of user data:
`item_state(itemId, fsrs_card_json, due)`, `lesson_progress(lessonId, bestAccuracy, completedAt)`, `path(nextLessonIndex, includeSection0)`, `xp_log(id, amount, source, localDay)`, `streak(current, longest, lastDay)`, `user_prefs(name, addressGender, translitOn, …)`. Content is read from the bundled JSON, not SQLite.

**Server:** none for user data. No accounts, no sync ([ADR 0001](adr/0001-no-business-features.md)). Streak and XP are computed on device in local time. The data model stays sync-ready (stable IDs, append-only `xp_log`), so cloud sync can be added later without a rewrite.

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
| Offline | Everything works offline (content and audio bundled); only the optional speech check needs network |
| Accessibility | WCAG 2.2 AA; screen reader labels on every tile (Arabic spoken via `accessibilityLanguage="ar"`); dynamic type up to 200%; reduce-motion respected |
| Privacy | GDPR + Israeli Privacy Protection Law (Amendment 13); no accounts or personal data server-side; speech audio processed and discarded; anonymous analytics with opt-out |
| Security | No secrets in app; vendor calls only through attested (App Attest / Play Integrity), per-install rate-limited Edge Functions; audio discarded after transcription |

## 7. Store readiness checklist (drives Phase 3 in roadmap)

- iOS: `NSMicrophoneUsageDescription` / `NSSpeechRecognitionUsageDescription` in Hebrew, privacy manifest (`PrivacyInfo.xcprivacy`), App Privacy labels (anonymous diagnostics; audio sent for processing, not stored). No sign-in, account deletion or purchase requirements apply (ADR 0001).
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
