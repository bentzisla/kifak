# ADR 0030 · A form from the teacher's notes is native-approved

- Status: **accepted** (Ben, 2026-11-14, project thread "Compare Duolingo's Italian B2 course to Kifak": "לגבי חומר שמדובר ערבית עבר עליו - כמובן שחובה לסמן את כל מה שמגיע מהמורה דוברת הערבית כחומר שאושר ע"י דובר ערבית ילידי"); §5 amended 2026-12-02 (Ben, on her notebook update of that day: "כל מילה שתיכנס במקומה הנכון בקורס. אינני מבין איך יש שם כל כך הרבה מילים שהאפליקציה לא תכננה בכלל ללמד?").
- Amends: [ADR 0024](0024-work-without-a-native-reviewer.md) §2 ("nothing becomes `native_approved`") and CLAUDE.md hard rule 5, for the one source this ADR names.
- ADR 0016: serves goal 2 (an honest picture: the course says which of its Arabic a native speaker stands behind).

## Context

ADR 0024 recorded that 0 of the lexicon's items were native-approved, although some of the course's forms come straight from Ben's teacher, a native speaker of the course's dialect ([first pass](../curriculum/audit/native-teacher-2026-10-23.md), [second pass](../curriculum/audit/native-teacher-2026-11-03.md)). Her lesson notebook is the one human native source the full scan identified (SRC-03). The comparison report of 2026-11-14 named the missing native review as the course's largest quality risk.

## Decision

1. **What counts.** A lexicon item is `reviewStatus: native_approved`, `reviewedBy: teacher-galilee`, when its taught Arabic (`text.ar`) is a form the teacher wrote or said and the notes in `docs/curriculum/audit/native-teacher-*.md` record it: a form taken from her, or a course form she confirmed. The record is the evidence; a form "she would probably say" does not count.
2. **What the mark covers.** The Arabic form and its meaning. It does not cover the Hebrew transliteration, the clip (ADR 0015: Ben's ear, and a native's for the accent), the item's `hearAlso` and `acceptedVariants`, or the sentences that use the item.
3. **One speaker, one region.** She speaks Galilee Arabic. The mark says a native speaker uses this form, not that it is the only or the most common one; `docs/curriculum/sources.md`'s rule stands (replacing a taught form across the course needs a second source), and the questions about which of her forms are Galilean only stay in the backlog (P3).
4. **Who sets it.** A session sets the mark only by matching an item against the notes and listing it in `docs/curriculum/native-approved.md` (item, form, the note that supports it). The validator warns on `native_approved` without `reviewedBy`, as before. Everything else stays `draft`: a model's opinion, the "three reviewers" files (D14) and a form derived from one of her rules by a model are not her word.
5. **New notes.** When Ben brings new notes from her (a lesson, an answer to the teacher sheet, a listening session), the session that reads them records them under `docs/curriculum/audit/` and marks the items they support in the same PR.
   **Every new word gets its place in the same PR** (amended 2026-12-02). Each word or phrase of the notes that no unit teaches goes into the unit whose topic it belongs to, even a unit already written: a row in `content/reference/level-vocab.yaml` with `catchUp` for a released unit (a catch-up lesson there teaches it, ADR 0023) or `plan` for a unit not on `main` yet (its branch teaches it, or moves it on purpose, before it merges; ADR 0022). Another form of a word the course teaches goes on that item as `hearAlso`, and as `acceptedVariants` where a learner may answer with it. A name, a grammar term, an exercise heading or a form the course already accepts by rule (G3–G5 of [the second pass](../curriculum/audit/native-teacher-2026-11-03.md)) gets nothing, and the record says why. The record lists every word and where it went, and the PR tells the threads that own those units. Before this rule a pass could record a new word without placing it: on 2026-12-02, 108 of her words had no place in any unit ([third pass](../curriculum/audit/native-teacher-2026-12-02.md) §5 placed them).
6. **Changing an approved item.** An approved item's `text.ar` is not edited without her word or Ben's decision; an edit returns it to `draft`.

## Consequences

- The course can state how much of its lexicon a native speaker stands behind, and the number grows with every lesson Ben has with her.
- The first pass over the two notes files marks the items they name ([native-approved.md](../curriculum/native-approved.md)). Her whole notebook holds more of the course's words than the two notes files record; matching it word by word needs the notebook itself (open item I51; done 2026-11-28, [record](../curriculum/audit/native-teacher-notebook-2026-11-28.md): 93 more items).
- ADR 0024's other rules stand: no taught form changes on a model's opinion, fixes reuse taught Arabic, native questions go to the backlog.
