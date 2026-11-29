# ADR 0006 · Full syllabus to C2, Hebrew bridge, and a three-tier content pipeline with Cursor subagents

- Status: **accepted** (Ben, 2026-10-02)
- Amended by: [ADR 0027](0027-cefr-levels-two-markers.md), [ADR 0028](0028-volume-input-and-pace-to-b2.md), [ADR 0033](0033-content-by-the-most-capable-model.md), [ADR 0034](0034-conversation-first-order.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Builds on: ADR 0002 (stories with karaoke stay cut), ADR 0005 (level map Pre-A1 → B2)
- Amends: `docs/04-curriculum.md` §5 (Sections 5+), `docs/06-roadmap.md` "Later" row

## Context
`docs/04-curriculum.md` §5 defines the course in detail only up to B1 (U01–U32), with Section 5 left as "free play" (AI conversations, long stories). The product goal is a learner who reaches the highest level of **spoken Palestinian Arabic** from Hebrew, as fast as possible. Producing that much content needs a repeatable pipeline in which expensive models make few decisions and cheap models do the volume (`delegation/README.md`).

## Decision
1. **`docs/07-syllabus.md` is the scope & sequence from Pre-A1 to C2**: Sections 0–9, units U00–U82, plus parallel tracks (reading, pronunciation, culture, professional). For U01–U32 it keeps the ids, titles, frames and grammar points of 04 §5 and only adds sub-topics, the Hebrew bridge and content per unit. U33–U82 are new. 04 §5 stays the authority for U01–U32 if the two ever differ; 07 is the authority for U33+.
2. **Hebrew bridge is a required part of every unit spec** (07 §2): cognates through sound correspondences, false friends, grammar parallels (binyanim ↔ awzān, construct state ↔ iḍāfa, participles ↔ beinoni). It is delivered with existing kinds (`tip_card`, `explainHe`, `intro_card` notes); no new exercise kind.
3. **Sections 5–9 use 6 lessons per unit** (L6 = story / long listening). All 04 §1 rules stay: ≤ 7 new items per lesson, 12–16 exercises, ≥ 50% production from L2.
4. **Stories in v1 are authored with existing kinds**: a narrated `dialogue` (narrator = a character, no user turns or one retell turn) followed by comprehension `listen_select` / `read_select` / `tile_build`. The dedicated `story` kind with karaoke sync and glossed unknown words stays cut (ADR 0002) and needs its own ADR; until then all story Arabic must be in the lexicon. Audio for every line comes from the existing Azure TTS pipeline (`tools/tts-azure`), which reads `heTranslit`.
5. **MSA stays out.** C1–C2 units on register teach *educated spoken Palestinian*, not MSA. Recognising MSA that Palestinians switch into (news, speeches) is receptive only and uses `msaContrast` cards; it is never a required answer.
6. **Content pipeline with Cursor subagents** (`.cursor/agents/`):
   - `unit-designer` (Sonnet-class, T2): one unit row of 07 → `docs/curriculum/uNN.md` (sub-topics, items, sentence bank, dialogue, story, audio notes, open questions).
   - `pack-formatter` (Flash-class, T3): approved spec → `delegation/unit-pack/out/uNN.pack.yaml`, import, validate. Invents no Arabic.
   - `content-reviewer` (Sonnet-class, read-only): spec + pack against `delegation/templates/review-checklist.md` → verdict.
   Opus-class (T1) keeps 07, this ADR and spot-checks. Native review and `native_approved` stay human-only.

## Consequences
- `content/course.yaml` gains sections 5–9 and units u33–u82 as "coming soon" entries (the level map in ADR 0005 shows them); the level map scale may extend to C2 later via the app, not this ADR.
- A future ADR is needed for: the `story` kind with glosses (receptive vocabulary beyond the lexicon), long-audio listening (podcast-style clips), AI conversations.
- Sensitive-topic units (U75) and the Hebrew-in-Arabic code-switching unit (U66) need a native reviewer **and** a human editorial review before release.
