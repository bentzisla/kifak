# Architecture and code-quality audit (read-only, 2026-10-24)

Scope: overall architecture, boundaries, dependency graph, duplication, type safety, error handling, state, schema/version compatibility, testability, scaling from 29 to 82 units.

**Baseline:** every number and location below was measured on the local checkout (main c78e4bbb, 1.9.66) and then **re-checked on origin/main (1.9.80)**. I exported its sources with `git archive origin/main | tar -x` into the scratchpad, so the working tree was not touched, and re-ran the scripts there. Line numbers are origin/main's. Nothing listed here is fixed on origin/main. NEW/KNOWN tags were checked against `git show origin/main:docs/open-items.md` and `docs/plans/2026-10-audit.md`.

Scripts (read-only): `scratchpad/arch/graph.mjs` (import graph, Tarjan SCC, value-only mode), `catches.mjs` (catch-block classifier), `unused.mjs` (exports never referenced elsewhere). Outputs: `scratchpad/arch/modgraph-om.json`, `unused-om.txt`.

## What holds up well (no action)

- **Core purity holds.** `packages/{core,content-schema,sync-protocol}/src` contain 0 imports of react, react-native or expo. `packages/core/src` has 0 calls to `Date.now()`, `new Date()` or `Math.random()`: randomness is seeded (`practice/rng.ts`), and every `new Date(x)` parses a value that was passed in.
- **`src/data` never imports `features/account`**, by alias or by relative path. The transports are injected (`setSyncTransport`, `setReportTransport`).
- **Import cycles:** counting value imports only, the whole TS codebase has **1 file cycle** (`core/engine/say-he-to-ar.ts` and `answers.ts`). The 15-file cycle among the zustand slices is type-only.
- **Type escapes are rare:** 4 `any`, 11 `as unknown as`, 0 `@ts-ignore` or `@ts-expect-error`, about 204 `!` non-null assertions in 528 non-test TS files.
- **Version constants are tied by a test.** `CONTENT_SCHEMA_VERSION` (build-packs) and `SUPPORTED_SCHEMA_VERSION` (app) are compared in `apps/mobile/src/data/packs/contract.test.ts:47`.
- **Shared code is shared.** The sync engine Zod-parses every pulled event. Clip keys are computed once, in `core/tts/ttsKey.ts`, which the tools import directly (audit T9 is fixed).
- **The one `.ts`-extension import is deliberate:** `ttsKey.ts:8` needs it so it runs under `node --experimental-strip-types`, as its header documents.
- **Little dead code:** 9 unused exports (below).
- **Two cache write paths are guarded.** Session writes update the caches incrementally, while sync rebuilds them from the event log. `data/testing/eventLogContract.ts` (533 lines) holds the two together.

## Findings

### ARC-01: The web app keeps the whole event log as one localStorage JSON value
- **Severity:** high. **Confidence:** medium (sizes are estimated). **Tag:** NEW (related to audit M1, which is fixed: memory now wins after a quota error).
- **Location:** `apps/mobile/src/data/repo.web.ts:148` ("the whole log is one JSON array") and `:249-263` (`appendEvent` and `appendEvents` read and rewrite the key `events`). `cards`, `lessons` and `xp` are single keys too.
- **Evidence:**
  - Every finished session runs `JSON.parse` on the whole log, appends, then `JSON.stringify` and `setItem` on it, synchronously on the JS thread. `markSynced` rewrites the whole array again.
  - A session event carries up to 300 `ReviewEntry` rows (about 100–150 bytes each).
  - At 82 units an active learner writes thousands of session events (lessons plus warm-ups, reviews and refreshes). The log then reaches the 5 MB-per-origin localStorage limit within months.
  - After a quota error the store falls back to memory (M1). For a **guest** the newest progress is then lost on reload.
  - Safari can also evict the storage of a web app that is not installed to the home screen. The web app is the iPhone path (ADR 0007 §5).
- **Why it matters:** this is silent data loss for the learners who have no native app, and lesson-finish latency grows with every session.
- **Best fix:**
  - Move the web `ProgressRepo` to IndexedDB, one record per event with a `synced` index. `voice/files.web.ts` already uses IndexedDB, so the pattern exists.
  - Keep localStorage only for small keys.
  - Keep `eventLogContract` as the test of equal behaviour across the repos.
  - Short-term guard: measure the `events` byte size, and warn signed-out web learners once it nears about 3 MB.
  - Effort: M.

