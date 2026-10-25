# Brief: Author lesson YAML for `{{UNIT_ID}}`

> Checked against the code on 2026-10-15 (validator, unit-pack importer, schema).

**Tier:** T2 (or T3 with T2 review) · **Output:** `content/units/{{UNIT_DIR}}/unit.yaml`, `l1.yaml`…`l5.yaml` (plus `l6.yaml`, the `story` lesson, from u09 on), the unit's new items in `content/lexicon/items.{{UNIT_ID}}.yaml` (shape `{ items: [...] }`), and the unit registered in `content/course.yaml` (`dir: {{UNIT_DIR}}` under its section). A whole unit is easier to write as one `unit-pack/FORMAT.md` pack and import with `node tools/unit-pack/index.mjs import`, which creates all of these.

## Read first
- `docs/05-content-schema.md` — types are binding; YAML must validate.
- `docs/curriculum/{{UNIT_ID}}.md` — approved unit spec. **Use only its items.** Do not invent vocabulary.
- `content/units/u01-greetings/` — exemplar YAML (match style).

## Rules
- 12–16 exercises per lesson (`intro_card` counts; `grammar_tip` and `tip_card` do not; `real_life` 8–16; a `story` lesson (ADR 0014 §2) has no new items, no `intro_card` and exactly: optional `tip_card`, one `story` exercise, one comprehension question (`translate_select` / `read_select` / `listen_select`), one `speak_respond`; real example `content/units/u09-food-drink/l6.yaml`); each new item gets an `intro_card` before it's tested.
- Use only the kinds in `content/course.yaml` → `enabledExerciseKinds`.
- From L2 on, ≥ 50% production exercises (`tile_build`, `tile_build_he`, `type_ar`, `type_translit`, `listen_type`, `speak`, `speak_respond` and every `dialogue`); the denominator excludes `intro_card`, `grammar_tip` and `tip_card`; a `story` lesson is exempt.
- `type_ar` / `listen_type` need `answersTranslit` (Hebrew letters) unless an answer is exactly the Arabic of a lexicon item (validator error otherwise). `fill_gap` needs a non-empty `meaningHe`. A tile distractor equal to a word of the answer is an error.
- Hebrew copy: `{ar:…}` for Arabic, `{b:…}` for emphasis, `{masc|fem}` for gender (never `תוכל/י`, never « »). Every Arabic text has a `heTranslit` with Hebrew letters.
- A `dialogue` has **at most two unique speakers** (typically `user` + one character). Do not add a third talking person.
- A `story` exercise (only in a story lesson) has `titleHe`, `sceneHe` and 8–12 `lines`: exactly two characters besides `narrator` (at most 3 narrator lines), each line an `ArText` (no `byGender`) with 1–3 `phrases` `{ar, he}` whose `ar` values joined by one space equal `text.ar`, and 2–4 line `check`s (`meaning`, `reply` or `build`; at least 2 not `build`). Field-by-field description: `delegation/unit-pack/FORMAT.md` §5; rules: ADR 0014 §1.
- Distractors: same part of speech, already-learned, never a correct synonym, never a gender-variant of the answer.
- Gendered addressee text → use `byGender` with both `m` and `f`.
- Audio: lexicon items carry `audio: []`. Clips are made afterwards from `heTranslit` as ElevenLabs takes Ben approves (`tools/tts-eleven/README.md`; no new Azure clip, ADR 0015 §5b); never write `AudioRef` entries by hand.
- `importance` (1 = everyday core … 5 = rare) on every new lexicon item; without it the validator warns.
- `reviewStatus: draft` on everything you write.

## Acceptance
- [ ] `pnpm validate-content` reports 0 errors (and the warnings for this unit were read); `pnpm build-content` passes (strict schema).
- [ ] Exercise mix matches the lesson plan in the unit spec.
