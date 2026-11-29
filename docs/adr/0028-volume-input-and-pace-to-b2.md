# ADR 0028 · Volume, long input and honest pace on the way to B2; talking to speakers from the first lessons

- Status: **accepted** (Ben, 2026-11-14, project thread "Compare Duolingo's Italian B2 course to Kifak": "מקבל את כל ההמלצות", and the same day: "אני מעוניין שממש בשיעורים הראשונים ילמדו משפטים שיעזרו ללומד ערבית חדש to engage עם דוברי ערבית").
- Amends: [ADR 0006](0006-full-syllabus-to-c2.md) (the size and shape of Sections 5–7 in docs/07), [ADR 0014](0014-story-player.md) (a story may be longer and have more speakers from Section 5, once its kind is specified, §2), [docs/00-vision.md](../00-vision.md) §1 (the outcome milestones name their pace), [docs/04-curriculum.md](../04-curriculum.md) §5 (U01–U02 gain the phrases of §6).
- Builds on: the comparison with Duolingo's Italian course to B2 of 2026-11-14 ([report](https://claude.ai/artifact/DMd8G9A294WYgiuddnDMX5)); [ADR 0027](0027-cefr-levels-two-markers.md) (levels and the proven marker); the pedagogy audit of 2026-10-25 (PED-04, PED-05, PED-14).
- ADR 0016: serves goal 1 (practice that builds the skill: understanding real speech, building a new sentence) and goal 2 (an honest picture of what the learner can do and how long the rest takes).

## Context

The report compared the course with Duolingo's Italian course, extended to B2 in April 2026. Three findings concern this course:

1. **Volume.** Reaching B2 takes on the order of 500–600 guided hours (Cambridge), two thirds of them after A2. Duolingo's course puts 900 of its 1,030 units in B1–B2 (about 435 hours of lessons by count). This course's plan gives Sections 5–7 180 lessons, about 15 hours, against the 420 hours docs/07 §7 itself assigns to that stage; the whole planned path to B2 is about 33 hours of lessons against 620.
2. **Kind of practice.** Duolingo's weakness is production: in its own study a third to a half of the learners who finished its A2 content did not speak at A2. This course has the opposite profile (33% of graded exercises are spoken), but its production is mostly recall of whole memorised sentences (PED-05), and its listening is short: 166 of 192 `listen_select` prompts are one to three words (PED-04), and a story is 8–12 lines.
3. **Pace.** The vision promises free everyday conversation with past and future by month 3. That is about A2, which docs/07 puts at 125 total hours; three months at 15 minutes a day are about 23. Duolingo itself tells its learners that 5 minutes a day is not enough.

Ben's limit on all of it: he cannot listen to large amounts of new audio (ADR 0015 makes his ear the gate for every clip). [ADR 0031](0031-audio-review-at-scale.md) decides how new material gets past that (he hears the risky clips and half of the rest); until its tooling exists, the work below is built from lines that already have a clip.

## Decision

### 1. B1 and B2 are most of the course

Sections 5–7 are planned as the larger part of the path, not as three more sections of the same size. A unit of Sections 5–7 has three kinds of lesson:

- **Core lessons** (6, as docs/07 has them): new items, ≤ 7 a lesson, the unit's grammar point.
- **Input lessons** (§2): long listening and stories, no new items.
- **Build lessons** (§3): new sentences from taught parts, no new items.

The target is at least as many input and build lessons as core lessons in every unit from U34 (so ≥ 12 lessons a unit, and about 360 lessons in Sections 5–7 instead of 180). docs/07 §7 carries the numbers. The app still does not claim to supply the hours of a level by itself: the level map keeps saying that a real level needs conversation outside the app (ADR 0027 §4), and §6 is there to start that conversation early.

Before U34 is written, the B1 word list (ADR 0022 §4, open item I44) is written, so the B1 material can be proven (ADR 0027 §2).

### 2. Long input from Section 5

From Section 5 a story may run 20–40 lines with more than two speakers, and a listening exercise may be a monologue or a dialogue of several sentences heard without its text. This needs a change to the `story` kind or a new kind (schema, player, validator); its ADR specifies it before U34 ([ADR 0032](0032-long-input.md): the `story` kind, longer, and `listen: true`). Until then, and wherever possible after, long input is assembled from lines that already have a clip.

In Sections 1–4, listening exercises move toward whole sentences inside the kinds that exist: a new or rewritten `listen_select` or `listen_type` prompt is a sentence, not a word, unless the lesson is teaching that word's sound.

From U35 (Ben, 2026-11-29, for the units written after it): every `listen_select` and `listen_type` prompt is a sentence of at least four words, also in the lesson that introduces its word; the word alone is heard on its intro card. A minimal-pair drill is the one exception, and the validator warns on it like any other.

### 3. Building, not only recalling

Every unit, in every section, asks the learner for sentences the course never showed whole: a taught frame with a taught word in its slot, a taught sentence in another person, tense or negation the learner already has. `say_he_to_ar`, `tile_build` and `type_ar` carry them. From the units written after this ADR, at least a third of a lesson's `say_he_to_ar` exercises are such new combinations (the validator counts a target that is not the text of any earlier line as one). Released units get them through the review and catch-up work, not by rewriting lessons.

### 4. Honest pace

- docs/00 §1's milestones name the pace they assume (15 minutes a day in the app and conversation outside it) and say what the material covers at each point; months 12 and 24 are added for B1 and B2.
- Where the learner picks a daily goal, the app says what each goal means in time to the next level, recommends 15 minutes, and says that 5 minutes keeps a habit but moves slowly.
- The app measures how long a lesson really takes (on the device; [ADR 0029](0029-first-party-usage-analytics.md)) and uses the learner's own figure, not the fixed 5 minutes, for the time left to a level.

### 5. The proven marker goes on

The proven marker (ADR 0027 §2) is the course's answer to a score that only counts finished lessons. It is extended, in this order: the B1 list (§1); a speaking part, so that a level is proven by words said aloud from memory and by its section checkpoint, not only by words answered (built: ADR 0027 §2a).

### 6. Phrases for talking to Arabic speakers, in the first lessons

The learner should be able to walk up to an Arabic speaker in the first week and say that they are learning. U01 and U02 teach, as chunks with no grammar: "I am learning Arabic", "I speak a little Arabic", "speak slowly", "once more", "I didn't understand", "how do you say ___ in Arabic?", and an invitation to talk in Arabic. They are the forms the course already teaches later (u08, u12, u15), moved or repeated earlier, so their clips are reused and no taught form changes (ADR 0024 §4). The first lessons also tell the learner, in Hebrew, to use them with real speakers that week.

### 7. What is not copied

No energy, hearts or limits (ADR 0001 §3); an update never marks unseen material as learned: new material in a released unit arrives as catch-up lessons (ADR 0023).

## Consequences

- Sections 5–7 roughly double in lessons. Most of the added lessons carry no new items, so the lexicon targets of docs/07 §7 stand.
- The amount of new audio is the limit on how fast this is written (ADR 0031).
- The vision's month-3 promise is weaker and truer. The level map and the store listing should not promise more than the milestones.
- `say_he_to_ar` on a new combination needs a clip for its answer, or is shown without one (ADR 0031 §4).
- The work is tracked in [the plan](../plans/2026-11-duolingo-comparison.md) and open items I45–I54.