### ARC-02: What each exercise kind does is spread over 21 hand-written sets in 10 files
- **Severity:** high (as the course grows and more agents edit it). **Confidence:** high. **Tag:** NEW (extends audit C12/C13, whose fix covered `PRODUCTION_KINDS` in core only).
- **Location:**
  - `apps/mobile/src/features/lesson/LessonPlayer.tsx:88,90,92` (`AUTO_SUBMIT`, `OWNS_FOOTER`, `DONT_KNOW`)
  - `core/engine/session.ts:293,294,442` (`SPEAK_KINDS`, `LISTEN_KINDS`, `EVIDENCE_OF_KIND`)
  - `core/engine/finish.ts:124` (`SPOKEN_KINDS`)
  - `core/challenge/skills.ts:23` and `latency.ts:18,21`
  - `core/practice/review.ts:15,101`
  - `core/progress/lessonRecap.ts:15` and `testout.ts:117`
  - `core/text/context-gloss.ts:60,61,64`
  - `tools/validate-content/index.mjs:22,30,35,800` and `test.mjs:668`
- **Evidence:**
  - Adding `say_he_to_ar` (ADR 0017) touched **18 non-test files** that name the kind; `speak_respond` appears in 14.
  - Several sets are typed `ReadonlySet<string>` (`SPEAK_KINDS`, `LISTEN_KINDS`, `SPOKEN_KINDS`, `REVIEW_EXCLUDED_KINDS`, `EXCLUDED_KINDS`), so a misspelled or forgotten kind still compiles.
  - The sets overlap with different meanings. `SPEAK_KINDS` = speak and speak_respond. `SPOKEN_KINDS` adds say_he_to_ar. `SAYABLE_KINDS` is a third list. The validator's `PRODUCTION_KINDS` (9 kinds, including speak, speak_respond, dialogue and tile_build_he) differs from core's "THE definition" (5 kinds) under the same name.
- **Why it matters:**
  - ADRs 0014, 0017 and 0021 each added kind-level behaviour, and open item I22 plans more exercise forms.
  - Every new kind or trait is a hunt across 10–18 files. A missed set is a silent behaviour bug (for example a kind that is not re-queued, never hinted, or graded with the wrong evidence) that no type error reports.
- **Best fix:**
  - One exhaustive registry in core: `KIND_TRAITS: Record<Exercise['kind'], { evidence, production, autoSubmit, ownsFooter, dontKnow, skippedBySpeakOff, skippedByListenOff, requeuesWhenWrong, reviewable, hint: 'exercise'|'item'|null, latency: 'production'|'choice'|null, … }>`.
  - Derive every set from it. `Record<Exercise['kind'], …>` makes the compiler demand an entry for each new kind.
  - The validator reads the same table (see ARC-03), and test.mjs's kind list disappears.
  - Rename the validator's authoring ratio to `AUTHORING_PRODUCTION_KINDS` (docs/05 rule 4) so it is not confused with core's.
  - Effort: M.

### ARC-03: The content validator re-implements core rules in untyped .mjs, with no test that the copies match
- **Severity:** medium. **Confidence:** high. **Tag:** NEW (audit T13 is KNOWN for the kind lists only).
- **Location:**
  - `tools/validate-content/answer-normalize.mjs` (whole file: ports of `normalizeArabic` and `stripHebrewForTiles`)
  - `tools/validate-content/index.mjs:579` (port of core `translitAnswerable`), `:35` (its own `PRODUCTION_KINDS`)
  - `tools/translit/index.mjs:88` (a third `normalizeTranslit`)
  - `index.mjs` is 1287 lines in one file with 81 functions.
- **Evidence:**
  - The ports are byte-for-byte copies today, but no test compares them with `packages/core`. A grep of validate-content for `packages/core` finds only comments.
  - The reason in the header ("cannot import the TypeScript sources") is out of date. `tools/tts-azure/walk.mjs` and `tools/tts-eleven/lines.mjs` already import `packages/core/src/tts/ttsKey.ts` under `node --experimental-strip-types`, and root `engines` requires Node ≥22.6.
  - `tools/validate-content/package.json` still declares `node >=20`.
  - Field shapes are checked by two different engines: the validator, and Zod in build-content.
