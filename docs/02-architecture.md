# 02 · Technical Architecture

Status: **proposed baseline (2026-10)**. Changes to anything marked 🔒 require an ADR in `docs/adr/`.

## 1. Stack decisions

| Layer | Choice | Why |
|---|---|---|
| App 🔒 | **React Native + Expo (latest SDK), TypeScript strict, New Architecture** | One codebase for iOS/Android, EAS Build/Submit for store pipelines, OTA updates for JS; mature RTL support. |
| Navigation | Expo Router (file-based) | Deep links, typed routes. |
| Animation / "juice" | Reanimated 3+, Gesture Handler, **Rive** for character animations, Skia for the path map & celebrations, expo-haptics | Duolingo-grade feel at 60/120fps on the UI thread. |
| Styling | Design tokens (`packages/ui/tokens`) + Unistyles or NativeWind | Tokens shared with Figma; dark mode; dynamic type. |
| State | Zustand (UI/session) + TanStack Query (server) | Small, testable. |
| Local data 🔒 | **expo-sqlite + Drizzle ORM** | Offline-first: content packs, progress, SRS state, event queue. |
| SRS | **ts-fsrs** (FSRS-5/6) | State of the art scheduling; per-item stability drives transliteration fading. |
| Backend 🔒 | **Static CDN + stateless Edge Functions** (Supabase Storage/Functions or Cloudflare R2/Workers). No auth, no user database ([ADR 0001](adr/0001-no-business-features.md)) | Content delivery and vendor proxies only; nothing personal stored server-side. |
| Speech recognition | Edge Function proxy → **Google Cloud STT (Chirp, locale `ar-PS`/`ar-IL`)**; adapter interface so Azure/Whisper-class models can be swapped | Levantine-locale support; never ship vendor keys in app. ⚠️ Spike S1 must validate accuracy on learner speech. |
| Pronunciation scoring | Phase 1: transcript vs. expected, phonetic-normalized fuzzy match (see §5). Phase 2: phoneme-level scoring model (fine-tuned) | Honest, shippable now; upgrade path. |
| Audio | **Human native recordings** (2+ voices), AAC/Opus 64kbps, CDN; expo-audio | Pedagogical quality. TTS (voice-clone of our own speakers, labelled) only for long-tail. |
| AI conversation (Section 5) | Edge Function → Claude API, strict dialect system prompt + MSA-guard post-filter + allowed-vocab constraint | Free practice with characters. |
| Analytics | PostHog (self-hostable, EU), anonymous install ID, opt-out in settings | Funnels, retention, A/B on lesson design. |
| Crash/perf | Sentry | |
| Push | Expo Notifications (APNs/FCM) | Streak reminders, smart timing. |
| CI/CD | GitHub Actions + EAS Build/Submit/Update | Lint, typecheck, tests, content validation, store builds. |

## 2. Monorepo layout (pnpm workspaces + Turborepo)

```
apps/
  mobile/                 # Expo app (Expo Router: app/(tabs)/learn, practice, profile…)
packages/
  core/                   # PURE TS, no RN imports: lesson engine, answer-match, SRS adapter, XP/streak rules
  content-schema/         # Zod schema mirroring docs/05-content-schema.md + generated TS types
  ui/                     # design tokens + primitive components (Button, Tile, ArabicText, ProgressBar…)
  speech/                 # recorder + STT client adapter interface
  db/                     # Drizzle schema (local SQLite) + migrations
backend/
  functions/              # stt-proxy, ai-conversation (stateless, attested, rate-limited)
content/                  # course YAML (see 05)
tools/
  validate-content/       # schema + lint + pedagogy checks (CI gate)
  build-packs/            # YAML → versioned JSON packs + manifest
  translit/               # Arabic → Hebrew auto-transliterator (rule-based, used to verify/propose)
docs/
```

**Rule:** `packages/core` holds all learning logic and is 100% unit-testable without a device. The app is a thin rendering shell over it.

## 3. Lesson engine (packages/core)

