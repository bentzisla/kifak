# 06 · Roadmap

> **Status (2026-10-15):** written before ADR 0003 to 0014 and kept as a plan, not as a description of what exists. Where it disagrees with the ADRs, the ADRs win: [ADR 0004](adr/0004-on-device-speech-recognition.md) (device speech recognizer, no `stt-proxy`), [ADR 0007](adr/0007-accounts-backend-sync-friends.md) (optional accounts, Cloudflare Worker backend, sync, friends, web app; Supabase was rejected), [ADR 0008](adr/0008-retention-and-challenge.md) (SRS warm-ups inside lessons, transliteration fading), [ADR 0006](adr/0006-full-syllabus-to-c2.md) (Sections 3 to 9 content), [ADR 0013](adr/0013-story-lessons.md) and [ADR 0014](adr/0014-story-player.md) (the `story` kind exists). End-to-end tests are Playwright against the web export, not Maestro, and there is no Sentry (the app posts its own error reports to `POST /v1/client-errors`).

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 · Foundations** | Spikes S3 (RTL rendering) and S4 (Arabic font); monorepo scaffold; `packages/core` lesson engine + answer matching + FSRS with tests; validator + JSON build in CI; design tokens & core components; recruit native reviewers + 2 voice talents | First lesson playable from YAML in a dev build |
| **1 · v1 (ADR 0002)** | Onboarding, guided linear path with Continue button, Lesson Player with `enabledExerciseKinds` (Arabic/transliteration typing), optional STT speech check with record & compare fallback (`stt-proxy`), Lesson Complete, Practice (SRS review), XP + streak + daily goal, local daily reminder, settings, Section 0 + Section 1 (U01–U08) recorded and bundled, Sentry. Usable offline; only backend is `stt-proxy` | Crash-free ≥ 99.7% on internal testers, every lesson completable end-to-end in Maestro E2E, accessibility audit pass |
| **2 · Store release** | Section 2 content, store listings (Hebrew), privacy policy, TestFlight / Play closed testing → App Store & Google Play | Store approval on both platforms |
| **Later (each via its own ADR)** | Achievements, dedicated `story` kind with glosses, Rive characters, SRS inside lessons, transliteration fading, Sections 3–9 content (see [07-syllabus.md](07-syllabus.md) and [ADR 0006](adr/0006-full-syllabus-to-c2.md)), AI conversations, backup export, English UI, level map to C2 | — |

## Content production pipeline per unit (steady state)
1. T2 writes unit spec from template → T1 spot-check.
2. T2/T3 author lesson YAML → validator → T2 review.
3. Native reviewer approves (target 2 units/week/reviewer).
4. Voice recording session (batch 4 units), editing, loudness normalization (-16 LUFS), upload, manifest.
5. JSON rebuilt and bundled → internal play-test → EAS Update or store release.

## Team (minimum)
1 mobile lead (RN), 1 full-stack (Worker/infra/speech), 1 product designer (+ illustrator/Rive animator contract), 1 Arabic content lead (native, linguistics background), voice talents (contract), PM/founder. Models do first drafts of specs, content and boilerplate under the delegation protocol.
