# validate-content

Validates `content/` against `docs/05-content-schema.md` §2 (types) and §3 (validator rules). The code in
`index.mjs` is the authority; this file only describes it. Requires Node >= 20; YAML is parsed with the `yaml` package
(installed by the workspace `pnpm install`).

## Commands

```bash
# from the repo root
pnpm validate-content                              # node tools/validate-content/index.mjs content
node tools/validate-content/index.mjs content --json   # machine-readable, for CI and agents
node tools/validate-content/index.mjs content --new-combinations   # ADR 0028 §3: per unit, how many say_he_to_ar / tile_build / type_ar answers no earlier line shows whole

# self-tests (about 380 checks; each one validates a one-defect copy of a fixture)
pnpm --filter validate-content test                # node tools/validate-content/test.mjs
```

`pnpm check` runs the validator first, then `build-content`, `typecheck` and `test`.

Exit codes: `0` no errors (warnings allowed), `1` validation errors, `2` content dir not found. `--json` prints only:

```json
{ "ok": false, "errorCount": 1, "warningCount": 0,
  "errors":   [{ "file": "units/u01-greetings/l3.yaml", "path": "exercises[3]", "message": "..." }],
  "warnings": [] }
```

## What is checked

Everything is an error unless it is listed under "Warnings".

**Files and structure**
- `lexicon/items*.yaml` are globbed and merged. Duplicate ids, missing `text`/`he`/`audio`, a bad `kind`, a bad `reviewStatus`, an `introducedIn` that is not `uNN.lN`, an `importance` outside 1-5.
- `course.yaml`: `enabledExerciseKinds` restricts the exercise kinds. `sections[].units` is compared with `units/`: a listed `dir` must exist, every directory under `units/` must be listed, unit ids and dirs are unique, the dir is `<id>` or `<id>-<name>`, and `unit.yaml` `id` equals the listed id. A listed unit without `dir` is a placeholder. `build-content` also throws on a listed dir that is missing.
- `characters.yaml` must exist; dialogue, checkpoint and story speakers must be `user` (dialogue only), `narrator` (story only) or a character id.
- Each unit: `lessons` non-empty, `frames`/`newItems` resolve, `grammarTip` body at most 40 words, a lesson listed in `unit.lessons` must exist, lesson id = `<unit id>.<file key>`.

**Lessons**
- At most 7 `newItems`; 12-16 counted exercises (`grammar_tip` and `tip_card` are not counted; `real_life` 8-16); every `newItem` has its own `intro_card` and is not used before it; an item tested in a lesson was introduced earlier; an `intro_card` of an item `introducedIn` a later lesson is an error (TCP-04).
- From L2 on, production exercises are at least 50% of the counted exercises without `intro_card` (production: `tile_build`, `tile_build_he`, `type_ar`, `type_translit`, `listen_type`, `speak`, `say_he_to_ar`, `speak_respond`, `dialogue`).
- `introducedIn` and `newItems` agree (T5): the lesson an item names must list it in `newItems`, and a lesson's `newItem` must name that lesson in `introducedIn`. Items in a unit's `frames` are exempt from needing a lesson.
- **Level vocabulary (ADR 0022, ADR 0035):** `reference/level-vocab.yaml` (`level-vocab.mjs`): each core word has exactly one of `items` (existing lexicon ids), `plan` (a unit that is not written yet) or `catchUp` (an existing unit, ADR 0023); `plan` after the level's last unit needs `late: true`; a level whose section has a unit needs core words; the file is required once a unit from u09 on exists. An extension word (`extra: true`) has at most one of the three, never `late` or `belongs`, and is in none of the per-level counts.
- **Extension words on the path (ADR 0035 §1, §3):** a lesson under `lessons` whose `newItems` are mostly items of extension rows only (more than half; an item with a core row or no row does not count) is an **error**: it is an extension lesson and goes under `extras`. `reference/path-extension-lessons.yaml` (`{ lessons: { <lesson id>: <reason> } }`, `checkPathLessons` in `level-vocab.mjs`) lists the lessons that stay on the path because later path lessons use their words; an entry without a reason, for a lesson that is not on the path, or for one that no longer teaches mostly extension words, is an error.
- `say_he_to_ar` (ADR 0017 §5): non-empty `promptHe` that does not start with "אמרו" / "שאלו", a `target` (and `alsoAccept`) that pass the MSA and `heTranslit` rules, and every word of them taught: introduced in an earlier lesson or by an `intro_card` at least 3 exercises earlier in the same lesson (**error**); warning when the target has `byGender` but `promptHe` has no `{m|f}`; not allowed in a story lesson. Coverage is an **error** (at least 1 in an `l2`, 2 from `l3`; ADR 0019 §1, `SAY_HE_TO_AR_COVERAGE`; `validate(dir, { sayHeToArCoverage: false })` turns it off for a test).
- Story lessons (ADR 0014): empty `newItems`, no `intro_card`, exactly `[tip_card], story, one of translate_select/read_select/listen_select, speak_respond`. A `story` exercise outside a story lesson is an error. The `story` exercise rules (8-12 lines, two speakers, 2-4 checks, phrases rebuilding the line) are in `validateStory`.

