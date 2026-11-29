# Brief: Author lesson YAML for `{{UNIT_ID}}`

> Checked against the code on 2026-10-26 (validator, unit-pack importer, schema). The full, tested authoring reference is `delegation/unit-pack/FORMAT.md` (`tools/unit-pack/index.test.mjs` imports its example pack and expects 0 errors); this brief only summarizes it. When the two differ, FORMAT.md wins.

**Tier:** content: the most capable model available, at maximum effort (ADR 0033) · **Output:** `content/units/{{UNIT_DIR}}/unit.yaml`, `l1.yaml`…`l5.yaml` (plus `l6.yaml`, the `story` lesson, from u09 on), the unit's new items in `content/lexicon/items.{{UNIT_ID}}.yaml` (shape `{ items: [...] }`), and the unit registered in `content/course.yaml` (`dir: {{UNIT_DIR}}` under its section). A whole unit is easier to write as one `unit-pack/FORMAT.md` pack and import with `node tools/unit-pack/index.mjs import`, which creates all of these.

## Read first
- `docs/05-content-schema.md` — types are binding; YAML must validate.
- `docs/curriculum/{{UNIT_ID}}.md` — approved unit spec. **Use only its items.** Do not invent vocabulary.
- `content/units/u01-greetings/` — exemplar YAML (match style).
- `delegation/unit-pack/FORMAT.md` §4–§7 — every rule below in full, with snippets for each exercise kind.
- `content/reference/level-vocab.yaml` — the words planned for this unit (`plan: {{UNIT_ID}}`) must be taught here; replace their `plan` with `items` (ADR 0022).

## Rules
- 12–16 exercises per lesson (`intro_card` counts; `grammar_tip` and `tip_card` do not; `real_life` 8–16; a `story` lesson (ADR 0014 §2) has no new items, no `intro_card` and exactly: optional `tip_card`, one `story` exercise, one comprehension question (`translate_select` / `read_select` / `listen_select`), one `speak_respond`; real example `content/units/u09-food-drink/l6.yaml`); each new item gets an `intro_card` before it's tested.
- Use only the kinds in `content/course.yaml` → `enabledExerciseKinds`.
- From L2 on, ≥ 50% production exercises (`tile_build`, `tile_build_he`, `type_ar`, `type_translit`, `listen_type`, `speak`, `say_he_to_ar`, `speak_respond` and every `dialogue`); the denominator excludes `intro_card`, `grammar_tip` and `tip_card`; a `story` lesson is exempt.
- `say_he_to_ar` (ADR 0017, ADR 0019, an error): at least 1 in `l2`, at least 2 in every later non-story lesson, about a third recalling earlier units; every word of the target taught in an earlier lesson or by an `intro_card` at least 3 exercises before.
- Pick before recall (Ben, 2026-11-27, an error): a new item of the lesson is typed or said from memory (`type_ar`, `type_translit`, `listen_type`, `say_he_to_ar`, a dialogue `say` line) only after an exercise where the learner picks it (`listen_select`, `read_select`, `translate_select`, `what_would_you_say`, `fill_gap`, `match_pairs`, `tile_build_he`, `tile_build`, a dialogue `select` / `tile_build` line). Order each batch as intro cards, then a pick (a `match_pairs` covers up to 5 items), then typing.
- Dialogues from `l3` (ADR 0021): a learner `speak` line made only of earlier items becomes `userTask: say` with `hintHe` in direct speech ("אני רוצה קפה", never "אמרו ש...") and optional `alsoAccept`; at most half of a dialogue's learner lines, at most two; never in a checkpoint or story. Every learner turn has `hintHe` (error); a `select` line's right option is its `text` (error).
- A text a character says outside a dialogue or story (a `speak_respond` question, a `listen_*` sentence) carries `speaker: <character id | m | f>` (ADR 0015 §1b). From u27, `unit.yaml` has `characterVoices: true` (ADR 0015 §1a).
- `type_ar` / `listen_type` need `answersTranslit` (Hebrew letters) unless an answer is exactly the Arabic of a lexicon item (validator error otherwise). `fill_gap` needs a non-empty `meaningHe`, and so does a `listen_type` whose `audio` is a text (shown after the check). A tile distractor equal to a word of the answer is an error.
- Hebrew copy: `{ar:…}` for Arabic, `{b:…}` for emphasis, `{masc|fem}` for gender (never `תוכל/י`, never « »). Every Arabic text has a `heTranslit` with Hebrew letters.
- A `dialogue` has **at most two unique speakers** (typically `user` + one character). Do not add a third talking person.
- A `story` exercise (only in a story lesson) has `titleHe`, `sceneHe` and 8–12 `lines`: exactly two characters besides `narrator` (at most 3 narrator lines), each line an `ArText` (no `byGender`) with 1–3 `phrases` `{ar, he}` whose `ar` values joined by one space equal `text.ar`, and 2–4 line `check`s (`meaning`, `reply` or `build`; at least 2 not `build`). Field-by-field description: `delegation/unit-pack/FORMAT.md` §5; rules: ADR 0014 §1.
- Distractors: same part of speech, already-learned, never a correct synonym, never a gender-variant of the answer.
- Gendered addressee text → use `byGender` with both `m` and `f`.
- A word a released unit is missing goes into a NEW catch-up lesson of that unit (`l7`, `l8`, … listed last in `unit.lessons`), never into an existing lesson (ADR 0023; FORMAT.md §4).
- Audio: lexicon items carry `audio: []`; never write `AudioRef` entries by hand. Clips come afterwards from ElevenLabs only (ADR 0015 §5b: no Azure clip, ever): `pnpm tts:manifest`, then the flow in `tools/tts-eleven/README.md` up to Ben's listening page. New lines are silent, and `node --test tools/tts-eleven` fails, until Ben picks a take.
- `importance` (1 = everyday core … 5 = rare) on every new lexicon item; without it the validator warns.
- `reviewStatus: draft` on everything you write.

## Acceptance
- [ ] `pnpm validate-content` reports 0 errors (and the warnings for this unit were read); `pnpm build-content` passes (strict schema).
- [ ] The audio of every new or changed line waits for Ben's ElevenLabs picks (listed in the PR); no Azure clip was made.
- [ ] Exercise mix matches the lesson plan in the unit spec.
