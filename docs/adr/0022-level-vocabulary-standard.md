# ADR 0022 · Level vocabulary standard: a learner at a level knows that level's words

- Status: **accepted** (2026-10-24, Ben: "when a learner reaches a level in the course they should be able to speak at that level, that is, know all the words of that level"). The gaps already in Units 1–29 are closed by catch-up lessons ([ADR 0023](0023-catch-up-lessons.md)); the draft word list waits for a native teacher's check (K36).
- Amends: [docs/07-syllabus.md](../07-syllabus.md) §5 (each section's units must teach the words this list plans for them) and [docs/05-content-schema.md](../05-content-schema.md) §3 (one more validator rule). **Not** amended: ≤ 7 new items per lesson, the lexicon as the only registry of learnable items, `reviewStatus: draft` until a native reviewer approves.
- Amended by: [ADR 0027](0027-cefr-levels-two-markers.md), [ADR 0034](0034-conversation-first-order.md), [ADR 0035](0035-speaking-path-and-extension-words.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).

## Context

The syllabus (docs/07 §5) was planned by topics and sentence frames, and no one checked it against a list of the words each level needs. A sweep on 2026-10-24 compared about 440 basic A1–A2 words of spoken Levantine (function words, numbers, time, people, places, things, food, the body, colours, adjectives, verbs) with the lexicon of Units 1–29:

- Words a learner meets in the first weeks of any course are missing entirely: هدول / هداك / هديك ("these, that"), حدا ("someone"), كل as a word ("every"), دايماً ("always"), شهر ("month"), دقيقة ("minute"), صاحب ("friend"), زلمة ("man"), مدينة ("city"), جامعة ("university"), كتاب ("book"), اشترى ("buy"), أخد ("take"), ساكن ("live", planned for U02 but never taught), the tens 30–90 and ألف ("thousand").
- The syllabus itself places A1–A2 words in B1 sections: the seasons, the weather, the hotel and the suitcase come in U42.
- Of 167 A1 words, 46 reach a learner only after Section 2 (27 taught late, 19 not taught at all). Of 270 A2 words, 159 reach a learner only after Section 3 (26 taught late, 133 not taught at all). Profile's level card still tells a learner who finished Section 3 that they are at A2.

## Decision

### 1. One list of level words, in the repo

`content/reference/level-vocab.yaml` lists the words of each level, one line each: `level`, `ar` (the taught form), `he` and either

- `items`: the lexicon items that teach the word, or
- `plan`: the unit that will teach it, with `late: true` when that unit is after the level's last unit and `belongs` naming the unit it should have been in, or
- `catchUp`: the released unit it belongs to, whose catch-up lesson will teach it ([ADR 0023](0023-catch-up-lessons.md)).

The list is reference data for authors and reviewers. A learner never sees it, and its Arabic reaches a learner only through lexicon items written and checked as every item is.

### 2. Each level has a deadline

The section that completes each level (`levels` in the file): A1 U09–U16, A2 U17–U24, B1 U33–U42, B1+ U43–U52, B2 U53–U62, C1 U63–U72, C2 U73–U82. Section 1 ("Pre-A1 → A1", about 180 items) is survival Arabic; A1's word list is complete at the end of Section 2. Section 4 ("A2 → B1") is a bridge and completes no level.

### 3. The validator holds the course to it

`tools/validate-content` (errors unless noted):

1. Every word gives exactly one of `items` (every id exists), `plan` or `catchUp` (a unit that exists).
2. A planned unit must not exist yet. Writing that unit means teaching the word there and replacing `plan` with `items`, or moving `plan` on purpose.
3. A plan after the level's last unit needs `late: true`; `late` on a plan within the level is an error.
4. Once a unit of a level's section exists, the level has words in the list (B1's list before U33 is written).
5. Warnings: per level, how many words reach a learner after its last unit (taught late or planned late), and how many wait for a catch-up lesson.

### 4. The authoring process

- Before a section is written, its level's list is drafted and a native teacher checks it.
- A unit designer starts from the words planned for the unit (`plan: uNN`) next to the syllabus row, and teaches them within the existing limits (≤ 7 new items per lesson).
- Whoever finds a missing word adds it with a `plan`, never leaves it unrecorded.

## Consequences

- No unit can be written without the words planned for it, and no gap can stay silent: every missing word has a unit and, when it is late, says so.
- The 152 missing words of 2026-10-24, and 111 more an independent blind list found the same day, go into new lessons of the released units they belong to (`catchUp`), with a catch-up card for learners already past them ([ADR 0023](0023-catch-up-lessons.md)).
- The list is only as good as its review: it is a draft until the teacher has checked it (K36), and B1 and higher lists are still to be written.
