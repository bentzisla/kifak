# Review Checklist (content, reviewed by the most capable model at maximum effort: ADR 0033)

> Checked against the code on 2026-10-26 (validator, unit-pack importer, schema). The authoring rules in full: `delegation/unit-pack/FORMAT.md`.

## Linguistic (blocking)
- [ ] No MSA vocabulary, markers, or endings outside `msaContrast` (04 §3). Watch especially: ماذا، لماذا، أين، أريد، ليس، سوف، هذا، الذي، جيد، الآن، نحن.
- [ ] No other dialects leaking in: Egyptian (ازيك، عايز، دلوقتي، ـش negation), Gulf (شلونك، أبي/أبغى، وايد), Syrian-specific where Palestinian differs (هلّق is shared and OK).
- [ ] Spelling matches lexicon; shadda present; transliteration follows 04 §4 and default pronunciation (ق=א).
- [ ] Gender: addressee forms correct (كيفَك/كيفِك, بدّك/بدِّك, إنتَ/إنتِ); `byGender` present where needed.
- [ ] Translations are natural Hebrew, not literal ("الحمد لله" ≠ "השבח לאל" in a "how are you" answer → "ברוך השם / בסדר תודה").
- [ ] Register: everyday, friendly; nothing offensive, religious content only as normal social formulae.

## Pedagogical (blocking)
- [ ] Nothing tested before introduced; ≤ 7 new items per lesson.
- [ ] Pick before recall (an error): in its lesson, a new item is picked (choice, match, tiles) before it is typed or said from memory.
- [ ] Production ≥ 50% from L2 (not applied to a `story` lesson); ends with speaking.
- [ ] Recall: `say_he_to_ar` ≥ 1 in l2 and ≥ 2 later (about a third on earlier units); dialogues from l3 have `say` lines (at most half of the learner lines, `hintHe` in direct speech, `alsoAccept` where Hebrew allows several answers).
- [ ] Typing exercises (`type_ar`, `listen_type`) can be answered in transliteration mode for a male and a female learner (`answersTranslit`, or the answer is a lexicon item).
- [ ] Distractors plausible but unambiguous.
- [ ] Dialogue sounds like a real interaction, not a textbook; each learner turn's `hintHe` is the line's meaning in direct speech ("תודה רבה, כרים!", not "{הודה|הודי} לכרים"), with `{m|f}` where the Hebrew differs.
- [ ] A text a character says outside a dialogue has `speaker`, so it plays in that character's voice; from u27 `characterVoices: true`.
- [ ] Missing words of a released unit went into a new catch-up lesson (`l7`, …), not into an existing one.
- [ ] A `story` (ADR 0014): two characters talking to each other (not to the learner), a small goal, something in the way, an ending; lines the learner could say; narration only sets the scene; each `meaning`/`reply` check has exactly one right answer and no other option is also true of the story.

## Technical (blocking)
- [ ] `node tools/validate-content/index.mjs content` reports 0 errors and its warnings for the unit were read (an unknown-stem warning usually means an unlisted word, a heTranslit mismatch a spelling the TTS will read wrongly); `pnpm check` passes.
- [ ] Hebrew copy uses `{ar:…}`, `{b:…}`, `{masc|fem}`; no `תוכל/י`, no « ».
- [ ] Output only in allowed paths.
- [ ] No Azure clip was generated: new or changed lines wait for ElevenLabs takes Ben picks (ADR 0015 §5b; `node --test tools/tts-eleven` stays red until then).

## Verdict
`approve` | `fix: <list>` | `escalate-to-T1: <reason>` (dialect choice, constitution conflict, schema change needed)