- **Why it matters:**
  - The validator decides what reaches learners: tile distractor collisions (T-new-1) and translit answerability (T-new-2).
  - If core's matching changes (C9 already added a carrier fold to core), the copies drift without anyone noticing. The validator then passes content the app grades differently, or rejects content the app accepts.
- **Best fix:**
  - Let the validator import core and content-schema directly: either `.mjs` under `--experimental-strip-types` (like tts-azure), or a TS rewrite run with `tsx` (already a dev dependency of build-packs).
  - Delete `answer-normalize.mjs` and the `translitAnswerable` port.
  - Run the Zod `CourseBundle` parse inside the validator, so one command reports both shape and rule errors.
  - Split `index.mjs` into rules per area (lexicon, lesson, exercise, story, audio, coverage).
  - Cheapest interim step: a parity test that runs both normalisers over every string in the content.
  - Effort: M.

### ARC-04: Content compatibility is one number for everything, and it misses changes to clip keys
- **Severity:** medium. **Confidence:** medium-high. **Tag:** NEW (audit T14 renamed `minAppVersion`; this is a different gap).
- **Location:** `apps/mobile/src/data/packs/types.ts:12`, `manifest.ts:66`, `assemble.ts:114`, `update.ts:250-253`; `tools/build-packs/src/packs.ts:25`; origin/main `packages/content-schema/src/schema.ts` (`ArText.speaker`, "Ignored by older apps") and `core/tts/ttsKey.ts` (`textVoice`).
- **Evidence:**
  - `schemaVersion` went from 3 to 6 within about a week (ADRs 0017, 0018, 0015 §1a, 0021).
  - A manifest newer than the app is rejected **whole**: no new unit downloads at all, even units that use no new kind.
  - Packs are served only at the latest version. There is no older pack set for older apps.
  - On origin/main, `ArText.speaker` was added without a version bump, yet it changes the **clip key** (`textVoice` picks the voice). An older app that applies newer packs computes the old key. The pack's audio bundle holds the new key, and a missing clip is silent (no device-voice fallback).
- **Why it matters:**
  - Today phone builds bundle everything and the web deploy matches the app, so this is latent.
  - With `APP_BUNDLE=section1`, or once the app is public (store releases lag behind Worker deploys), learners on an older app either stop getting units or get units with silent lines.
- **Best fix:**
  - Give each unit pack a `requiresSchema` (the lowest schema its content needs, computed by build-packs from the kinds and fields it uses). An old app then skips only those units.
  - Treat a clip-key-affecting field as a schema bump, enforced by a build-packs check: a content field that is read by `ttsKey` requires the bump.
  - Alternatively, ship each pack's clip keys in the pack itself (key per line), so the app never recomputes them.
  - Effort: M.

