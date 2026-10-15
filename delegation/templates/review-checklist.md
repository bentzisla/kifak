# Review Checklist (T2 reviewing T3, T1 reviewing T2)

> Checked against the code on 2026-10-15 (validator, unit-pack importer, schema).

## Linguistic (blocking)
- [ ] No MSA vocabulary, markers, or endings outside `msaContrast` (04 §3). Watch especially: ماذا، لماذا، أين، أريد، ليس، سوف، هذا، الذي، جيد، الآن، نحن.
- [ ] No other dialects leaking in: Egyptian (ازيك، عايز، دلوقتي، ـش negation), Gulf (شلونك، أبي/أبغى، وايد), Syrian-specific where Palestinian differs (هلّق is shared and OK).
- [ ] Spelling matches lexicon; shadda present; transliteration follows 04 §4 and default pronunciation (ق=א).
- [ ] Gender: addressee forms correct (كيفَك/كيفِك, بدّك/بدِّك, إنتَ/إنتِ); `byGender` present where needed.
- [ ] Translations are natural Hebrew, not literal ("الحمد لله" ≠ "השבח לאל" in a "how are you" answer → "ברוך השם / בסדר תודה").
- [ ] Register: everyday, friendly; nothing offensive, religious content only as normal social formulae.

## Pedagogical (blocking)
- [ ] Nothing tested before introduced; ≤ 7 new items per lesson.
- [ ] Production ≥ 50% from L2 (not applied to a `story` lesson); ends with speaking.
- [ ] Typing exercises (`type_ar`, `listen_type`) can be answered in transliteration mode for a male and a female learner (`answersTranslit`, or the answer is a lexicon item).
- [ ] Distractors plausible but unambiguous.
- [ ] Dialogue sounds like a real interaction, not a textbook.
- [ ] A `story` (ADR 0014): two characters talking to each other (not to the learner), a small goal, something in the way, an ending; lines the learner could say; narration only sets the scene; each `meaning`/`reply` check has exactly one right answer and no other option is also true of the story.

## Technical (blocking)
- [ ] `node tools/validate-content/index.mjs content` reports 0 errors and its warnings for the unit were read (an unknown-stem warning usually means an unlisted word, a heTranslit mismatch a spelling the TTS will read wrongly); `pnpm check` passes.
- [ ] Hebrew copy uses `{ar:…}`, `{b:…}`, `{masc|fem}`; no `תוכל/י`, no « ».
- [ ] Output only in allowed paths.

## Verdict
`approve` | `fix: <list>` | `escalate-to-T1: <reason>` (dialect choice, constitution conflict, schema change needed)
