# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Duolingo-style mobile app (iOS + Android) teaching **spoken Palestinian/Israeli Levantine Arabic** to Hebrew speakers, optimized for getting learners speaking everyday sentences as fast as possible. The **spec phase is closed and final** (2026-10-01): design docs, curriculum, delegation templates, Unit 1 content and a content validator. Scope changes now go through a new ADR in `docs/adr/`. The app code (Expo monorepo described in `docs/02-architecture.md` §2) does not exist yet.

## Commands

```bash
cd tools/validate-content && npm install --no-bin-links   # --no-bin-links: shared folder can't create symlinks
cd tools/validate-content && npm test                     # validator self-tests (one-defect fixture variants)
node tools/validate-content/index.mjs content             # from repo root; exit 0 ok, 1 errors, 2 missing dir
node tools/validate-content/index.mjs content --json      # machine-readable report for CI/agents
```
All §3 rules in `docs/05-content-schema.md` are errors, except the token-composition check and the transliterator comparison, which are not implemented yet. When the pnpm monorepo is scaffolded this becomes `pnpm validate-content`.

## Source-of-truth documents (read before changing related things)

| Doc | Authority over |
|---|---|
| `docs/00-vision.md` | Goals, non-negotiable pedagogical principles. Wins any conflict. |
| `docs/04-curriculum.md` | **Linguistic constitution**: reference dialect (§2), MSA Guard (§3), Hebrew transliteration (§4), scope & sequence (§5), QA (§7). |
| `docs/05-content-schema.md` | Content types (`ArText`, `LexiconItem`, `Lesson`, 15 `Exercise` kinds), answer matching, validator rules. The Zod schema/validator must mirror it. |
| `docs/adr/` | Scope decisions that override older text anywhere: 0001 no business features, 0002 v1 reliability-first cuts, 0003 restores typing + optional STT and sets a fixed guided path. |
| `docs/02-architecture.md` | Stack and 🔒 decisions (Expo/RN, SQLite+Drizzle local-only, FSRS, only a stateless `stt-proxy` backend in v1). Changing a 🔒 item needs an ADR in `docs/adr/`. |
| `docs/01-product-spec.md`, `docs/03-design-system.md`, `docs/screens/` | Features (marked v1 / later), gamification rules, UI. |
| `delegation/` | How work is split across model tiers + brief templates. |

## Architecture in brief

- **v1 is reliability-first** (ADR 0002 as amended by ADR 0003): content and audio bundled and usable offline, lessons run exactly as authored, minimal gamification (XP, streak, daily goal). A **fixed linear guided path** with one Continue button (the user never picks what to learn). Typing exercises accept Arabic or Hebrew transliteration with typo tolerance. Speaking uses optional STT via a stateless `stt-proxy`, always with "I said it right" and a record-and-compare fallback. Don't build anything ADR 0002 still lists as cut without a new ADR.
- **Content is data**: YAML in `content/` → `tools/validate-content` → compiled to JSON bundled in the app. `content/course.yaml` → `enabledExerciseKinds` is the list of exercise kinds v1 supports; the validator enforces it.
- **`content/lexicon/` is the single registry of learnable items.** Lessons reference items by `ItemId` (`w.` word, `c.` chunk, `f.` frame, `g.` grammar). New Arabic in a lesson must exist in the lexicon and be introduced (`intro_card`) before it is tested.
- **All learning logic lives in pure-TS `packages/core`** (lesson engine, answer matching, FSRS scheduling, XP/streak rules) so it is testable without a device; the Expo app is a rendering shell.
- **Local-only, no accounts**: SQLite on the device is the only store of user data (progress, SRS, streak/XP). There are no payments, sign-up, accounts, sync, hearts or usage limits (`docs/adr/0001-no-business-features.md`); don't add them without a new ADR. If a backend is added later it is stateless Edge Functions only; vendor keys never go in the app.

## Hard rules for any Arabic you write

1. **No Modern Standard Arabic** outside `msaContrast` fields. Check `docs/04-curriculum.md` §3 and `content/lint/msa-blocklist.yaml`. No Egyptian/Gulf forms either.
2. Default pronunciation: ق = glottal stop (transliterated א), ث = t, ذ = d, ج = ž (ג'). Variants go only in `hearAlso` / `acceptedVariants`.
3. Every Arabic string carries `heTranslit` per §4 (Hebrew letters + partial niqqud). Addressee-gendered text uses `byGender: {m, f}`.
4. ≤ 7 new items per lesson; 12–16 exercises; ≥ 50% production exercises from lesson 2 onward.
5. Never set `reviewStatus: native_approved` — only a human native reviewer does. Write `draft` and put doubts in `# TODO(native): …` or the unit spec's "Open questions".

## Working with delegation

Unit specs follow `delegation/templates/unit-spec.md` with `docs/curriculum/u01.md` as the exemplar; lesson YAML follows `delegation/templates/lesson-content.md` with `content/units/u01-greetings/` as the exemplar. When delegating to a cheaper model, hand it a filled template with exact file paths and acceptance checks — don't ask it to explore. Review output with `delegation/templates/review-checklist.md`.

## Language conventions

Product/curriculum docs are in Hebrew; technical docs, schema, code and this file are in English. UI copy is Hebrew (RTL) with i18n keys; English UI is a later phase.