**Exercises**
- Known kinds only; `*_select`, `what_would_you_say` and `fill_gap` need options and an in-range `answer`; `fill_gap` needs `meaningHe`, a `gapIndex` inside every gender form's words and the right option (or a written `___`) at that word (TCP-07); `type_ar` needs `answers` or `answersByGender` (keys `m`/`f`); `type_translit`/`listen_type` need `answers`; `tip_card` needs `titleHe` and `bodyHe` (and a non-empty example `meaningHe` when one is set; a card that explains a form warns without at least 2 examples, each with `meaningHe`, covering the suffixes its title names: `checkFormTipCard`); `grammar_tip` needs `unit.grammarTip`.
- Dialogue lines (and `checkpoint.turns`): known `speaker`, `userTask` in speak/select/tile_build/say, `select` needs options and an in-range answer whose option is the line's `text` (normalised, both genders); every learner line (`speaker: user`) has a non-empty `hintHe`, the line's meaning in direct speech (one that opens with an instruction, "אמרו" or "{שאל|שאלי}", is a warning, except on an `open` turn); at most two speakers per dialogue (a content cap, not in docs/05).
- **Tile distractors (T-new-1):** a `tile_build` / `tile_build_he` distractor (also dialogue `tile_build` lines and story `build` checks) that equals a word of the answer after the matcher's normalisation is an error. Arabic uses `normalizeArabic`, Hebrew `stripHebrewForTiles`; both are ports of `packages/core/src/answer-match` in `answer-normalize.mjs`.
- **Typing in transliteration mode (T-new-2):** a `type_ar` / `listen_type` exercise must be answerable in Hebrew letters for both learner genders: `answersTranslit`, or an answer equal to a lexicon item's Arabic (its `heTranslit` is used), or, for `listen_type`, an audio text with a `heTranslit`. A port of `translitAnswerable` in `packages/core/src/engine/answers.ts`.
- The kind list in `index.mjs` (`EXERCISE_KINDS`) is copied by hand from the Zod schema; `test.mjs` fails if it, the Zod `Exercise` union and `course.yaml` `enabledExerciseKinds` differ. Required fields per kind beyond the checks above are only enforced by Zod in `pnpm build-content`.

**Arabic text**
- Every object with an `ar` string needs a `heTranslit` with a Hebrew letter and no Arabic vowel marks (except `msaContrast` and story phrases `{ar, he}`); `ar` and `arVocalized` must not contain Hebrew letters.
- **MSA lint** (`content/lint/msa-blocklist.yaml`): every `ar` / `arVocalized` string and every lexicon `acceptedVariants` entry (T3), plus plain Arabic answers, distractors, gap options, `listen_select` / `read_select` options and checkpoint tile distractors, skipping `msaContrast`. Blocklist entries and text are both folded with `tokens.mjs` (`normalizeStem`): vowel marks, dagger alef and tatweel stripped, أ إ آ ٱ -> ا, ى -> ي (T1), then matched as whole words or word sequences. An entry with `foldYa: false` keeps ى unfolded on both sides, so `رأى` ("saw") does not match `رأي` ("opinion"). Regex patterns are written with the same letter folding applied to their source and run on the folded text with tatweel and marks kept, with tatweel removed, and fully stripped (T2), so `sa_prefix_tatweel` and the tanween rule can fire. An invalid regex is an error that names the pattern id.

