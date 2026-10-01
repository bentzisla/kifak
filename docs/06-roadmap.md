# 06 · Roadmap

| Phase | Scope | Exit criteria |
|---|---|---|
| **0 · Foundations** | Spikes S1–S4 (02 §9); monorepo scaffold; `packages/core` lesson engine + answer-match + FSRS with tests; validator + pack builder in CI; design tokens & core components; recruit 2 native reviewers + 2 voice talents | S1 passes; first lesson playable from YAML in a dev build |
| **1 · Closed alpha (MVP)** | Onboarding, Learn path, Lesson Player (P0 exercise kinds), Lesson Complete, Practice (SRS review), streak + XP + daily goal, local-first + sync, Supabase auth (Apple/Google/email/anonymous), Section 0 + Section 1 (U01–U08) native-approved and recorded, Sentry, PostHog | 50 testers, D7 ≥ 30%, lesson crash-free ≥ 99.5%, ≥ 70% try speaking on day 1 |
| **2 · Beta (TestFlight / Play closed testing)** | Section 2 content, Stories, hearts, leagues, achievements, push notifications, My Words, speaking coach, settings complete, accessibility audit, Hebrew store listings | 500 testers, D30 ≥ 12%, accessibility audit pass, store pre-review checklist (02 §7) green |
| **3 · Public launch** | Section 3 content, RevenueCat + Super subscription + paywall, legendary levels, account deletion, privacy policy/terms, App Store & Google Play release | Store approval both platforms; rating ≥ 4.6 in first 1,000 reviews |
| **4 · Growth** | Section 4–5, AI character conversations, friends, professional tracks (health, education), English UI, B2B dashboard | — |

## Content production pipeline per unit (steady state)
1. T2 writes unit spec from template → T1 spot-check.
2. T2/T3 author lesson YAML → validator → T2 review.
3. Native reviewer approves (target 2 units/week/reviewer).
4. Voice recording session (batch 4 units), editing, loudness normalization (-16 LUFS), upload, manifest.
5. Pack published to staging CDN → internal play-test → production.

## Team (minimum)
1 mobile lead (RN), 1 full-stack (Supabase/infra/speech), 1 product designer (+ illustrator/Rive animator contract), 1 Arabic content lead (native, linguistics background), voice talents (contract), PM/founder. Models do first drafts of specs, content and boilerplate under the delegation protocol.
