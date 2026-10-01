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
| Backend 🔒 | **Supabase** (Postgres, Auth, Storage, Edge Functions, RLS) | Fast to build, standard SQL, row-level security, EU region. |
| Speech recognition | Edge Function proxy → **Google Cloud STT (Chirp, locale `ar-PS`/`ar-IL`)**; adapter interface so Azure/Whisper-class models can be swapped | Levantine-locale support; never ship vendor keys in app. ⚠️ Spike S1 must validate accuracy on learner speech. |
| Pronunciation scoring | Phase 1: transcript vs. expected, phonetic-normalized fuzzy match (see §5). Phase 2: phoneme-level scoring model (fine-tuned) | Honest, shippable now; upgrade path. |
| Audio | **Human native recordings** (2+ voices), AAC/Opus 64kbps, CDN; expo-audio | Pedagogical quality. TTS (voice-clone of our own speakers, labelled) only for long-tail. |
| AI conversation (Section 5) | Edge Function → Claude API, strict dialect system prompt + MSA-guard post-filter + allowed-vocab constraint | Free practice with characters. |
| Analytics | PostHog (self-hostable, EU) | Funnels, retention, feature flags, A/B on lesson design. |
| Crash/perf | Sentry | |
| Payments | RevenueCat (StoreKit 2 / Play Billing) | Cross-platform subscriptions, receipt validation. |
| Push | Expo Notifications (APNs/FCM) | Streak reminders, smart timing. |
| CI/CD | GitHub Actions + EAS Build/Submit/Update | Lint, typecheck, tests, content validation, store builds. |

## 2. Monorepo layout (pnpm workspaces + Turborepo)

```
apps/
  mobile/                 # Expo app (Expo Router: app/(tabs)/learn, practice, profile, leagues…)
packages/
  core/                   # PURE TS, no RN imports: lesson engine, answer-match, SRS adapter, XP/streak rules
  content-schema/         # Zod schema mirroring docs/05-content-schema.md + generated TS types
  ui/                     # design tokens + primitive components (Button, Tile, ArabicText, ProgressBar…)
  speech/                 # recorder + STT client adapter interface
  db/                     # Drizzle schema (local SQLite) + migrations
supabase/
  migrations/             # Postgres schema + RLS policies
  functions/              # stt-proxy, ai-conversation, sync, delete-account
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

**Local (SQLite)** — authoritative while offline:
`content_pack(version, unitId, json)`, `item_state(itemId, fsrs_card_json, due, translitTier)`, `lesson_progress(lessonId, crowns, bestAccuracy, completedAt)`, `event_queue(id, type, payload, createdAt, synced)`, `user_prefs`.

**Server (Postgres)**:
```
profiles(id → auth.users, display_name, gender_for_address, ui_locale, created_at)
progress(user_id, lesson_id, crowns, best_accuracy, completed_at)       -- upsert
item_states(user_id, item_id, card jsonb, due, updated_at)               -- last-write-wins by updated_at
xp_events(id, user_id, amount, source, created_at)                       -- append-only, idempotent by client id
streaks(user_id, current, longest, last_day, freezes)                    -- computed server-side from xp_events
leagues(week, tier, group_id) / league_members(group_id, user_id, xp)
subscriptions(user_id, entitlement, expires_at)                          -- RevenueCat webhook
speech_attempts(id, user_id, item_id, transcript, score, audio_path?, consent) -- audio stored ONLY with opt-in
```
All tables RLS: `user_id = auth.uid()`. Leagues read via security-definer view exposing only display_name + xp.

**Sync:** client pushes `event_queue` batches to `sync` Edge Function (idempotent event IDs); pulls deltas since `last_synced_at`. Conflicts: progress = max(), item_states = newest `updated_at`, XP = sum of unique events. Streak timezone = device TZ recorded per event.

## 5. Speaking pipeline

```
record (expo-audio, 16kHz mono, VAD auto-stop, ≤ 8s)
 → upload to stt-proxy (Edge Fn, auth required, rate-limited)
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
| Offline | Full lessons for downloaded units; queued sync |
| Accessibility | WCAG 2.2 AA; screen reader labels on every tile (Arabic spoken via `accessibilityLanguage="ar"`); dynamic type up to 200%; reduce-motion respected |
| Privacy | GDPR + Israeli Privacy Protection Law (Amendment 13); voice data opt-in; in-app account deletion; data in EU region |
| Security | No secrets in app; all vendor calls through Edge Functions; RLS everywhere; App Attest / Play Integrity on stt-proxy |

## 7. Store readiness checklist (drives Phase 3 in roadmap)

- iOS: Sign in with Apple (if any social login), `NSMicrophoneUsageDescription` / `NSSpeechRecognitionUsageDescription` in Hebrew, privacy manifest (`PrivacyInfo.xcprivacy`), App Privacy labels, in-app account deletion, restore purchases, subscription terms shown before purchase.
- Android: target latest API level required by Play, Data Safety form, `RECORD_AUDIO` runtime permission with rationale screen, Play Billing library current version.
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
