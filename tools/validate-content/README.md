# validate-content

Validates `content/` against `docs/05-content-schema.md` §2 (types) and §3 (Validator rules).
Requires Node >= 20. YAML is parsed with the `yaml` npm package.

## Commands

```bash
# one-time install (from this directory)
cd tools/validate-content && npm install        # add --no-bin-links on filesystems without symlinks

# validate the real content (from the project root)
node tools/validate-content/index.mjs content

# machine-readable output for CI / agents
node tools/validate-content/index.mjs content --json

# or from tools/validate-content
npm run validate                                # same as: node index.mjs ../../content

# self-tests
cd tools/validate-content && npm test
```

`contentDir` defaults to `./content`. Exit codes: `0` no errors (warnings allowed), `1` validation errors, `2` content dir not found.

`--json` prints only this object to stdout:

```json
{ "ok": false, "errorCount": 1, "warningCount": 0,
  "errors":   [{ "file": "units/u01-greetings/l3.yaml", "path": "reviewItems[3]", "message": "..." }],
  "warnings": [] }
```

## What is checked

- **Lexicon**: every `lexicon/items*.yaml` is globbed and merged; duplicate ids are errors; required fields and enums checked.
- **References**: every ItemId in unit `frames`/`newItems`, lesson `newItems`/`reviewItems`, `intro_card.item`, and string `prompt`/`audio` resolves; an item tested in a lesson must have an earlier `intro_card` or `introducedIn` <= that lesson.
- **Lesson rules**: `newItems` <= 7; 12-16 exercises excluding `grammar_tip`; every newItem has its own `intro_card` in that lesson (and is not used before it); from L2 on, production exercises >= 50% where the denominator excludes `intro_card` and `grammar_tip` (error); `grammar_tip` requires `unit.grammarTip` (body <= 40 words).
- **Exercises**: known kinds only; select-style `answer` indexes in range; `type_ar` accepts `answers` and/or `answersByGender`; dialogue lines: `speaker` must be `user` or an id in `characters.yaml` (also for `checkpoint.turns`), `userTask: select` needs `options` and an in-range `answer`. A `dialogue` (and `checkpoint.turns`) may have at most **two unique speakers** so the learner can follow who is talking (content/player cap; not in docs/05 §2 / Zod).
- **ArText**: every object with an `ar` string needs `heTranslit` (except `msaContrast`).
- **MSA lint** (`lint/msa-blocklist.yaml`): every `ar` and `arVocalized` string anywhere in lexicon, unit and lesson files (recursively: byGender, options, dialogue lines, grammarTip examples, checkpoint, ...) is checked, skipping anything under `msaContrast`. Plain Arabic strings in `type_ar`/`listen_type` answers, `tile_build`/dialogue distractors and `fill_gap` options are checked too. Diacritics and tatweel are stripped before whole-word / multi-word-phrase matching; regex patterns run on both raw and stripped text.
- **Token composition** (§3): every lesson `ar` (and plain Arabic answers/distractors/options) must be a known lexicon stem with `introducedIn` ≤ that lesson, or composed of such stems plus character `nameAr` from `characters.yaml`, after clitic splitting (`و ب ل ال` prefixes; `ي ك و ها نا كم هم` suffixes). Slash alternatives are checked per side; `___` blanks are skipped. **Implemented as a warning** (not an error yet).
- **Auto-transliterator** (§3): `tools/translit` compares authored `heTranslit` to a rule-based Arabic→Hebrew rendering (docs/04 §4; dialect defaults ق→א, ث→ת, ذ→ד, ج→ג׳), after the same `normalizeTranslit` folding as `packages/core`. Skips `translitOverride: true` and anything under `msaContrast`. **Implemented as a warning** (not an error yet).

## Fixtures

`fixtures/valid/content` must pass with zero errors. `fixtures/invalid/content` must fail. `test.mjs` also builds many one-defect variants of the valid fixture in a temp dir and asserts each is reported.