### ARC-05: The whole course is a JS module, deep-copied once per gender at startup
- **Severity:** medium. **Confidence:** medium (cold start not measured). **Tag:** NEW.
- **Location:** `apps/mobile/src/data/content.ts:4,14,26-57` (`import courseJson from '…/app-course.json'`, `resolveDeep`, `export let course`, `export let lexicon`, module-level `contentGender`); `generated/content/app-tts-assets.ts` (3152 static `require`s).
- **Evidence:**
  - `app-course.json` is 1.29 MB for 29 units and 860 lexicon items (units are about 28–30 KB each in u24–u29). At 82 units that is roughly 3.5–4 MB.
  - It is parsed with the JS bundle, then **every string in the tree** is walked by `resolveDeep` to build the gender copy, synchronously, at module load.
  - The bundled audio is 57 MB for 29 units, which projects to 150 MB or more at `APP_BUNDLE=full` (the default for phone builds).
  - Content is mutable module state (`export let` live bindings, `setContentGender` called from the store's subscribe). Any module that copies `course` into a local keeps a stale reference after `applyPacks`.
- **Why it matters:**
  - docs/02 §6 targets a cold start under 2 s and an install under 80 MB.
  - Both degrade linearly with units, and nobody measures them.
  - The global mutable content makes ordering bugs (gender, packs) hard to see.
- **Best fix:**
  - Short term: measure the time from start to the Learn screen on the phone at 29 units.
  - Resolve gender lazily per lesson (`getLesson(id)` memoized per gender) instead of copying the whole bundle.
  - Wrap content in a `ContentRepo` object (`getLesson`, `getUnit`, `lexicon`, `version`) that features receive through a hook, replacing the `export let` bindings.
  - Load units lazily from JSON assets (as packs already are) rather than as one JS module.
  - Before going public, make `section1` the phone default, or ship audio per section.
  - Effort: M–L.

### ARC-06: No linter, so the hook rules the code relies on are never checked
- **Severity:** medium. **Confidence:** high. **Tag:** KNOWN in part. docs/02 §1 says "No lint step"; audit D10 fixed the doc's claim of an ESLint rule, but the gap itself is not tracked.
- **Location:** no ESLint, Biome or Prettier config in the repo (`git ls-tree origin/main`); 13 `eslint-disable-next-line react-hooks/exhaustive-deps` comments that nothing reads (`SpeakFlow.tsx`, `Dialogue.tsx`, `Story.tsx`, `useArabicAudio.ts`, `speech/engine.ts`).
- **Evidence:**
  - The hook-heavy components rely on stale-closure reasoning: `LessonPlayer.tsx` has 15 `useState` and 18 `useRef`; `useSpeechCheck.ts` has 21 `useRef`; `SpeakFlow.tsx` has 7 `useEffect`.
  - The physical-direction rule docs/03 wanted (audit M17/D10) has no checker.
  - Several agents edit these files in parallel.
- **Why it matters:** missing effect dependencies and leaked timers are the class of bug the audit's M2, M3 and M8 fixed by hand. Without a linter they come back.
- **Best fix:**
  - Add `eslint` with `eslint-config-expo`, `react-hooks` (rules-of-hooks, exhaustive-deps) and `no-restricted-syntax` for physical `left`/`right` styles.
  - Lint the app and packages only, and add it as a fifth part of the local check.
  - Turn on `no-floating-promises` later.
  - Effort: S.

### ARC-07: The speech and microphone flow is a hook full of refs, and almost untested
- **Severity:** medium. **Confidence:** high. **Tag:** NEW (related to open item I34, the phone check of the 1.9.70 microphone).
- **Location:** `apps/mobile/src/features/speech/useSpeechCheck.ts` (506 lines on origin/main, 386 lines changed in the last 67 commits, 21 `useRef`, 6 `useState`, 4 `useEffect`); `features/lesson/components/SpeakFlow.tsx` (738 lines, 14 components); `features/speech/locale.ts`; `features/audio/useMicRecording.ts` (11 refs).
- **Evidence:**
  - The only test in `features/speech` is `transcript.test.ts`.
  - `locale.ts` says "Pure, so it can be unit-tested" and docs/02 §8 says "the locale choice is unit-tested", but `git grep pickArabicLocale` finds no test.
  - The recognizer's states (listening, continuous mode, fallback to single utterances, 3 s timeout, keep-recording, permission) live in refs mutated from callbacks.
  - Open item I34 lists five behaviours that only a phone check can verify today.
- **Why it matters:**
  - Speaking is the course's goal (docs/00), and this is where the most recent churn and regressions are (1.9.68 did not stop on its own).
  - None of it runs in `pnpm check`.
- **Best fix:**
  - Extract a pure state machine (`speechMachine.ts`: events in, state and effects out, time passed in, as in core).
  - Leave the hook as a thin adapter to `expo-speech-recognition`.
  - Unit-test the machine with fake event sequences: silence, a mid-sentence pause, service refusal, a late final result, unmount mid-listen.
  - Add the missing `locale.test.ts`, or fix the doc's claim.
  - Effort: M.

### ARC-08: Core is shallow: the app wires about 220 core functions itself, and LessonPlayer imports 37
- **Severity:** medium. **Confidence:** high. **Tag:** NEW.
- **Location:** `packages/core/src/index.ts` (15 `export *`, about 566 exported names across engine, progress, text and so on); `apps/mobile/src/features/lesson/LessonPlayer.tsx:1-92` (37 core imports, 26 local imports, 15 `useState`, 18 `useRef`, 686 lines).
- **Evidence:**
  - 103 app files import 219 distinct core symbols.
  - `LessonPlayer` itself composes gloss lookup (`lookupWordGloss` ?? `lookupHebrewGloss` ?? `choiceAnswerGloss` ?? `lookupHomographGlosses`), concealment, hint modes, introduced-ids, latency timing, skip-speaking or skip-listening, and run milestones.
  - The policy of how these combine lives in a React component, outside the pure, tested core (CLAUDE.md: "the Expo app is a rendering shell").
- **Why it matters:**
  - Every ADR on the lesson flow (0019, 0020, 0021) has edited LessonPlayer and core together.
  - Behaviour such as which gloss counts as a hint, or when the answer is concealed, can only be tested by e2e.
  - The flat `export *` namespace makes name clashes and accidental coupling easy as core grows.
- **Best fix:**
  - A deeper `lesson/controller` module in core: `createLessonController(lesson, ctx) → { view(state), tapGloss(state, token, where), submit(state, answer, timing), skip…, finish }`. It returns a render model (what to show, which buttons, the hint state) and keeps the gloss, conceal, hint and latency policy inside core.
  - LessonPlayer keeps layout, keyboard, scroll and haptics only.
  - Replace `export *` with curated entry points (`@app/core/lesson`, `/progress`, `/sync`, …) through `exports`.
  - Effort: L. This is the deeper-module refactor that pays off most, and it can be done one concern at a time, starting with glosses and hints.

### ARC-09: Core's subfolders have no layering
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Location:**
  - Module-level cycle across all 8 core areas (value imports): `text/context-gloss.ts:4-5` and `text/word-gloss.ts:4-5` import from `engine/answers` and `engine/constituents`.
  - `sync/activity.ts:1` imports `progress/localDay`.
  - `engine` imports `challenge`, `progress` and `practice`, and they import `engine` back.
  - File cycle: `engine/say-he-to-ar.ts:2` and `engine/answers.ts:18`.
- **Evidence:** `graph.mjs` with `VALUE_ONLY=1` reports one strongly connected component over answer-match, text, engine, challenge, practice, progress, srs and sync. `resolveGender` and `allForms` (text helpers) live in `engine/answers.ts`.
- **Why it matters:** areas cannot be tested or reasoned about in isolation, and an agent cannot tell where new code belongs. It is cheap to fix now, and expensive after the ARC-08 refactor.
- **Best fix:**
  - Set a layering: `base` (localDay, ids, gendered text, `resolveGender`, `allForms`) → `answer-match` → `text` → `srs` → `engine` → `challenge`/`practice` → `progress`/`sync`/`signals`.
  - Move the misplaced helpers.
  - Add a tiny test that fails on an upward import (the graph script is 60 lines).
  - Effort: S–M.

### ARC-10: App feature folders import each other, and `ui/` reads the store
- **Severity:** low. **Confidence:** high. **Tag:** KNOWN(M15) for `ui/` importing `@/data` (marked fixed, but still present); NEW for the feature cycles.
- **Location:**
  - `ui/AppText.tsx:4,33`, `ui/ArabicText.tsx:3,98` and `ui/Button.tsx:11,101` read `useAppStore`.
  - `features/account/AccountParts.tsx:4` takes `Divider` from `features/profile/parts`.
  - `account/AccountCard.tsx:7` and `AccountScreen.tsx:8` use `features/friends/display`.
  - `reports/ReportSheet.tsx:12` uses `lesson/components/layout`.
  - `audio/useArabicAudio.ts:9` uses `lesson/e2e`.
- **Evidence:** `modgraph-om.json` shows one cycle across 10 feature folders: account↔friends↔profile, lesson↔audio↔reports, learn↔profile. `friends/` imports `account/` 34 times.
- **Why it matters:** a change in one feature folder can break another, and the design system cannot be reused or rendered in isolation.
- **Best fix:**
  - Move shared primitives (`Divider`, `rowFromRight`, `personName`) into `ui/` or a `features/shared`.
  - Pass gender and Arabic scale into `ui/` through a small `UiPrefsContext` that the root layout fills from the store.
  - Make `e2ePlain` a `src/env.ts` flag.
  - Effort: S.

### ARC-11: Handled failures disappear: about 106 silent catches and 48 `console.warn`, with no logger
- **Severity:** low. **Confidence:** medium. **Tag:** NEW.
- **Location:** 244 catch blocks in non-test code. 106 are empty or a bare `return x`: 51 in `apps/mobile/src/features`, 32 in `src/data`. Two copies of `warnOnce` (`data/packs/store.native.ts:124`, `data/store/contentSync.ts:109`). 48 `console.warn`/`console.error` in the app.
- **Evidence:**
  - Most silent catches are deliberate parsers that "never throw" (`persist.ts parseLessonRuns`, `signals.ts parseList`), which is fine.
  - But pack load problems, voice storage failures and rebuild failures only `console.warn`.
  - `features/errors` reports only unhandled errors to `/v1/client-errors`. A production device never tells anyone that packs were rejected or that IndexedDB or localStorage failed.
  - At least 6 near-identical safe-JSON-parse helpers exist.
- **Why it matters:** the failures that cause "my progress or audio vanished" reports are invisible. Triage relies on learner reports only.
- **Best fix:**
  - A tiny `log` module in `src/data`: `log.warn(area, code, detail?)` with dedup.
  - In production, forward a scrubbed `code` (no message text) as a `handled` client error at a low rate. The existing scrubber and endpoint suffice.
  - One shared `parseJsonOr(fallback)` helper.
  - Effort: S.

### ARC-12: Core's event types are a hand-written copy of the Zod wire types
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Location:** `packages/core/src/sync/types.ts:19-81` (`ReviewEntry`, `SessionEvent`, `SyncEvent`), `srs/fsrs.ts:5,24` (`CardJson`, `Grade`), `challenge/skills.ts:10` (`Skill`), `engine/mistakes.ts:23` (`MistakeType`), versus `packages/sync-protocol/src/events.ts` and `primitives.ts`.
- **Evidence:**
  - The comments say they "must not drift". The only guard is the implicit one-way assignability at `data/sync/engine.ts:157-158`, where Zod output is pushed into the core type.
  - A field added to core but not to Zod compiles, and the Worker strips it. That is how ADR 0018's `mistake`/`contrast` almost failed (open item I21's "deploy the Worker first").
