# ADR 0037 · Known words leave the 60-day rule, tier 1 at 0.93, a longer review while the queue is heavy

- Status: **accepted** (Ben, 2026-12-23, project thread "לצמצם את ערימת המילים לחזרה"). His ask: "הגעתי למצב שבו יש לי 500+ מילים מחכות לחזרה ... יש מילים שאני כנראה בוודאות יודע ולא אשכח לעולם, כמו صباح الخير ... מתי האפליקציה מגיעה לביטחון שאני יודע מילה ברמה כזו וכבר מפסיקה להקפיץ לי אותה לבד". On the [proposal](https://claude.ai/artifact/GX5F979ywSeN1Y74hPe8EU): "אני מקבל את כל ההצעות חוץ מכפתור 'קל לי', לא רוצה לסמוך על המשתמש במקרה הזה או להסתכן בלחיצה בטעות", then "בוא נשים בצד את העמודים החדשים. תכניס בינתיים את התיקונים למנגנון".
- Amends: [ADR 0009](0009-refresh-unseen-items.md) §1 (the 60-day rule no longer applies to a known card, §1 here); [ADR 0008](0008-retention-and-challenge.md) §2 (tier 1's target retention, §2 here; the size of a Practice review, §3 here); [ADR 0012](0012-mastery-aware-repetition.md) §1 (a mastered card that is known is not made due, and so not unmastered, by the 60-day rule). **Not** amended: the tier weights, priority picking, the warm-up size (ADR 0019 §2), review steps, the section refresh and its 20-lesson / 14-day thresholds, the mastered predicate's own thresholds.
- ADR 0016: serves goal 3 (practice without pressure: the queue holds what is fading, not what is known) and goal 2 (the count is closer to what the learner has really forgotten).

## Context

Ben had more than 500 items due. A year-long simulation with the real core functions (1,207 reviewable items of u01–u35, 6 new per lesson, recall with probability equal to the card's retrievability) found three causes:

1. **Pace against capacity.** Each new item needs about four reviews in its first two months. Three lessons a day (18 new items) ask for 50–70 reviews a day; a Practice review takes 15. With three lessons and one review a day the queue peaks at 373 on day 90; with two lessons and no Practice it reaches 908.
2. **A floor that never goes away.** The 60-day rule (ADR 0009 §1) brings every item back at least every 60 days for ever, also صباح الخير at a stability of 1,000 days and a retrievability of 99%: 1,207 / 60 = 20 reviews a day, growing with the course.
3. **Tier 1 at 0.95.** Its intervals were 3, 6, 15, 34 days against tier 3's 3, 14, 57, for the 183 words the lessons use most anyway.

Most due items are not forgotten: at their due date they are at 90–95%. On day 90 of the simulation only 24 of the 373 were below 80%. Showing that is part of the proposal, set aside for now with the new screens.

## Decision

1. **Known.** A card in the review state with a stability of at least 180 days (`KNOWN_MIN_STABILITY_DAYS`) and at least 5 graded days (`KNOWN_MIN_REPS`) is known (`isKnown`, `packages/core/src/srs/fsrs.ts`). The 60-day rule does not make it due: FSRS alone does, by then 2–4 months away and then half a year and more. It still meets the learner inside lesson sentences, and every grade there moves it. A lapse drops its stability to days, so it stops being known at once. Nothing is stored. صباح الخير, reviewed when due, becomes known at its 4th review, about two months after it was learned.
2. **Tier 1 at 0.93**, the same as tier 2 (`TARGET_RETENTION`); its weight stays 3, so it is still reviewed first. `SCHEDULE_VERSION` 4 rebuilds the cards from the event log once.
3. **A longer review while the queue is heavy.** While more than 100 items are due (`LONG_SESSION_MIN_DUE`), a Practice review takes up to 25 items and 25 exercises (`practiceSessionSize`) instead of 15. Review steps, the section refresh and extra practice keep 15.

In the simulation (three lessons and one review a day) 1–3 together lower the peak from 373 to 277 and the queue on day 365 from 29 to 1; with no Practice at all, 1 alone lowers day 365 from 757 to 188.

## Amendments

- *2026-12-29, Ben (project thread "לוודא שהחזרות לא מיותרות"): "וודא שהוא לא מחשיב משפט של שני מילים כ-3 דברים שדורשים חזרה".* **§4. A word inside a waiting chunk rides in it.** An item whose Arabic is inside another item's in every form it is shown in (كلّ and يوم inside كلّ يوم, ما في inside ما في ولا إشي; `itemsInside`, the matching constituent credit uses) is graded by every exercise on the bigger item. While both are due, the bigger one stands for both (`foldRiders`, `dueToReview`, `packages/core/src/practice/riders.ts`): the word is not counted in the due count, the review pressure or the size of a Practice review; it takes no place of its own in a Practice review, a review step, a section refresh or a warm-up; and the chunk takes the place of its most urgent member. A leech or an item never recalled yet keeps its own place (it is re-taught with its intro card), and two items with the same Arabic count once. Nothing is stored and no card changes: the word is graded by the chunk's exercise as before. In a simulation of the real course (u01–u35, three lessons and one review a day, 200 days) the chunk and its words are rarely due together, since the words are also graded in other sentences: 0–2 of about 100 due items with every answer right, 10–17 of about 450 with one answer in seven wrong. In the reviews, 146 of the 157 words that rode in a chunk were graded by it (all of them with every answer right; the rest were inside a chunk answered wrong, which grades no word the answer does not blame, decision D10).
- *2026-12-29, Ben, on the report of the same thread that after the end of the course nearly every item still waiting was brought back by the 60-day rule at 90% or more: "נראה לי אכן מיותר", "תקן, מזג והתקן".* **§5. Known from 90 days and 4 graded days** (`KNOWN_MIN_STABILITY_DAYS` 90, `KNOWN_MIN_REPS` 4; §1 had 180 and 5). In the simulation of §4 (every answer right) the cards the 60-day rule brought back on day 200 all had 3–4 graded days and a stability of 60–180 days or more; lowering only the stability to 60 days changed nothing, lowering only the graded days did most of it. With 90 and 4 the queue on day 180 falls from 89 to 12 and on day 190 from 60 to 3, and the mean retrievability of the reviewable cards on day 200 goes from 0.934 to 0.920; with one answer in seven wrong the queue on day 180 falls from 424 to 349 (155 to 93 of them by the 60-day rule) and the mean stays at 0.906–0.907. 4 graded days is the mastered card's minimum (ADR 0012), so a known card that is not due is also mastered; 3 was rejected: it let cards answered twice skip the rule, and 111 of them were known without being mastered, so the section refresh still took them. `SCHEDULE_VERSION` 5 rebuilds the cards once (a recognition `hard` moves a card only when it is due, and known cards are due less often).

## Considered and rejected

- **An "easy for me" button** after a correct answer (FSRS `easy`): Ben rejected it: the app should not rely on the learner's own claim, and a mis-tap would push a word out for months.
- **Never bringing a known word back** (only in lessons): FSRS already spaces it out by months; kept as a later option.

## Set aside

The honest count on Today's review card ("41 starting to fade, 471 more ready to strengthen") and the vocabulary screen with its stage drill-down, [mockups](https://claude.ai/artifact/GX5F979ywSeN1Y74hPe8EU) of 2026-12-23: Ben put them aside for now (`docs/open-items.md` D27).