**Unicode hygiene**: no Persian yeh / keheh, Urdu heh, Persian letters or digits, Arabic presentation forms, bidi controls or zero-width characters in any string of any content file (`BAD_CHARS` in `index.mjs`).

**Hebrew copy** (lexicon, units, lessons, `course.yaml` titles, `characters.yaml`): « » and half-written or unknown markup are errors (only `{ar:...}` and `{b:...}` exist; no Hebrew inside `{ar:}`); slash-gender forms such as `תוכל/י` are errors (write `{תוכל|תוכלי}`); `ו/או` is allowed. Skipped: `ar`, `arVocalized`, `heTranslit`.

**`byGender` follows the learner** (CC-X01): a lexicon item with `byGender` whose `he` names a third person (הוא, היא, לו, לה, שלו, שלה, אותו, אותה …) or whose forms differ as a third person (عنده / عندها, راح / راحت, بيقدر / بتقدر) is an error; write it as "A / B" without `byGender`. Adjectives of a thing cannot be told apart by rule.

**`heExamples`**: an item whose Arabic lists examples with ` · ` needs one Hebrew meaning per example, in every gender variant (count mismatch, empty entry or no list are errors).

### Warnings (exit 0)

- Token composition (docs/05 §3): a lesson `ar` made of tokens not known at that lesson (clitics split: `و ب ل ال`, `ي ك و ها نا كم هم`).
- Transliterator comparison (`tools/translit`): authored `heTranslit` differs from the rule-based rendering; skipped with `translitOverride: true`.
- A lexicon item without `importance` (`pnpm importance` drafts one).
- A lesson `newItem` (word or chunk; not `g.` / `f.`) that no graded exercise of its unit (or its checkpoint) uses: only an intro or tip card, a tile distractor or an `explainHe` (audit CX-05). Words match with their clitics (`tokenKnown`); the `___` of a chunk is dropped.
- Level vocabulary (ADR 0022): per level, the count of its words that reach a learner after the level's last unit (taught late or planned late), and of those waiting for a catch-up lesson.
- `reviewStatus: native_approved` without `reviewedBy` (CLAUDE.md rule 5: only a human native reviewer approves).
- A lexicon item whose `introducedIn` names a lesson that does not exist and that no lesson lists in `newItems` (not a unit `frames` item).
- An MSA blocklist hit inside `{ar:…}` in Hebrew copy, outside `msaContrast` (TCP-06; a deliberate contrast such as u19's culture card is allowed to stay); a `fill_gap` sentence whose Arabic and `heTranslit` word counts differ (the transliteration row is hidden).
- `match_pairs` with fewer than 4 or more than 5 pairs; a `read_select` / `listen_select` fragment prompt (two sentences, every option 3 words or fewer); a grammar item with an examples list and no `heExamples`; a lesson file not listed in `unit.lessons`; a unit `newItem` that is no lesson's `newItem`; a missing `lint/msa-blocklist.yaml` or `units/`.
- Not implemented: docs/05's "audio manifest covers every `native_approved` item". The clip map is built from the clip manifest instead (`tools/tts-azure`), audio coverage is `tools/tts-eleven/azure-legacy.test.mjs`, and there are no `native_approved` items yet.

- Listening sentences (ADR 0028 §2, Ben 2026-11-29): in a Section 5 unit from u35 on, a `listen_select` prompt or `listen_type` audio that is a lexicon item id or fewer than 4 words. A warning.
- New combinations (ADR 0028 §3, `new-combinations.mjs`): in a unit from u34 on, a lesson where fewer than a third of the `say_he_to_ar` targets are new. A target is new when its Arabic (punctuation and marks ignored, every address form) is not a lexicon item's text and not any Arabic of an earlier unit, lesson or exercise (wrong tiles and `explainHe` are not lines). `--new-combinations` prints the count for every unit.

## Fixtures and self-tests

`fixtures/valid/content` must pass with zero errors; `fixtures/invalid/content` must fail. `test.mjs` copies the valid fixture to a temp directory, applies one defect (or one allowed variant) and asserts the validator reports it (or stays silent). Every rule above has a failing and a passing case there. Adding a rule means adding both.
