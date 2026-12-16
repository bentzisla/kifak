# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository. It holds the
rules and pointers; the detail lives in the docs it links (audit DOC-17: keep it short).

## What this is

**כיפכ** (Kifak; package and bundle id `app.kifak`, scheme `kifak://`), a short-lesson app (iOS, Android, web) teaching
**spoken Palestinian/Israeli Levantine Arabic** to Hebrew speakers, built to get learners speaking everyday sentences as
fast as possible. The spec phase is closed: scope changes go through a new ADR (`docs/adr/README.md` is the index). The
app plays Units 1–35 (u36 onward are titles only in `content/course.yaml`); the syllabus runs to U79 (docs/07, ordered conversation-first from U34 by ADR 0034): B2 at U62, then deepening with no C1/C2 claim (ADR 0027 §6).
No native reviewer is available for now (ADR 0024); the only native-approved items are the forms recorded from Ben's teacher (ADR 0030, `docs/curriculum/native-approved.md`).

## Commands

```bash
pnpm install                 # pnpm workspace: packages/*, tools/*, apps/*, backend/*
pnpm check                   # THE gate: validate-content, build-content, typecheck, test, lint, through Turborepo (`pnpm check:force` reruns all)
pnpm lint                    # ESLint alone (eslint.config.mjs: bugs and React hook deps, no formatting rules)
node --test tools/tts-eleven # the audio gate (also inside pnpm test); see tools/tts-eleven/README.md
pnpm validate-content        # content rules (exit 0 ok, 1 errors); --json via node tools/validate-content/index.mjs content --json; --new-combinations prints ADR 0028 §3's count per unit
node tools/doc-lint/index.mjs   # docs: links, backticked repo paths, pnpm scripts, ADR amendments (also in pnpm test)
pnpm build-content           # YAML -> generated/content/course.json (core tests and the app read it); APP_BUNDLE=section1 bundles Sections 0-1 only
pnpm --filter @app/core exec vitest run src/engine   # one area of core
pnpm --filter @app/api test  # Worker tests (local D1); `pnpm --filter @app/api dev` runs wrangler dev
cd apps/mobile && npx expo start                     # run the app (Expo Go / dev build / web)
E2E_NO_ACCOUNTS=1 pnpm --filter @app/mobile export:web && pnpm --filter @app/mobile e2e:web   # web e2e, m and f in parallel
#   options in apps/mobile/e2e/run.mjs: E2E_UNITS=u01,u02 (those units), E2E_CHANGED=1 (what this branch changed), E2E_SHARDS=3 (full run)
powershell -File tools/phone-build/phone-build.ps1    # build origin/main and install it on Ben's phone (tools/phone-build/README.md)
node tools/tts-azure/legacy.mjs [--shrink]          # the audio gate's gaps (keys with no ElevenLabs take)
```

- **e2e is slow: only after large changes** (new exercise kinds, player or engine rewrites, new units), and always through
  `e2e:web` with `E2E_UNITS=` / `E2E_CHANGED=1` for a small fix or `E2E_SHARDS=3` for the whole course. A fix verified
  with `pnpm check` and on the phone needs no full e2e (Ben, 2026-10-26).