- **Why it matters:** wire drift is silent and only shows up on a second device.
- **Best fix:**
  - Add type-equality tests (`expectTypeOf<core.SyncEvent>().toEqualTypeOf<z.infer<…>>()`) in sync-protocol, which may import core types in tests.
  - Or move the plain types into a dependency-free module both packages use, with Zod schemas declared `satisfies z.ZodType<T>`.
  - Effort: S.

### ARC-13: The app's tsconfig is looser than every package's, though stricter costs one line
- **Severity:** low. **Confidence:** high. **Tag:** NEW.
- **Location:** `apps/mobile/tsconfig.json` extends `expo/tsconfig.base` with `strict` only. `tsconfig.base.json` (packages, Worker, tools) also sets `noUncheckedIndexedAccess`.
- **Evidence:**
  - `tsc -p apps/mobile --noEmit --noUncheckedIndexedAccess` on the local checkout adds **one** error, in `src/data/packs/update.test.ts:157`.
  - The 2 baseline errors are environment-specific (stale typed routes, URL lib types).
  - Core source is compiled under both configs, because Metro and the app tsc include it.
- **Why it matters:** index access is where undefined-at-runtime bugs hide (lesson and exercise lookups by index). The app should not be the weakest config.
- **Best fix:** add `"noUncheckedIndexedAccess": true` to `apps/mobile/tsconfig.json` and fix the one test. Effort: S.

