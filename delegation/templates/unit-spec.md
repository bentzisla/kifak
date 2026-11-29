# Brief: Write Unit Spec `{{UNIT_ID}}` — "{{UNIT_TITLE_HE}}"

> Checked against the code on 2026-10-15 (validator, unit-pack importer, schema).

**Tier:** content: the most capable model available, at maximum effort (ADR 0033) · **Output:** `docs/curriculum/{{UNIT_ID}}.md` · **Language of the doc:** Hebrew prose, Arabic items, English field names.

## Read first (required)
- For an earlier unit you build on, its content YAML (`content/units/`, `content/lexicon/`) is the authority, not its spec in `docs/curriculum/`: each spec opens with a "התוכן הוא הסמכות" banner listing its known drift (R5, 2026-10-28).
- `docs/04-curriculum.md` — whole file. §2 dialect, §3 MSA Guard, §4 transliteration are binding.
- `docs/curriculum/u01.md` — the exemplar. Match its structure exactly.
- The previous unit specs in `docs/curriculum/` — items already taught (you may reuse, not re-introduce).
- Row for this unit in `docs/04-curriculum.md` §5 (U01–U32) or `docs/07-syllabus.md` §5 (U33 and later; 07 also has sub-topics and the Hebrew bridge for every unit) — frames and grammar point are fixed.

## Produce
Exactly the sections of the exemplar:
1. **Can-do goal** (one sentence, "אחרי היחידה {תוכל|תוכלי} …"; the YAML field `goalHe` rejects the slash form `תוכל/י`).
2. **Frames** (2–4) from §5, each with 3+ slot fillers.
3. **New items table** — 20–35 items (30–42 from Section 5), including every word `content/reference/level-vocab.yaml` plans for this unit (`plan: uNN`, ADR 0022; replace its `plan` with `items` when the unit is written, or move it on purpose): `id | kind | ar (with shadda) | heTranslit | he | notes`. ID format: `w.` word, `c.` chunk, `f.` frame, `g.` grammar; ASCII slug of the pronunciation.
4. **Recycled items** from earlier units (≥ 8).
5. **Grammar tip** (Hebrew, ≤ 40 words + 3 examples).
6. **MSA contrast cards** — only where a learner who studied MSA in school would plausibly produce the MSA form.
7. **"Hear also" variants** — only common regional variants.
8. **Culture card(s)** — 0–2.
9. **Lesson plan** — L1..L5 per §1 lesson structure (from U09 also L6, a `story` lesson with no new items: [`tip_card`], one `story`, one comprehension question, one `speak_respond`; ADR 0014 §2): new items per lesson (≤ 7), target exercise mix using only `enabledExerciseKinds` from `content/course.yaml`; 12–16 exercises per lesson (`real_life` 8–16; `intro_card` counts, `grammar_tip`/`tip_card` do not), production ≥ 50% from L2.
10. **Real-life dialogue** (L5) — 6–10 lines in Section 1 (the length per section is in `docs/07-syllabus.md` §4), **exactly two speakers** (the learner and one character from `docs/01-product-spec.md` §7). Other people may be mentioned in the third person, but they do not speak.
11. **Open questions for native reviewer** — every item you're not sure of.

## Acceptance
- [ ] No MSA blocklist forms (§3.1) or forbidden markers (§3.2) outside MSA-contrast cards.
- [ ] Every Arabic string has Hebrew transliteration per §4 with default-dialect pronunciation (ق=ʔ, ث=t, ج=ž…).
- [ ] Every new item is introduced in exactly one lesson; ≤ 7 per lesson.
- [ ] Dialogue uses only items from this or earlier units.
- [ ] Items you are unsure about are listed in "Open questions", not silently included.