- **Releasing** (version, What's new, gate, merge, deploy, phone): `docs/release.md`. Every push to `main` deploys the
  Worker and the web app, so merge only a commit that passed the gate.
- **Ben's PC:** its global pnpm (10.34) cannot switch to the pinned 10.28.0; `managePackageManagerVersions: false` in
  `pnpm-workspace.yaml` makes every pnpm call use the installed one, so the commands above work there as written.
- After changing `expo.extra` in app.json, export with `npx expo export --clear …` (Metro's cache is shared by every worktree).
- Add Expo packages with `npx expo install <pkg>` (`EXPO_OFFLINE=1` if the Expo API is unreachable). `node-linker=hoisted` (.npmrc).
- Validator rules are docs/05 §3: errors, except the ones listed there as warnings; `tools/validate-content/index.mjs` is the authority.

## Hard rules

**Arabic** (any Arabic you write):
1. **No Modern Standard Arabic** outside `msaContrast` fields (`docs/04-curriculum.md` §3, `content/lint/msa-blocklist.yaml`). No Egyptian or Gulf forms either.
2. Default pronunciation: ق = glottal stop (transliterated א), ث = t, ذ = d, ج = ž (ג'). Variants only in `hearAlso` / `acceptedVariants`.
3. Every Arabic string carries `heTranslit` per docs/04 §4 (Hebrew letters + partial niqqud). Addressee-gendered text uses `byGender: {m, f}`.
4. ≤ 7 new items per lesson; 12–16 exercises (`real_life` 8–16; `story`: [`tip_card`] + `story` + 1 comprehension + 1 `speak_respond`, ADR 0014; from Section 5 a story may be long or heard without text and take 1–3 questions, ADR 0032); ≥ 50% production exercises from lesson 2 on (not in `story`). In the lesson that introduces a word, the learner picks it (choice, match, tiles) before typing or saying it from memory (Ben, 2026-11-27; a validator error, docs/05 §3).
5. Never set `reviewStatus: native_approved` on your own judgment: only a human native reviewer does. The one exception is ADR 0030: an item whose `text.ar` is a form recorded in the teacher's notes (`docs/curriculum/audit/native-teacher-*.md`) is `native_approved`, `reviewedBy: teacher-galilee`, and listed in `docs/curriculum/native-approved.md`; editing its Arabic returns it to `draft`. Otherwise write `draft`, put doubts in `# TODO(native): …`. While ADR 0024 is in force: no taught form is replaced on a model's opinion (an attested alternative may be accepted), fixes reuse taught Arabic, and every native question goes to `docs/native-review-backlog.md`.

**Content:**
- **The most capable model, at maximum effort** (ADR 0033, Ben 2026-11-29): explanations of every kind, new or rewritten (`explainHe`, tip cards, grammar tips, intro notes, culture cards, deep-lesson beats), all content written from scratch (specs, packs, lessons, exercises, distractors, dialogues, stories, translations, transliterations), and the review of both, are done by the most capable model available at the maximum effort setting: the one that writes this work best on the evidence (Ben's ratings, a side-by-side on the same brief), not the newest or the largest. Never hand them to a cheaper model or a lower effort, and move them to another model only when it is shown to write them better. A session that is not on that model at that effort says so and asks to switch before it writes; a subagent for this work runs on the session's model at maximum effort (`model: inherit` in `.cursor/agents/`).
- Content is data: YAML in `content/` → validator → JSON bundled in the app and hashed per-unit packs the Worker serves.
- The path teaches core words (ADR 0035): a lesson whose new items are mostly extension words (`extra: true` rows of `content/reference/level-vocab.yaml`) goes under its unit's `extras`, not `lessons`; the validator rejects it on the path.
- `content/lexicon/` is the only registry of learnable items (`w.` word, `c.` chunk, `f.` frame, `g.` grammar). New Arabic in a lesson must be in the lexicon and introduced (`intro_card`) before it is tested.
- A change an older app cannot show (a new exercise kind, a new required field) raises `CONTENT_SCHEMA_VERSION` and `SUPPORTED_SCHEMA_VERSION` (6 since ADR 0021); content edits do not.
- `content/course.yaml` `enabledExerciseKinds` lists the kinds v1 supports. A new kind also needs its row in core's `KIND_TRAITS` (`packages/core/src/engine/kinds.ts`).
- Hebrew copy marks Arabic as `{ar:يا}` and emphasis as `{b:שם}` (rendered by `AppText`); never « » (the validator rejects them).

**Audio** (ADR 0015, docs/02 §1 "Audio"):
- **No new Azure clip, ever** (§5b): every new or changed clip key (a line's text, `heTranslit`, `speaker` or voice) gets an ElevenLabs take Ben picked (`tools/tts-eleven/README.md`). The remaining Azure clips are frozen in `tools/tts-azure/azure-legacy.json`, which may only shrink. Until then the line is silent and the audio gate fails. For a whole new unit ADR 0031 lets a random half of the low-risk clips ship unheard: only through `sample.mjs` (the README's sampling flow: Gemini first, a recorded seed, Ben hears the risky clips and the sample), never picked by hand. A `tile_build` answer or `say_he_to_ar` target of a new combination may carry `audio: none`.
- **No device-voice fallback**: a missing clip is silent (the phone's Arabic voice reads script as MSA).
- From u27 each character has its own voice (`characterVoices: true`, `char:<id>` keys, `tools/tts-eleven/voices.json`); an earlier unit opts in with its picked takes (ADR 0015 §1c).
- One shared `expo-audio` player (a player per clip leaks native AudioTracks).

**Code:**
- All learning logic lives in pure-TS `packages/core` (engine, answer matching, FSRS, XP/streak, the lesson's gloss and hint policy); the Expo app is a rendering shell. Time is always passed in: never `Date.now()` inside core.
- Offline-first, accounts optional (ADR 0007): the device store is the source of truth; progress is immutable events, everything else is derived. Guests never touch the network for progress. No payments, hearts or usage limits (ADR 0001), and no analytics SDK or third party: usage measurement is ADR 0029 only: lesson time measured on the device, and an anonymous daily batch to our own Worker (`POST /v1/usage`, a random id, no account, a Settings switch; `packages/core/src/usage`, `apps/mobile/src/data/usage.ts`). A new field in that batch changes `/privacy` and the Play Data safety answers in the same PR. Vendor keys never go in the app.
- `src/data` never imports `src/features/account` (the transport is injected in `_layout.tsx`).
- Relative imports are extensionless (Metro bundles the packages from source).
- Don't build anything ADR 0002 still lists as cut, or change a 🔒 decision of docs/02, without a new ADR.

## Where things are

- `packages/content-schema`: Zod mirror of docs/05 §2, the compiled `CourseBundle`, `lessonOrder()`.
- `packages/core`: `engine/` (lesson session, kind traits, checkpoint, story), `lesson/` (glosses and hints), `answer-match/`, `progress/` (XP, streak, guided path and Continue, test-out, refresh, level), `srs/`, `practice/`, `challenge/`, `sync/`, `signals/` (ADR 0018), `usage/` (ADR 0029's usage log), `text/`, `tts/` (clip keys).
- `packages/sync-protocol`: the wire format shared by the app and the Worker.
- `backend/api`: the Cloudflare Worker (Hono + Drizzle on D1): auth, sync, friends, reports, content packs, the web app. Hand-written migrations. Its README has setup, deploy, limits and costs.
- `apps/mobile`: the Expo Router app: `src/ui` (design tokens, primitives), `src/data` (content access, `ProgressRepo`, zustand store, sync, packs, `changelog.ts`), `src/features/*` (one folder per screen or concern; the lesson player is `features/lesson`).
- `tools/`: `validate-content`, `build-packs` (compiler, packs, bundle scope, size report), `doc-lint`, `cleanup-worktrees`, `tts-eleven` (ElevenLabs clips), `tts-azure` (clip manifest, frozen legacy list), `phone-build`, `unit-pack`, `translit`, `importance`, `char-art`. Each has a README or a header comment.
- docs/02 §2 has the full layout.

## Documents and their authority

| Doc | Authority over |
|---|---|
| `docs/00-vision.md` | Goals, non-negotiable pedagogical principles. Wins any conflict. |
| `docs/adr/` | Scope decisions that override older text anywhere. **Index and what each decides today: `docs/adr/README.md`.** |
| `docs/04-curriculum.md` | **Linguistic constitution**: reference dialect (§2), MSA Guard (§3), Hebrew transliteration (§4), scope & sequence U01–U32 (§5), QA (§7). |
| `docs/curriculum/sources.md`, `docs/curriculum/decisions.md` | Who decides an Arabic form and on which source; the log of dialect decisions. The "three native reviewers" files count as unverified (audit D3): a decision resting only on them is `proposed`. |
| `docs/07-syllabus.md` | Full scope & sequence Pre-A1 → B2, then deepening (U00–U79), Hebrew bridge, spiral. Authority for U33+ (ADR 0006). |
| `docs/05-content-schema.md` | Content types, the 19 exercise kinds, answer matching, validator rules. The Zod schema and the validator mirror it. |
| `docs/02-architecture.md` | Stack and 🔒 decisions, the code layout (§2), Continue's order (§3), audio. |
| `docs/01-product-spec.md`, `docs/03-design-system.md`, `docs/screens/` | Features, gamification rules, UI. |
| `docs/native-review-backlog.md` | Everything that waits on a native speaker (ADR 0024). Add a native question there. |
| `docs/open-items.md` | Everything else not fixed or not decided yet. Add a row when you leave something open; delete it in the PR that closes it. |
| `docs/release.md` | How a release goes out. |
| `docs/audit/2026-10-25-full-scan/README.md` | The current fix plan (§12.1: what is left). `docs/plans/` holds earlier plans. |
| `delegation/` | How work is split across model tiers, and the brief templates. |

## Working with delegation

Unit specs follow `delegation/templates/unit-spec.md` (exemplar `docs/curriculum/u01.md`; for a written unit its content YAML wins over its spec, whose banner lists the known drift); lesson YAML follows
`delegation/templates/lesson-content.md` (exemplar `content/units/u01-greetings/`). Content and explanations are never
delegated to a cheaper model (ADR 0033). When delegating code or mechanical work to a cheaper model, hand it a filled
template with exact file paths and acceptance checks; don't ask it to explore. Review content with
`delegation/templates/review-checklist.md`. A whole unit in one file: `delegation/unit-pack/FORMAT.md` + `TEMPLATE.yaml`,
imported with `node tools/unit-pack/index.mjs import <file>` (`export <unitId>` goes the other way), then `pnpm validate-content`.

## Language conventions

Product and curriculum docs are in Hebrew; technical docs, schema, code and this file are in English. UI copy is Hebrew
(RTL), written directly in the components (no i18n keys yet).