### ARC-14: The Learn screen renders the whole path in one non-virtualized ScrollView and keeps growing
- **Severity:** low. **Confidence:** medium. **Tag:** NEW.
- **Location:** `apps/mobile/src/features/learn/LearnScreen.tsx` (881 lines on origin/main, +177 in 67 commits, 10 components in one file, 18 `useAppStore` selectors). The path is a `sections.map(… units.map(UnitCard))` inside `Screen scroll`.
- **Evidence:**
  - Every `nextIndex` change re-renders all UnitCards: 29 now, 82 later.
  - Catch-up rows (ADR 0023), review steps and refresh rows were each added inline.
  - Only 2 lists in the whole app use `FlatList`/`SectionList`.
- **Why it matters:** this is the home screen, its cost grows with each unit, and agents keep adding row kinds to one file.
- **Best fix:**
  - Build a pure `learnPathModel(steps, path, course) → rows[]` (testable, perhaps in core `progress/`).
  - Render it with a `SectionList` of row components, one file per row kind.
  - Memoize UnitCard by its own props.
  - Effort: M.

### ARC-15: Unicode mark ranges are copied about 20 times
- **Severity:** nit. **Confidence:** high. **Tag:** NEW (audit C13 consolidated the copies inside core only).
- **Location:** 13 files, including `core/answer-match/arabic.ts`, `core/text/hebrew.ts`, `core/tts/translitToArabic.ts`, `core/challenge/transforms.ts`, `apps/mobile/src/features/words/filter.ts`, `tools/validate-content/{answer-normalize,index,tokens}.mjs`, `tools/translit/index.mjs`, `tools/tts-eleven/text.mjs` (4 copies) and e2e `lib/*.mjs`.
- **Best fix:** export `HEBREW_MARKS` and `ARABIC_MARKS` from one core `text/unicode.ts` and import it everywhere, including tools (see ARC-03). Effort: S.

