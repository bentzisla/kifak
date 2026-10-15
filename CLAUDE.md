# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

A Duolingo-style mobile app (iOS + Android) teaching **spoken Palestinian/Israeli Levantine Arabic** to Hebrew speakers, optimized for getting learners speaking everyday sentences as fast as possible. The **spec phase is closed and final** (2026-10-01): design docs, curriculum, delegation templates, content validator, and ADRs. Scope changes go through a new ADR in `docs/adr/`. The pnpm monorepo from `docs/02-architecture.md` §2 is in place; the Expo app (`apps/mobile`) plays **Units 1–24** with checkpoints, practice reviews, profile/settings, tip cards / explainHe (ADR 0005), a level map, and the full syllabus to C2 in `docs/07-syllabus.md` (ADR 0006). ADR 0007 adds optional Google accounts, a Cloudflare Worker backend (`backend/api`), offline-first sync, downloadable content packs, friends and the web app; ADR 0008 adds the retention and challenge engines; ADR 0009 makes items unseen for 60 days due and adds a refresh of unused items at the end of every section (its "due review before the next new step" was withdrawn on 2026-10-07); ADR 0012 keeps mastered items (`isMastered`) out of the section refresh, extra practice and early warm-ups, and ranks warm-ups and the refresh by neglect. Lexicon items remain `reviewStatus: draft` until a human native reviewer approves them.

## Commands

```bash
pnpm install                 # pnpm workspace: packages/*, tools/*, apps/*
pnpm check                   # everything CI runs: validate-content, build-content, typecheck, test
pnpm validate-content        # content rules (exit 0 ok, 1 errors); add --json via node tools/validate-content/index.mjs content --json
pnpm build-content           # YAML -> generated/content/course.json (Zod-validated; core tests and the app read it)
pnpm --filter @app/core exec vitest run src/engine   # one area of core
cd apps/mobile && npx expo start                     # run the app (Expo Go / dev build / web)
powershell -File tools/phone-build/phone-build.ps1    # phone release: build origin/main in C:\dev\ArabicLearning-build (arm64-v8a only) and adb-install it
#   prebuild --clean only when tools/phone-build/fingerprint.mjs changes (native deps/config); otherwise an incremental
#   Gradle build of ~4 min. versionCode comes from expo.version (1.9.5 -> 10905). Build alone: parallel tests/agents make it 5-10x slower.
E2E_NO_ACCOUNTS=1 pnpm --filter @app/mobile export:web && pnpm --filter @app/mobile e2e:web   # (accounts off for e2e) plays every unit + checkpoint in Chromium for m and f (CHROMIUM_PATH to override)
#   E2E_UNITS=u01,u02 limits it to a prefix of the course; e2e:challenge plays the real challenge flow (warm-ups, transforms)
pnpm --filter @app/api test                          # Worker tests (vitest-pool-workers, local D1); `pnpm --filter @app/api dev` runs wrangler dev
APP_BUNDLE=section1 pnpm build-content               # release builds with a backend: bundle only Sections 0-1 (default: full)
node --test tools/tts-eleven                         # ElevenLabs text rules (not part of `pnpm check`); see tools/tts-eleven/README.md
```
After changing `expo.extra` in app.json, export with `npx expo export --clear …`: Metro's cache in /tmp is shared by every worktree and embeds the old values.
Add Expo packages with `npx expo install <pkg>` (set `EXPO_OFFLINE=1` if the Expo API is unreachable). The workspace uses `node-linker=hoisted` (.npmrc) for React Native.
The §3 rules in `docs/05-content-schema.md` are errors, except the ones listed there as warnings (exit 0): the token-composition check, the transliterator comparison (`tools/translit`), the read/listen-select fragment warning, `match_pairs` size, missing `importance`, missing `heExamples`, an unlisted lesson file, a unit `newItem` that no lesson introduces, and a missing blocklist or units directory. `tools/validate-content/index.mjs` is the authority.

