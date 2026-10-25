# ADR 0021 · Dialogue recall lines: the learner's turn shows only the Hebrew meaning

- Status: **accepted** (2026-10-23, Ben). Closes open item P6, the follow-up ADR 0017 decision 6 promised. Ben rejected postponing it (2026-10-23) and asked for the ADR and the build now. **Built 2026-10-23:** schema 6 (the version was already 5 for `Unit.characterVoices`, so §6's "4 → 5" became 5 → 6), the player's say bubble, 41 lines converted (at most two per dialogue, see §5); 12 more on 2026-10-23 in u02.l5, u25.l3 and u26–u29 (53 in all; only u01, which keeps its read-aloud lines, still has an eligible lesson without one).
- Amends, once accepted: [docs/05-content-schema.md](../05-content-schema.md) §2 (`DialogueLine.userTask` gains `"say"`) and §3 (its validator rules); [ADR 0014](0014-story-player.md) only in that a dialogue may now hide a learner line. **Not** amended: ADR 0017's grading of `say_he_to_ar` (reused as it is), ADR 0004 (the device recognizer), ADR 0003 §2 ("I said it right" always remains), ≤ 7 new items per lesson, the 2-speaker cap of a dialogue.

## Context

A `dialogue` (docs/05 §2) is a short conversation between the learner and one character. Today every learner `speak` line shows its Arabic, its transliteration and its meaning, and the learner reads it aloud: 121 such lines in the course. That is repetition. In a real conversation nobody shows the learner the Arabic: the other person says something, the learner knows in Hebrew what they want to answer, and must find the Arabic in memory. ADR 0017 added that act, recall into speech, as an exercise of its own (`say_he_to_ar`), with no conversation around it. A dialogue line that hides its Arabic puts the same act inside a conversation, where the partner's line before it gives the context a learner has in real life.

Every learner line already carries `hintHe`, the Hebrew instruction for the turn ("מה עונים?", "{שאל|שאלי} אותו מאיפה הוא"). For recall it must be the meaning itself, as a `say_he_to_ar` `promptHe` is.

## Decision

### 1. A `say` user task

```ts
interface DialogueLine {
  …
  userTask?: "speak" | "select" | "tile_build" | "say";
  hintHe?: string; // for "say": required, the Hebrew meaning of the line in direct speech ({m|f}, {ar:…}, {b:…} allowed)
  alsoAccept?: ArText[]; // "say" only: other correct ways to say it, scored like `text`, never shown first
}
```

- `text` stays the model answer: shown after the attempt, played and scored, `byGender` resolved by the learner's gender as for `speak`.
- Accepted answers are those of `say_he_to_ar` (ADR 0017 §1): `text`, `alsoAccept`, and the `acceptedVariants` of every lexicon item whose Arabic equals one of them.

### 2. The player

Inside the dialogue's chat (1.9.56) the learner's pending bubble shows `hintHe` large under "איך אומרים בערבית?", and nothing else: no Arabic, no transliteration, no clip. The rest is `say_he_to_ar`'s flow (ADR 0017 §2), in the bubble:

1. **Attempt:** the mic button and "לא {יודע|יודעת}". No recognizer phrase hints (ADR 0017 decision 7).
2. **Reveal** after any attempt: the bubble fills with the Arabic and its transliteration (by the learner's setting), the clip plays once; after a miss, "אמרתי נכון" / "המשך" and the ungraded "לנסות שוב" (ADR 0017 §2 step 4). Then "הבא" moves the conversation on, as on every learner line.
3. **Record & compare** and **no microphone** as ADR 0017 §2 steps 5–6.
4. **Speaking off** ("לא {יכול|יכולה} לדבר עכשיו", or the pref): the line is typed instead, with the same Hebrew and answers (Arabic or transliteration, as `type_ar`), in the bubble. This is ADR 0017 decision 4 applied to the line: recall stays, only the channel changes. (A `speak` line with speaking off is skipped, as today.)
5. **Hints** (ADR 0020 §5): a tap on a word of `hintHe` opens its Arabic as an offered hint, and the items it showed grade `hard` (`hintedItems`), as in `say_he_to_ar`.

### 3. Grading

Each `say` line is graded as a `say_he_to_ar` answer (ADR 0017 §3, ADR 0019 §3): a recognizer pass grades the line's items `good` (recall evidence); "אמרתי נכון" after the reveal grades them `hard`; a miss, "לא יודע/ת" or a wrong typed answer grades them `again` (constituents by the transcript or typing diff, as ADR 0008 §1 and D2 of 2026-10-23); a hinted item `hard`. The dialogue stays one exercise with one result per user line (docs/05 §2): a wrong `say` line makes the dialogue wrong. ~~It re-queues it at the end of the lesson, where the `say` lines are hidden again.~~ **Amended 2026-10-23 (Ben):** a missed `say` line does not re-queue the dialogue (replaying the whole conversation was "long and exhausting"); the dialogue behaves like any other dialogue (no replay), and the missed line's items are graded `again`, so FSRS brings them back in warm-ups and reviews. The core `requeuesAfter` built for the re-queue was removed. Skill: `speaking` (typed: `writing`), a `self` answer at half weight. `say` counts as production.

### 4. Validator

- `hintHe` is required on a `say` line (**error**), non-empty, and does not start with "אמרו", "שאלו", "ענו" or "תגידו": it is the meaning in direct speech ("מאיפה אתה?", not "{שאל|שאלי} אותו מאיפה הוא"), because the learner says exactly that.
- **Nothing is recalled before it is taught** (**error**, ADR 0017 §5): every item the line's `text` and each `alsoAccept` are made of is introduced in an earlier lesson, or by an `intro_card` at least 3 exercises earlier in the same lesson.
- `text` with `byGender` and a `hintHe` without `{m|f}` markup: warning, as for `say_he_to_ar`.
- Allowed in `dialogue` exercises only: not authored in a checkpoint and not in a `story` lesson (ADR 0014's fixed list).
- **Amended 2026-10-25 (full scan PED-01, decision D6):** a checkpoint is a conversation from memory. `checkpointLesson` plays every learner `speak` turn that has a `hintHe` (all of them today) as a `say` line: the bubble shows the situation, the Arabic only after an attempt, and with speaking off the line is typed, so a speaking-off checkpoint is assessed instead of an unassessed pass. The YAML keeps `speak` (no schema change). The pre-screen rubric hides its `{ar:…}` spans, and the completion screen says how many answers came from memory and were checked (`CheckpointResult.fromMemory` of `assessedLines`).
- **Coverage (warning, not an error):** from `l3` on, a lesson whose dialogue has a learner `speak` line made only of earlier items has at least one `say` line.

### 5. Converting lines

The rule follows ADR 0017 §6:

- A learner `speak` line **stays** when it holds an item introduced in the same lesson (first exposure), and in `l1`–`l2`.
- From `l3` on, a learner `speak` line made only of earlier items **becomes** `say`, up to half of the learner lines of each dialogue (the conversation keeps lines the learner reads, so it does not turn into a test). `hintHe` is rewritten as the line's meaning in direct speech; `alsoAccept` is added where Hebrew allows more than one Arabic answer. The Arabic does not change, so its clips do not change (ADR 0015) and no native review is needed; Ben reads the new Hebrew.
- Story lessons (`l6`) are untouched.

### 6. Engine, schema version, release

- `packages/core`: the `say` line in `answers.ts` (`testedItems`, `simpleCorrectFor`, constituents), `session.ts` (evidence `recall`, typed when speaking is off), `finish.ts` (skill), `mistakes.ts`, `gate.ts`; `LINE_SKILL` / `LINE_EVIDENCE` gain `say`.
- A user task an older app cannot show: `CONTENT_SCHEMA_VERSION` (`tools/build-packs/src/packs.ts`) and `SUPPORTED_SCHEMA_VERSION` (`apps/mobile/src/data/packs/types.ts`) go from 4 to 5. An older app ignores the new packs and keeps the content it has.
- The Zod schema (`packages/content-schema`), the validator, the e2e harness (answers a `say` line with its Arabic) and the dialogue player (`apps/mobile/src/features/lesson`) change together.
- Rollout in one release: code, then the conversion of every unit u03–u25 by the content pipeline, then the web e2e over the converted lessons.

## Consequences

- Dialogues become the course's closest thing to a real conversation: the partner speaks, the learner answers from memory.
- First-try accuracy on dialogues drops; that is the retrieval the course exists for. (A missed line no longer re-queues the dialogue, §3 as amended 2026-10-23; its items come back through FSRS.) A dialogue with two `say` lines is the most a learner faces in one turn of the lesson.
- The recognizer's weakness on Hebrew-accented recall (ADR 0017, consequences) now also affects dialogues; "אמרתי נכון" keeps the learner moving.
- Content work: rewriting `hintHe` of the converted lines (roughly 40–60) as direct meaning.

## Considered and rejected

- **A flag on `speak` (`hideText`).** The same reason ADR 0017 rejected `hideTarget`: grading, validation and evidence differ.
- **Converting every eligible line.** A dialogue where the learner must recall every turn reads as an exam; half keeps it a conversation.
- **Allowing `say` in checkpoints now.** A checkpoint's open rubric already asks for free speech; adding a scored recall line there mixes two kinds of check. Reconsider after the rollout. (Reconsidered 2026-10-25: the checkpoint read its answers aloud, which checked reading, not speaking; see the §4 amendment.)