### ARC-16: Dead and over-exported code
- **Severity:** nit. **Confidence:** medium (heuristic scan). **Tag:** NEW.
- **Never referenced outside their own file (9):**
  - `data/packs/manifest.ts slotsEqual`
  - `features/account/pendingInvite.ts PendingInvite`
  - `features/characters/art.ts hasCharacterArt`
  - `features/lesson/exercises/dialogue/parts.tsx SceneHeader`
  - `backend/api/src/db/schema.ts problemReportScreenshots` (new on origin/main)
  - `core/srs/practice.ts PRACTICE_MIN_ITEMS`
  - `core/text/hebrew.ts stripHebrewMarks`
  - `sync-protocol/problemReport.ts ProblemReportSource`, `ProblemReportReason`
- **Used only by tests (13):** for example `core/engine/answers.ts correctAnswerFor`, `progress/path.ts continueLabel`, `progress/xp.ts historyXpSeries`, `tts/ttsKey.ts storyClips` and `storyTextClip`. Some are deliberate test hooks.
- **Over-exported:** about 430 exports are used only inside their own file.
- **Dependencies:** `expo-status-bar` is never imported.
- **Best fix:** delete or un-export them. The ESLint setup from ARC-06 can run `import/no-unused-modules`. Effort: S.

### ARC-17: Learner-facing Hebrew copy lives in core
- **Severity:** nit. **Confidence:** high. **Tag:** NEW (related to audit decision D5 on i18n).
- **Location:** `core/engine/session.ts:954` (`correctRunTitle`: "שלוש ברצף!"), `core/progress/path.ts:132-135` ("יחידה N"), `core/progress/unitMilestone.ts:80`, the labels in `progress/path.ts`.
- **Why it matters:** the English UI planned in CLAUDE.md will have to hunt UI strings inside the learning engine.
- **Best fix:** core returns codes and numbers (`{ kind: 'run', n }`), and the app formats them. Do this when i18n starts. Effort: S.

### ARC-18: `data/changelog.ts` is 1020 lines of TS data shipped in the bundle
- **Severity:** nit. **Tag:** KNOWN(D9), still open (Ben keeps it until release).
- **Fix:** move it to JSON, generated or trimmed at build time. Do it with D9.

## Improvement ideas (ranked by payoff as the course grows to 82 units with more agents)

1. **A kind registry in core (ARC-02) plus a validator that imports core (ARC-03).** Together they make "add an exercise kind" a compiler-guided edit in one table and one player component, and they remove the copied normalisers. This is the highest-leverage change for agent-driven work.
2. **A lesson controller in core (ARC-08).** Move the gloss, hint, conceal and latency policy out of `LessonPlayer`, so ADR-level lesson-flow changes are unit-tested in core. Start with glosses and hints (ADR 0020), the most intricate part.
3. **Durable web storage (ARC-01).** Put the web `ProgressRepo` in IndexedDB before the course length makes the localStorage log overflow for web guests.
4. **Per-unit content compatibility (ARC-04).** Give each unit a `requiresSchema` and either ship clip keys in packs or treat key-affecting fields as schema bumps. This must land before a public store release, when old apps live for months.
5. **A content repo object with lazy gender resolution (ARC-05).** Replace the `export let course` globals, and measure cold start at 29 units now so there is a baseline.
6. **A five-part local check:** `pnpm validate-content`, `build-content`, `typecheck`, `test`, plus **lint** (ARC-06), with `noUncheckedIndexedAccess` in the app (ARC-13) and a 60-line dependency-rule test (ARC-09/10) that fails on an upward core import or a `ui → data` import.
7. **Pure state machines for device-facing hooks (ARC-07).** Start with speech and the mic, which have the most recent churn and only phone-checked behaviour.
8. **A handled-error channel (ARC-11):** a scrubbed `code` sent to the existing `/v1/client-errors`, so rejected packs, storage failures and rebuild failures become visible without learner reports.
9. **A `learnPathModel` (ARC-14)** that turns the home screen into a pure row model plus virtualized rows, so new row kinds (catch-up, review steps) are added in one testable place.
