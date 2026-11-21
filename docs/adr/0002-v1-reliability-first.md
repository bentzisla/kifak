# ADR 0002 · v1 is reliability-first: cut complex game-style features

- Status: **accepted** (Ben, 2026-10-01). **Partly amended by [ADR 0003](0003-typing-speech-guided-path.md)**: typing exercises, speech recognition and the unlocked lesson list are replaced there. **Also amended by [ADR 0007](0007-accounts-backend-sync-friends.md)** (content packs over the network) **and [ADR 0008](0008-retention-and-challenge.md)** (SRS inside lessons, generated single-item reviews, per-item transliteration fading, test-out).
- Amended by: [ADR 0003](0003-typing-speech-guided-path.md), [ADR 0008](0008-retention-and-challenge.md), [ADR 0016](0016-teacher-not-game.md), [ADR 0025](0025-reading-course.md), [ADR 0029](0029-first-party-usage-analytics.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Builds on: [ADR 0001](0001-no-business-features.md)

## Decision
v1 has to work above all. A feature that exists mainly because other language apps have it, and that adds real risk of serious bugs or a worse experience, is not built in v1. Every item below can return in a later version, through its own ADR.

### Kept in v1 (the core learning loop)
- Onboarding: a few questions, then straight into the first lesson.
- Learn screen: a simple vertical list of sections, units and lessons. **Everything is unlocked**, and the recommended next lesson is highlighted.
- Lesson player with the exercise kinds listed in `content/course.yaml` → `enabledExerciseKinds`. The lesson runs exactly as authored, and a wrong answer re-queues at the end.
- Lesson complete screen: XP, accuracy and the new words learned.
- Practice tab: SRS review (FSRS) built only from items already learned.
- Streak (one local calendar day = at least one lesson) and a daily XP goal.
- Settings: address gender, transliteration on/off, audio and mic on/off, audio speed, dark mode, Arabic font size, daily reminder time, reset progress.
- Native audio, with slow playback.

### Cut from v1, and why

| Cut | Why it is risky | v1 replacement |
|---|---|---|
| **Speech recognition scoring** (STT, server proxy) | Accuracy for Hebrew-accented Levantine is unproven (spike S1). A wrong "you said it wrong" ruins trust, and it needs a backend and network. | **Record & compare**: hear the native audio, record yourself, play both back, then tap "I said it right" or "try again". Fully offline, with **no backend at all**. STT returns behind a flag once S1 passes. |
| `type_ar`, `listen_type` (typing Arabic) | Many users have no Arabic keyboard installed. A custom in-app keyboard is complex, and tolerant Arabic matching produces false "wrong" verdicts. | `tile_build`, `translate_select`, `listen_select`. `type_translit` (Hebrew keyboard) stays. |
| SRS reviews injected into lessons, generated exercises | Dynamic session building is the most bug-prone part of the engine. | Lessons run as authored. SRS lives only in the Practice tab. |
| Per-item transliteration fading (T3→T0 by stability) | Text changing on its own is confusing and hard to test. | One global setting, transliteration on/off. The default follows the section. |
| Streak freeze, streak repair | Timezone and missed-day edge cases are a classic source of bugs. | Plain streak. |
| Achievements, legendary levels, crowns, timed challenges | Extra state and celebration flows with low learning value. | None. |
| Stories with karaoke sync, AI conversations | Complex media sync and an LLM backend. | Later versions. |
| Rive character animations, Skia winding path map, confetti | Performance risk on low-end Android (spike S2), and heavy dependencies. | Static character illustrations plus simple Reanimated transitions (fade, slide, scale) and haptics. |
| Content packs over a CDN with diff download | Versioning, partial downloads and cache invalidation. | **Content and audio are bundled in the app.** Updates ship through EAS Update or a store release. |
| Smart notification timing, server push | Needs a server and heuristics. | One local daily reminder at a time the user picks. |
| Placement test, section tests, unit locking | Gating logic and a "stuck" experience. | Everything unlocked. Section 0 is optional. |
| Product analytics (PostHog), A/B tests | Privacy forms and extra SDK surface. | Crash reporting only (Sentry). |

## Consequences
- **v1 has no backend.** It is an offline app: no network permission needed for core use, and no server to run.
- The content schema keeps all exercise kinds. `course.yaml` → `enabledExerciseKinds` gates what v1 supports, and the validator rejects any other kind.
- The `speak` and `speak_respond` kinds keep their schema. Only the checking UI changes, to record & compare.
- Spikes S1 (STT), S2 (Rive) and S4 (font) stay useful for later. Only S3 (RTL rendering) and S4 block v1.
