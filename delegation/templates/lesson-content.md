# Brief: Author lesson YAML for `{{UNIT_ID}}`

**Tier:** T2 (or T3 with T2 review) · **Output:** `content/units/{{UNIT_DIR}}/unit.yaml`, `l1.yaml`…`l5.yaml`, and new entries appended to `content/lexicon/items.yaml`.

## Read first
- `docs/05-content-schema.md` — types are binding; YAML must validate.
- `docs/curriculum/{{UNIT_ID}}.md` — approved unit spec. **Use only its items.** Do not invent vocabulary.
- `content/units/u01-greetings/` — exemplar YAML (match style).

## Rules
- 12–16 exercises per lesson (`real_life` 8–16; `story` 6–10: no new items, no `intro_card`, exactly one `dialogue` first, ≥ 2 production exercises besides it; ADR 0013); each new item gets an `intro_card` before it's tested.
- Use only the kinds in `content/course.yaml` → `enabledExerciseKinds`.
- From L2 on, ≥ 50% production exercises (`tile_build`, `tile_build_he`, `type_ar`, `type_translit`, `listen_type`, `speak`, `speak_respond`, `dialogue` with speak/tile tasks).
- A `dialogue` has **at most two unique speakers** (typically `user` + one character). Do not add a third talking person.
- Distractors: same part of speech, already-learned, never a correct synonym, never a gender-variant of the answer.
- Gendered addressee text → use `byGender` with both `m` and `f`.
- Audio fields: reference `voiceId: "samira"` / `"abu_samir"` etc. and `file: "{{itemId}}.{{voiceId}}.m4a"`; files don't need to exist yet.
- `reviewStatus: draft` on everything you write.

## Acceptance
- [ ] `pnpm validate-content` passes (or `node tools/validate-content` if no workspace yet).
- [ ] Exercise mix matches the lesson plan in the unit spec.