**e2e is slow: run it only after large changes** (new exercise kinds, player/engine rewrites, new units), not after copy or style edits; `pnpm check` is the default gate.

Hebrew content copy marks Arabic as `{ar:يا}` and emphasis as `{b:שם}` (rendered by `AppText`); never use « » (the validator rejects them).

## Code layout (implemented so far)

- `packages/content-schema`: Zod mirror of docs/05 §2 plus the compiled `CourseBundle` type and `lessonOrder()`.
- `packages/core`: pure TS, no RN. `answer-match/` (Arabic/transliteration normalization, typo "almost", tiles, speech scoring), `engine/` (immutable lesson session: `createSession` / `submit` / `advance` / `finishSession`, challenge transforms, warm-up slots, checkpoint gate, constituent credit), `progress/` (local day, XP v2, streak, guided path + Continue, keep-local policy, test-out, weekly report), `srs/` (ts-fsrs adapter, importance tiers, priority picking, review pressure, leeches), `practice/` (review building, generated item exercises, warm-up picking), `challenge/` (per-skill controller, latency grades, translit fading), `sync/` (event types, merge, derived cards/path/streak/prefs). Time is always passed in; never call `Date.now()` inside core.
- `packages/sync-protocol`: Zod wire format shared by the app and the Worker (sync, auth, friends, client error reports + scrubbers).
- `backend/api`: Cloudflare Worker (Hono + Drizzle on D1): `/v1/auth/*` (Google ID token → own access JWT + rotating hashed refresh tokens), `/v1/sync`, `/v1/me`, friends (`/v1/following`, users, follows, blocks, invites, reports), `/v1/client-errors`, `/content/*` packs and the web app as static assets. Migrations in `migrations/` are hand-written and mirrored by `src/db/schema.ts`. See its README for setup, limits and D1 costs.
- `apps/mobile`: Expo Router app. `src/ui` (design tokens from docs/03 + primitives), `src/data` (content access, `ProgressRepo` on expo-sqlite+Drizzle with a localStorage version for web, zustand `useAppStore`), `src/features/lesson` (player: one component per exercise kind over core's engine), `src/features/{boot,onboarding,learn,complete,practice,profile,speech,reminder,account,friends,storage,errors,reports,words,whatsNew}` (`boot`: the init-error screen shown when saved progress cannot be loaded; `words`: the learned-words screen with filters; `whatsNew`: the collapsible "What's new" panel, whose entries are `src/data/changelog.ts`) (`reports`, ADR 0011: report sheet, four-finger pinch / Alt+Shift+B / Settings row entry points, builders; its offline queue is `src/data/reports`, sent through the transport `_layout.tsx` injects). Data: `src/data/store/*` (zustand slices; `sync.ts` + `syncRuntime.ts` run sync), `src/data/stores.ts` (one local store per account + guest, the active-store pointer), `src/data/sync/` (sync engine over a transport), `src/data/packs/` (downloaded content packs, hash-checked, keep-local policy). `src/features/account` holds the API client and tokens; `src/data` never imports it (the transport is injected in `_layout.tsx`). Audio prefers bundled pre-generated clips (`src/features/audio`; mp3s from `tools/tts-azure`, clip map generated by `pnpm build-content` into `generated/content/app-tts-assets.ts`), then downloaded pack clips. **There is no device-voice fallback: a missing clip is silent** (the phone's Arabic voice reads script as MSA). **Not every clip is Azure:** ElevenLabs clips (`tools/tts-eleven`, plan `docs/plans/2026-10-elevenlabs-tts.md`; the keys are in `tools/tts-eleven/applied/*.json`) are copied over the Azure mp3 of the same key, and `pnpm tts:generate --revoice-*` (re-synthesizes matching keys) or `--prune` can silently put the Azure audio back or delete the file: run them only on a clean tree and restore the applied keys afterwards (`tools/tts-azure/README.md`). Prefer one shared `expo-audio` player (a player-per-clip leaks native AudioTracks).
- `tools/build-packs`: content compiler, content packs (`generated/packs`), the app bundle scope (`APP_BUNDLE`) and `size` report. `tools/importance`: drafts lexicon importance tiers. `tools/unit-pack`: import/export a whole unit as one `.pack.yaml`. `tools/translit`: rule-based Arabic→Hebrew for validator warnings. `tools/tts-azure`: Azure TTS clips (the default audio). `tools/tts-eleven`: ElevenLabs clips piloted unit by unit; its `lines.mjs` lists a unit's playable lines with the same clip keys as the Azure manifest (README there). Relative imports are extensionless (Metro bundles these packages from source).

## Source-of-truth documents (read before changing related things)

| Doc | Authority over |
|---|---|
| `docs/00-vision.md` | Goals, non-negotiable pedagogical principles. Wins any conflict. |
| `docs/04-curriculum.md` | **Linguistic constitution**: reference dialect (§2), MSA Guard (§3), Hebrew transliteration (§4), scope & sequence (§5), QA (§7). |
| `docs/07-syllabus.md` | Full scope & sequence Pre-A1 → C2 (U00–U82), Hebrew bridge (cognates, false friends, grammar parallels), spiral, content types per unit. Authority for U33+ (ADR 0006); 04 §5 stays authority for U01–U32. |
| `docs/05-content-schema.md` | Content types (`ArText`, `LexiconItem`, `Lesson`, 18 `Exercise` kinds), answer matching, validator rules. The Zod schema/validator must mirror it. |
| `docs/adr/` | Scope decisions that override older text anywhere: 0001 no business features, 0002 v1 reliability-first cuts, 0003 restores typing + optional STT and sets a fixed guided path, 0004 uses the device's own speech recognizer (no backend), 0005 tip cards / explainHe / gendered Hebrew / level map / changelog, 0006 full syllabus to C2 + subagent content pipeline, 0007 optional Google accounts + Cloudflare backend + offline-first sync + friends + web app, 0008 retention (importance tiers) + challenge engine, 0009 refresh of items unseen for 60 days + a section refresh (items unused for 20 lessons or 14 days); its due review before the next new step is withdrawn (so Continue is: section-refresh gate, next lesson, checkpoint), 0010 a sessions-and-XP day chart on the friend profile and nudges between mutual friends (amends 0007 §6; still no chat, leagues or ranking by XP), 0011 problem reports (a signed-in learner reports an exercise or a screen: `POST /v1/problem-reports`, queued offline, read with `backend/api/scripts/reports.mjs`), 0012 mastery-aware repetition: a mastered card (stability ≥ 30 d, ≥ 4 reps, R ≥ 0.9, not due, no leech) is skipped by the section refresh and ranked last in extra practice; warm-ups rank by neglect (never-graded items eligible 3 lessons after their intro, flattened warm-up tier weights); in-lesson substitution was considered and rejected, 0013 `story` lesson type: the story of a unit's last lesson becomes a short lesson of its own (`l6`, no new items; `real_life` may have 8–16) in u09–u24; its §2 `story` row and u13 exception are superseded by 0014, 0014 `story` exercise kind (two characters, 8–12 lines, 2–4 checks inside the story, no feedback sheet) and a story player (opening card, "המשך" in the fixed bottom bar, tap a word for its phrase); a story lesson is `story` + one comprehension question + one `speak_respond` (all sixteen rewritten, the old form is a validator error since 2026-10-13); `dialogue` gets the fixed bottom button too. |
| `docs/plans/2026-10-audit.md` | The current fix plan (project audit of 2026-10-15: findings per area, work packages, open decisions). Agents take their brief from it. `docs/plans/2026-10-next-level.md` is its historical predecessor (done). |
| `docs/02-architecture.md` | Stack and 🔒 decisions (Expo/RN, SQLite+Drizzle local-only, FSRS, the optional Cloudflare Worker backend of ADR 0007; no `stt-proxy`, speech is recognized on the device). Changing a 🔒 item needs an ADR in `docs/adr/`. |
| `docs/01-product-spec.md`, `docs/03-design-system.md`, `docs/screens/` | Features (marked v1 / later), gamification rules, UI. |
| `delegation/` | How work is split across model tiers + brief templates. |

## Architecture in brief

- **v1 is reliability-first** (ADR 0002 as amended by ADR 0003): content and audio bundled and usable offline, lessons run exactly as authored, minimal gamification (XP, streak, daily goal). A **fixed linear guided path** with one Continue button (the user never picks what to learn). Typing exercises accept Arabic or Hebrew transliteration with typo tolerance. Speaking uses the device's speech recognizer (ADR 0004, `src/features/speech`), always with "I said it right" and a record-and-compare fallback. Don't build anything ADR 0002 still lists as cut without a new ADR.
- **Content is data**: YAML in `content/` → `tools/validate-content` → compiled to JSON bundled in the app and to hashed per-unit packs the Worker serves (ADR 0007 §4). `content/course.yaml` → `enabledExerciseKinds` is the list of exercise kinds v1 supports; the validator enforces it. A change an older app cannot show (a new exercise kind, a new required field) raises `CONTENT_SCHEMA_VERSION` and `SUPPORTED_SCHEMA_VERSION` (2 since the `story` kind); content edits do not.
- **`content/lexicon/` is the single registry of learnable items.** Lessons reference items by `ItemId` (`w.` word, `c.` chunk, `f.` frame, `g.` grammar). New Arabic in a lesson must exist in the lexicon and be introduced (`intro_card`) before it is tested.
- **All learning logic lives in pure-TS `packages/core`** (lesson engine, answer matching, FSRS scheduling, XP/streak rules) so it is testable without a device; the Expo app is a rendering shell.
- **Offline-first, accounts optional** (ADR 0007): the device store is the source of truth for the UI; progress is immutable events (session, baseline, prefs) and cards, path, streak and XP are derived. Signed-in learners sync events with the Worker (set union by event id); guests never touch the network for progress. Without `extra.apiBaseUrl` / Google client ids the app behaves as a fully offline guest app. Still no payments, hearts, usage limits or analytics (ADR 0001 §1, §3, §7). Vendor keys never go in the app.

## Hard rules for any Arabic you write

1. **No Modern Standard Arabic** outside `msaContrast` fields. Check `docs/04-curriculum.md` §3 and `content/lint/msa-blocklist.yaml`. No Egyptian/Gulf forms either.
2. Default pronunciation: ق = glottal stop (transliterated א), ث = t, ذ = d, ج = ž (ג'). Variants go only in `hearAlso` / `acceptedVariants`.
3. Every Arabic string carries `heTranslit` per §4 (Hebrew letters + partial niqqud). Addressee-gendered text uses `byGender: {m, f}`.
4. ≤ 7 new items per lesson; 12–16 exercises (`real_life` 8–16, `story`: [`tip_card`] + `story` + 1 comprehension + 1 `speak_respond`, ADR 0014); ≥ 50% production exercises from lesson 2 onward (not applied to `story`).
5. Never set `reviewStatus: native_approved` — only a human native reviewer does. Write `draft` and put doubts in `# TODO(native): …` or the unit spec's "Open questions".

## Working with delegation

Unit specs follow `delegation/templates/unit-spec.md` with `docs/curriculum/u01.md` as the exemplar; lesson YAML follows `delegation/templates/lesson-content.md` with `content/units/u01-greetings/` as the exemplar. When delegating to a cheaper model, hand it a filled template with exact file paths and acceptance checks — don't ask it to explore. Review output with `delegation/templates/review-checklist.md`. To get a whole unit from another model in one file, hand it `delegation/unit-pack/FORMAT.md` + `TEMPLATE.yaml`; import its `.pack.yaml` with `node tools/unit-pack/index.mjs import <file>` (`export <unitId>` goes the other way), then run `pnpm validate-content`.

## Language conventions

Product/curriculum docs are in Hebrew; technical docs, schema, code and this file are in English. UI copy is Hebrew (RTL) with i18n keys; English UI is a later phase.
