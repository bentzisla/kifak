# כיפכ (Kifak)

**כיפכ** (from كيفك, "how are you?") is a Duolingo-style app (iOS + Android + web) for learning **spoken Israeli/Palestinian Levantine Arabic** as a Hebrew speaker, as fast as possible. Android package and iOS bundle id: `com.bentzisla.kifak`; URL scheme `kifak://` (the old `arabicduolingo://` still opens the app).

## Goals
- Focus on the spoken dialect, not Modern Standard Arabic
- Short, gamified lessons with spaced repetition
- Audio-first practice for listening and speaking

## Status
Spec phase is closed; the app is in daily use and released often. What the app teaches today is the course in `content/`
(the units listed in `content/course.yaml`); the version is `expo.version` in `apps/mobile/app.json`, and what changed in
each version is `apps/mobile/src/data/changelog.ts`. The app works fully offline and signed out; an optional Google
account syncs progress through a Cloudflare Worker (`backend/api`), which also serves content packs and the web app.
Lexicon items stay `draft`: no native reviewer is available for now (`docs/adr/0024-work-without-a-native-reviewer.md`).

## Getting started

```bash
pnpm install
pnpm check                 # the gate: validate-content + build-content + typecheck + test
cd apps/mobile && npx expo start
```

Accounts, the Worker and Google sign-in need setup: `apps/mobile/AUTH-SETUP.md`, `backend/api/README.md`.

## Where to read

- How the code is laid out and the rules for working in it: `CLAUDE.md`
- Vision and principles: `docs/00-vision.md`; product: `docs/01-product-spec.md`; architecture: `docs/02-architecture.md`
- Curriculum constitution (dialect, MSA guard, Hebrew transliteration): `docs/04-curriculum.md`; syllabus to C2: `docs/07-syllabus.md`
- Content schema and validator rules: `docs/05-content-schema.md`; unit specs `docs/curriculum/`, lesson YAML `content/units/`
- Decisions: `docs/adr/README.md`; what is open: `docs/open-items.md`, `docs/native-review-backlog.md`
- The current fix plan: `docs/audit/2026-10-25-full-scan/README.md`; releasing: `docs/release.md`
- Model-tier workflow: `delegation/`
