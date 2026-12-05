# ADR 0023 · Catch-up lessons: missing words go where they belong, and learners already past them get them as catch-up

- Status: **accepted** (2026-10-24, Ben). Closes open item D12 (ADR 0022's 152 missing A1–A2 words). Built without waiting for the teacher's check of the word list (K36), which Ben postponed.
- Amends: [ADR 0007](0007-accounts-backend-sync-friends.md) §3 only in that a step behind the frontier is no longer drawn as done; [ADR 0003](0003-typing-speech-guided-path.md)'s fixed path (Continue gains one gate, §4); Profile's level estimate (`packages/core/src/progress/level.ts`). **Not** amended: the event log, the step ids, the frontier rule, the content schema (no new field, no version bump), ≤ 7 new items per lesson.
- Amended by: [ADR 0027](0027-cefr-levels-two-markers.md), [ADR 0035](0035-speaking-path-and-extension-words.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).

## Context

ADR 0022 found 152 A1–A2 words the course does not teach, all belonging in released units (148 in Units 1–26, 4 in U28–U29). Units 1–26 introduce 765 lexicon items today (317 words, 335 chunks, 81 frames, 32 grammar items); the catch-up adds 148 entries, about 170 words, since some entries stand for several (the tens 40–90, the month names, pairs such as قوي / ضعيف). Teaching them only in U33–U42 makes a learner wait until B1 for words like هدول, حدا or شهر, and Profile calls that learner A2 meanwhile. Teaching them in the released units reaches only learners who have not got there yet, unless learners already past those units get them some other way.

The path already allows it. Progress is the set of completed step ids, and the learner's place is just after the furthest one (`derivePath`, ADR 0007 §3), so a lesson added to a unit behind the learner never moves them. `derivePath` returns those lessons as `newBefore` ("shown as new and never block"), but nothing reads it yet, and `stepStatus` draws every step behind the frontier as done, even one never played.

A learner's reviews, warm-ups and distractors use only items whose intro card they saw (`deriveIntroduced`), so an unplayed lesson's items never reach them until they play it.

## Decision

### 1. Missing words go into new lessons of the unit they belong to

Each word's `belongs` unit (ADR 0022) gets one or more new lessons with new ids (`u07.l7`, `u14.l8`, …), listed last in `unit.lessons`, before the checkpoint. The words are never added to an existing lesson: a learner who finished `u07.l2` would never see the new intro card, so the word would never reach them. A catch-up lesson is an ordinary lesson (`intro` or `frame` type, ≤ 7 new items, 12–16 exercises, ElevenLabs audio Ben picks) that uses only what its unit and earlier units teach, so it reads the same for a learner meeting it in place and for one coming back to it.

Until then the word is `catchUp: uNN` in `level-vocab.yaml` (its unit, which exists; the validator counts these words per level); once taught it becomes `items`.

### 2. A learner who has not reached it plays it in place

No change: the lesson is on the path where it belongs.

### 3. A learner past it gets it as catch-up

`newBefore` (the lessons behind the frontier that were never completed) is the catch-up list:

- The path draws them as new (a "חדש" mark, playable), never as done.
- Learn shows a card above Continue while the list holds a lesson that teaches words: "נוספו {n} שיעורי השלמה ליחידות שכבר עברת", the next one's unit and title, and one button that plays them in path order, one lesson per tap, like any lesson (XP, review cards, recap). The card can be closed for the day. It never blocks Continue. A lesson added behind the learner that teaches no words (the story lessons ADR 0013 added to U09–U24) is marked new on the path only (Ben, 2026-10-24: the card promises words). **Amended 2026-11-12 (Ben):** the card offers every catch-up lesson, story and grammar lessons that teach no words included, in path order; when none of the open ones teaches words its line says so ("סיפורים ושיעורי דקדוק קצרים שהוספנו, בלי מילים חדשות"). Once Ben's word catch-up lessons were done, the ten story and grammar lessons left behind (u09.l9, u13.l6, u15.l6, u16.l6–l7, u17.l6, u18.l6–l7, u20.l7) were marked new on the path only, Today said nothing, and he had to look for them unit by unit. The path's "לשיעור ההשלמה" button and the end-of-lesson offer follow the card; the level cap (§5) still counts only lessons that teach words (`openCatchUpLessons` and `wordCatchUpLessons` in `apps/mobile/src/data/store/catchUp.ts`).
- A finished unit that holds a catch-up lesson opens on the path, and Learn shows a floating "לשיעור ההשלמה" button while the first one is out of view, next to the "לשיעור הבא" button for the next step (Ben, 2026-10-24).
- The end of a catch-up lesson offers the next one ("לשיעור ההשלמה הבא", with "סיום" under it) while one is left (Ben, 2026-10-24: "סיום" went back to the path's next lesson).
- A test-out (ADR 0008 §6) that passed a unit completes its lessons, catch-up ones included once they exist; a test-out from before they existed leaves them in the list like any learner past them.

No content marks a lesson as catch-up: any lesson inserted behind a learner is one, which is why older apps parse the new packs as they are (they show such a lesson as done, as today).

**Amended 2026-11-30 (Ben, bug hunt of 2026-11-29):** a word added to an existing lesson that the learner already played is not a catch-up lesson either. No lesson teaches it again, and a review only picks words that have a card, so it was never taught (41 such words in Ben's u02–u12). Each review (Practice, and the review step on the path) now opens with up to 3 of them (`missedItems` in `packages/core/src/progress/catchUp.ts`, `withMissed` in `apps/mobile/src/data/store/buildReview.ts`): the intro card first, then their exercises, as ADR 0019 §4 re-teaches a word never introduced, and the review creates their cards. Replaying the whole lesson as a catch-up lesson was the other option; Ben chose the review, since most of these lessons gained one or two words.

### 4. Needed before use

A later lesson may use a catch-up word as known (U33 may say هدول). When the next step's lesson tests an item introduced only in an unplayed catch-up lesson, Continue first plays that catch-up lesson, with the caption "קודם שיעור השלמה קצר: {unit title}", as the section refresh gate does (ADR 0009 §3). So no exercise tests a word the learner never met, and the gate only appears when it is needed.

**Amended 2026-11-15 (Ben: "why doesn't Today make me do the catch-up lessons I need?"):** Continue plays every open catch-up lesson first, words or not: the one the next lesson needs if any, else the first in path order (`catchUpGateState` in `apps/mobile/src/data/store/catchUp.ts`). The hero shows the lesson's own name under "שיעור השלמה · יחידה N" and how many are left ("נשארו 10 שיעורי השלמה, ואז ממשיכים ביחידה 31"). The card of §3 is gone from Today, and with it "לא היום": the learner can still open any later lesson from the path, but Continue does not move on until the catch-up lessons are done.

### 5. The level waits for them

Profile's level estimate counts completed lessons through the section bands. While a catch-up lesson that teaches words, in a unit up to a level's last unit (ADR 0022: A1 U16, A2 U24), is unplayed, the estimate stays below that level ("A1 · השלמות פתוחות: 3"), however far the learner is. Friends see the same capped level. A lesson added behind the learner that teaches no words (the story lessons ADR 0013 added to U09–U24) is offered on the card like any catch-up lesson but never holds the level back.

**Amended 2026-11-09 (Ben's report on 1.10.25):** the cap holds the level back by **one level at most**. When the u01–u12 catch-up lessons shipped, a learner at B1 with six of them open was shown Pre-A1, which reads as a punishment for content the course added. The capped level is now never lower than one level below what the completed lessons reach (B1 shows the top of A2; `cappedCompletedLessons` in `packages/core/src/progress/catchUp.ts`). The level map's line on open catch-up lessons stays.

## Consequences

- Every learner ends up with the same words at each level, whichever version of the course they started on, and nobody's place on the path moves.
- Content: 263 words after an independent blind list added 111 to the first sweep's 152 (2026-10-24), so about 49 new lessons in 25 released units (u21 31 words, u12 27, u14 26, u10 17, u16, u20 and u24 16 each, the rest 1–13), each needing ElevenLabs takes. They can ship unit by unit, earliest unit first.
- App: the path's "new" mark, the Learn card, the Continue gate of §4 and the level cap of §5, all in core (`derivePath` already gives `newBefore`) with small UI changes. No schema version, no Worker change.
- A learner who ignores the card meets the gate of §4 only when a later lesson needs the word, and sees the level cap; nothing else changes for them.
