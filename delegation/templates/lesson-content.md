# Brief: Author lesson YAML for `{{UNIT_ID}}`

**Tier:** T2 (or T3 with T2 review) · **Output:** `content/units/{{UNIT_DIR}}/unit.yaml`, `l1.yaml`…`l5.yaml`, and new entries appended to `content/lexicon/items.yaml`.

## Read first
- `docs/05-content-schema.md` — types are binding; YAML must validate.
- `docs/curriculum/{{UNIT_ID}}.md` — approved unit spec. **Use only its items.** Do not invent vocabulary.
- `content/units/u01-greetings/` — exemplar YAML (match style).

## Rules
- 12–16 exercises per lesson (`real_life` 8–16; a `story` lesson (ADR 0014 §2) has no new items, no `intro_card` and exactly: optional `tip_card`, one `story` exercise, one comprehension question (`translate_select` / `read_select` / `listen_select`), one `speak_respond`; real example `content/units/u09-food-drink/l6.yaml`); each new item gets an `intro_card` before it's tested.
- Use only the kinds in `content/course.yaml` → `enabledExerciseKinds`.
- From L2 on, ≥ 50% production exercises (`tile_build`, `tile_build_he`, `type_ar`, `type_translit`, `listen_type`, `speak`, `speak_respond`, `dialogue` with speak/tile tasks).
- A `dialogue` has **at most two unique speakers** (typically `user` + one character). Do not add a third talking person.
- A `story` exercise (only in a story lesson) has `titleHe`, `sceneHe` and 8–12 `lines`: exactly two characters besides `narrator` (at most 3 narrator lines), each line an `ArText` (no `byGender`) with 1–3 `phrases` `{ar, he}` whose `ar` values joined by one space equal `text.ar`, and 2–4 line `check`s (`meaning`, `reply` or `build`; at least 2 not `build`). Field-by-field description: `delegation/unit-pack/FORMAT.md` §5; rules: ADR 0014 §1.
- Distractors: same part of speech, already-learned, never a correct synonym, never a gender-variant of the answer.
- Gendered addressee text → use `byGender` with both `m` and `f`.
- Audio fields: reference `voiceId: "samira"` / `"abu_samir"` etc. and `file: "{{itemId}}.{{voiceId}}.m4a"`; files don't need to exist yet.
- `reviewStatus: draft` on everything you write.

## Acceptance
- [ ] `pnpm validate-content` passes (or `node tools/validate-content` if no workspace yet).
- [ ] Exercise mix matches the lesson plan in the unit spec.