```
LessonSession = buildSession(lesson, srsState, userPrefs)
  1. Take authored exercises.
  2. Inject 2–4 SRS-due review exercises (generated from templates per item kind) at positions 4, 8, 12.
  3. Apply prefs: no-mic → replace speak* with tile_build/listen_select; no-audio → replace listen* with read*.
  4. Apply transliteration tier per item (04-curriculum §4).
session.submit(answer) → { verdict: correct | almost | wrong, feedback, correctAnswer }
  - wrong → exercise re-queued at end (Duolingo pattern), item lapse recorded in FSRS.
session.finish() → { xp, accuracy, newItemsLearned, srsUpdates[], events[] }
```
Exercise generators (for SRS reviews & "Practice" tab) create `listen_select`, `translate_select`, `tile_build`, `type_ar`, `speak` from any `LexiconItem` + distractor picker (same POS, already-learned, not semantically equal).

## 4. Data model

**Local (SQLite)** — the only store of user data:
`content_pack(version, unitId, json)`, `item_state(itemId, fsrs_card_json, due, translitTier)`, `lesson_progress(lessonId, crowns, bestAccuracy, completedAt)`, `xp_log(id, amount, source, localDay)`, `streak(current, longest, lastDay, freezes)`, `achievements(id, unlockedAt)`, `user_prefs(name, addressGender, …)`.

**Server:** none for user data. No accounts, no sync ([ADR 0001](adr/0001-no-business-features.md)). Streak and XP are computed on device in local time. The data model stays sync-ready (stable IDs, append-only `xp_log`), so cloud sync can be added later without a rewrite.

**Backup (P2):** user-initiated export/import of a single JSON file via the OS share sheet.

## 5. Speaking pipeline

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
| Lesson load | < 300ms from tap (pack is local) |
| Animation | 60fps sustained; no JS-thread animations |
| App size | < 60MB install; audio streamed + cached per unit |
| Offline | Full lessons for downloaded units; everything except speech recognition works offline |
| Accessibility | WCAG 2.2 AA; screen reader labels on every tile (Arabic spoken via `accessibilityLanguage="ar"`); dynamic type up to 200%; reduce-motion respected |
| Privacy | GDPR + Israeli Privacy Protection Law (Amendment 13); no accounts or personal data server-side; speech audio processed and discarded; anonymous analytics with opt-out |
| Security | No secrets in app; all vendor calls through Edge Functions; App Attest / Play Integrity + per-install rate limits on every function |

## 7. Store readiness checklist (drives Phase 3 in roadmap)

- iOS: `NSMicrophoneUsageDescription` / `NSSpeechRecognitionUsageDescription` in Hebrew, privacy manifest (`PrivacyInfo.xcprivacy`), App Privacy labels (anonymous diagnostics; audio sent for processing, not stored). No sign-in, account deletion or purchase requirements apply (ADR 0001).
- Android: target latest API level required by Play, Data Safety form, `RECORD_AUDIO` runtime permission with rationale screen.
- Both: age rating (4+/Everyone; not directed at children → no COPPA kid-category), Hebrew + English store listings, screenshots RTL, accessibility statement (Israeli regulation 5568).

## 8. Testing strategy

- `packages/core`: Vitest, high coverage — lesson engine, answer matching (golden tests with real learner typos), SRS, streak/XP rules (timezone edge cases).
- `tools/validate-content`: runs on every PR touching `content/`.
- App: React Native Testing Library for components; **Maestro** E2E flows (onboarding → first lesson → streak) on CI emulators.
- Speech: offline eval set (≥ 300 learner recordings, labelled) — regression gate when changing STT vendor or thresholds.

## 9. Planned spikes (before committing)

| ID | Question | Exit criterion |
|---|---|---|
| S1 | STT accuracy on Hebrew-accented learner Levantine | ≥ 85% correct pass/fail vs. human judgment on eval set |
| S2 | Rive + Reanimated performance on low-end Android | 60fps on lesson screen with character idle |
| S3 | RTL mixed-script rendering (Arabic + Hebrew niqqud + tiles) | Correct shaping, line-breaking, font fallback on iOS & Android |
| S4 | Arabic font choice for learners | Legible vocalized text at 18–40pt; candidates: Noto Naskh Arabic, IBM Plex Sans Arabic, Readex Pro |
