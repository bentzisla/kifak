# כיפכ (Kifak)

**כיפכ** (from كيفك, "how are you?") is a Duolingo-style app (iOS + Android + web) for learning **spoken Israeli/Palestinian Levantine Arabic** as a Hebrew speaker, as fast as possible. Android package and iOS bundle id: `com.bentzisla.kifak`; URL scheme `kifak://` (the old `arabicduolingo://` still opens the app).

## Goals
- Focus on the spoken dialect, not Modern Standard Arabic
- Short, gamified lessons with spaced repetition
- Audio-first practice for listening and speaking

## Status
Spec phase is closed. The Expo app plays **Units 1–24** (Sections 1–3, with a story lesson at the end of u09–u24) with checkpoints, a level map, Practice (FSRS, retention and challenge engines), profile/settings and bundled Azure TTS audio (some units use ElevenLabs clips). Units u25+ are in the syllabus and show as "coming soon" on the Learn screen. There is an optional Google account with a Cloudflare Worker backend (offline-first sync, downloadable content packs, friends) and a web app; the app works fully offline and signed out. Lexicon items are still `draft` pending native review.

The current app version is `expo.version` in `apps/mobile/app.json` (1.9.7 on 2026-10-15). What the code is and how to work in it: `CLAUDE.md`; the current fix plan: `docs/plans/2026-10-audit.md`.

## Getting started

```bash
pnpm install
pnpm check                 # validate-content + build-content + typecheck + test
cd apps/mobile && npx expo start
```

- Vision map: `docs/00-vision.md`
- Curriculum constitution (dialect, MSA guard, Hebrew transliteration): `docs/04-curriculum.md`
- Unit specs: `docs/curriculum/` · Lesson YAML: `content/units/`
- Content validator: `node tools/validate-content/index.mjs content`
- Agent guidance and model-tier workflow: `CLAUDE.md`, `delegation/`
