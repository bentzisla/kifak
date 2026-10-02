# Arabic Duolingo

A Duolingo-style app (iOS + Android + web) for learning **spoken Israeli/Palestinian Levantine Arabic** as a Hebrew speaker, as fast as possible.

## Goals
- Focus on the spoken dialect, not Modern Standard Arabic
- Short, gamified lessons with spaced repetition
- Audio-first practice for listening and speaking

## Status
Spec phase is closed. The Expo app plays **Units 1–8** (section 1) with checkpoints, Practice (FSRS), profile/settings, and bundled Azure TTS audio. Later units (u09+) show as "coming soon" on the Learn screen. Lexicon items are still `draft` pending native review.

Current app version: **1.2.4**.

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
