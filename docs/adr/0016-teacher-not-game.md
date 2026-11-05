# ADR 0016 · Teacher, not game: fun that teaches, nothing that only keeps you here

- Status: **accepted**, **revised 2026-10-17 and 2026-10-18**.
  - Principle (Ben, 2026-10-16): "Many people criticize [the big language apps] for being more a game than a language learning app … This app must thrive to be the best digital teacher possible. Anything that's just for the 'game' feel or to make a user stay in the app for the XP, or the long streak and not for really feeling progress should not be there."
  - Revision (Ben, 2026-10-17): "Don't remove anything the app already has. Only take into account additional features to help users learn, or at most you can modify an existing feature." The first accepted version (PR #100) removed XP, the streak and the celebrations from the learner's screens; that is **withdrawn**. Every feature the app has today stays (§3). The principle governs what is **added**, and how an existing feature may be **modified**.
  - Second revision (Ben, 2026-10-18): "I actually do want to add anything that would making the learning more fun and enjoyable, but without adding anything that is just there to make a user stay longer if it's not directly connected to making the app OBJECTIVELY BETTER as a language learning app." Fun and enjoyment are **welcome** when they make the learning better (§1 goal 4, §5); the blanket "not planned" for ADR 0002's game features is replaced by a case-by-case test (§5).
  - **Built** (§2–§4): Lesson Complete recap 1.9.17 (#126), Learn/Profile measures and practice calendar 1.9.18 (#127), unit milestone 1.9.20 (#132), your own voice 1.9.22 (#135); practice days on the friend profile already existed. The §5 candidates are [open-items.md](../open-items.md) I22.
- Amended by: [ADR 0020](0020-contextual-glosses-and-hints.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [00-vision.md](../00-vision.md) §3 (new principle 9) and §4 (the gamification line, the Yossi persona); [01-product-spec.md](../01-product-spec.md) §4 (the "later" game features); [ADR 0002](0002-v1-reliability-first.md)'s "later" game features, each decided by the §5 test. **Not** amended: [ADR 0001](0001-no-business-features.md), [ADR 0008](0008-retention-and-challenge.md) §5 (XP v2), [ADR 0010](0010-friend-day-chart-and-nudges.md) (friends' streak, XP and day chart).

## Context

The common criticism of the big gamified language apps is that it optimises for time in the app and streak length, not for what the learner can do. This app's goal ([00-vision.md](../00-vision.md) §1) is that a Hebrew speaker *speaks* Palestinian Arabic with the people around them, so new work goes where it makes the learner learn more, or see more honestly what they can do.

The engagement elements the app has today (1.9.11). **They all stay** (§3):

| Where | Element | Code |
|---|---|---|
| Lesson player | "Streak burst" celebration after 3, 5, 10 … correct answers in a row | `apps/mobile/src/features/lesson/components/StreakBurst.tsx`, `FeedbackSheet.tsx` |
| Lesson Complete | XP counting up with a star burst; "N days streak" with a flame; "longest run in this lesson: N correct in a row"; "N XP left to the daily goal" | `apps/mobile/src/features/complete/LessonCompleteScreen.tsx`, `Celebration.tsx`, `countUp.ts` |
| Learn tab | Daily goal ring in XP on the Continue card | `apps/mobile/src/features/learn/GoalRing.tsx`, `ContinuePath.tsx` |
| Profile | "XP per day" chart; stats "days in a row", "longest streak", "total XP", "XP today"; "N more days to the next streak milestone"; "N/goal XP today" | `apps/mobile/src/features/profile/ProfileScreen.tsx`, `ProgressHistory.tsx`, `ProgressSummary.tsx`, `streakMilestone.ts` |
| Settings | Daily goal in minutes, converted to XP (2 XP a minute) and adapted to recent XP | `packages/core/src/progress/xp.ts` (`XP_PER_GOAL_MINUTE`), `apps/mobile/src/data/store/helpers.ts` |
| Reminder | "A few minutes today keep the streak" | `apps/mobile/src/features/reminder/reminder.ts` |
| Friends | Streak and longest streak per friend; "total XP"; seven-day bars in XP | `apps/mobile/src/features/friends/copy.ts`, `display.ts`, `DayBars.tsx` |
| XP rules | +5 at 100% accuracy | `packages/core/src/progress/xp.ts` (`PERFECT_BONUS_XP`) |

What already measures learning but is shown little: the weekly learning report (items strengthened, core items at risk, accuracy against the 75–85% target band; `packages/core/src/progress/report.ts`, `LearningReportCard.tsx`), the level estimate (`packages/core/src/progress/level.ts`), mastery (`isMastered`, [ADR 0012](0012-mastery-aware-repetition.md)), the learned-words screen, and the per-unit "what you'll know by the end" goals.

## Decision

### 1. The principle (vision §3, principle 9)

**The app is a teacher, not a game, and a good teacher makes learning enjoyable.** Everything **added** to the app from now on (a feature, a screen element, a piece of copy) and every **modification** of an existing feature has to do at least one of these:

1. make the learner **practise in a way that builds the skill**: retrieval from memory, spaced review, speaking aloud, understanding real speech, getting a correction they can use;
2. show the learner **an honest picture of what they can now do, or what they are forgetting**, in terms of the language;
3. help them **come back to practise regularly** (spacing is learning), without pressure or guilt;
4. make the learning **more fun and enjoyable in a way that makes it better**: the learner practises more of the right thing, pays more attention, remembers better, or feels the progress that is really there (stories, characters, humour, playful exercises, satisfying feedback on a real success).

**The test** for anything new: *with time-in-app taken out of the picture, does this make the app objectively better as a language-learning app?* If its only effect is that the learner stays longer, opens the app more, or protects a number, it is not built (§5 lists what fails). Fun is not suspect; fun that is disconnected from the learning is.

**Nothing the app already has is removed** on these grounds; an existing feature may be modified so that it also teaches, informs or delights in a way that serves the learning.

Every new ADR and feature brief states in one line which of 1–4 it serves. A reviewer rejects a new feature that cannot name one, or that names 4 without saying what it improves in the learning.

### 2. Language measures, added beside the existing numbers

New measures, computed from data the app already has (pure functions in `packages/core`, time passed in), shown **in addition to** XP and the streak:

- **Words and phrases you know**: learned items, and of them the solid ones (`isMastered`) and the fading ones (R < 0.8, the report's "at risk").
- **What you can do**: the can-do statements of the units and sections completed (the unit goals and [07-syllabus.md](../07-syllabus.md) §7.1).
- **What you said aloud**: speaking exercises answered this week, and the learner's own recordings over time (§4).
- **What needs you today**: items due for review, in words ("12 words are fading").

### 3. Existing elements: kept, some with an addition

| Element | Decision |
|---|---|
| Streak burst in the lesson (3/5/10 in a row) | **Stays** as is. |
| Lesson Complete: XP count-up and star burst, streak, longest run, goal line | **Stay**. **Added** below them: "you can now say: …" (the lesson's headline sentence, with audio) and "worth another look" (the items answered wrong). |
| Lesson Complete: accuracy | **Stays**, with one line of the report's framing added (75–85% is the right difficulty). |
| Daily goal (minutes → XP) and its ring | **Stays**. **Added**: under the ring, what is waiting in words ("12 words to review, then the next lesson"). |
| Profile: XP per day chart, streak, longest streak, total XP, XP today, streak milestones | **Stay**. **Added**: a card with the §2 measures and the practice calendar (§4); the weekly learning report moves up to the top of Profile. |
| Level estimate | **Stays**. |
| Reminder | **Stays** as is. |
| Friends: streak, longest streak, total XP, XP bars, nudges | **Stay**. **Added**: practice days this week on the friend profile. |
| XP rules, including +5 at 100% | **Stay**. Modified 2026-10-20 at Ben's request ([ADR 0020](0020-contextual-glosses-and-hints.md) §5): the +5 needs a lesson with no hint taken. |
| Haptics, green/red feedback bar, "almost!" | **Stay**. |

### 4. Additions

- **Practice calendar** on Profile, beside the streak: the last 4–5 weeks as dots, "practised 5 of the last 7 days". It shows regularity, which matters for spacing. It reads the same activity days as `recordActivity`.
- **Your own voice over time**: the recording of each unit's final `speak_respond` is kept **on the device only** (never synced, deleted with "reset progress"), and Profile can play an early one next to a recent one.
- **Unit milestone**: finishing a unit or a checkpoint also says what the learner can now do ("you can now order food and ask the price") and plays the unit's best sentence, in addition to what those screens already show.

### 5. Fun that teaches, and what still fails

ADR 0002's "later" game features, and similar ideas, are decided one by one by the §1 test. Each still needs its own brief or ADR before it is built.

| Idea | Decision | Why |
|---|---|---|
| Illustrated characters (Samira, Abu Samir, Judy…) in dialogues, stories and feedback; light animation where performance allows | **Welcome** | A cast with faces gives the language a context to hang on and makes stories worth following. ADR 0002's Rive performance caveat stays. |
| Sound effects on right / wrong / lesson end (optional, off with the audio switch) | **Welcome** | Instant, pleasant confirmation of a real answer; it is information. |
| Celebrations (confetti, animation) | **Welcome at real learning moments**: finishing a unit, passing a checkpoint, first spoken conversation, a story understood | Marks progress that is there. Not for logging in or protecting a number. |
| Achievements | **Welcome as ability milestones only** ("first conversation with Abu Samir", "100 words you can say", "a whole story without a mistake") | They name what the learner can do. Badges for days, XP or app opens fail the test. |
| Timed challenges | **Welcome as fluency drills**: answer fast from memory, no penalty for slowness, tied to the challenge engine's latency grades | Retrieval speed is automaticity, which is what conversation needs. |
| Crowns / legendary levels | **Welcome only as a mastery challenge**: replay a unit from memory without hints or transliteration | Harder retrieval is better practice; a crown to collect is not. |
| Playful exercise forms (unscramble a conversation, listening mini-games with minimal pairs, speed listening, a role-play with a character) | **Welcome** | Variety and play that are still retrieval, listening or speaking. |
| Streak freeze / repair | **Not built** | Its only effect is protecting a number. |
| Leagues, gems, loot, random rewards, collecting for its own sake, artificial scarcity, guilt or pressure notifications | **Not built** | Retention mechanics; leagues and gems are also excluded by ADR 0001. |

### 6. Copy

New copy speaks in language terms (what you can say, what is fading). Existing copy stays.

## Consequences

- Nothing is removed and nothing migrates. XP, the streak, the daily goal, the celebrations and the friend numbers stay as they are, in the data and on the screens.
- New pure functions in core (language measures, practice calendar) and new UI blocks on Lesson Complete, the Learn goal ring and Profile; local-only storage for the unit recordings.
- The §5 "welcome" items are candidates, not commitments: each gets a brief (or an ADR where it changes scope) that names its §1 goal and what it improves.
- [01-product-spec.md](../01-product-spec.md), [03-design-system.md](../03-design-system.md) and the `docs/screens/` pages for Lesson Complete, Learn and Profile are updated in the PR that builds each addition.
- Implementation is one package per area (Lesson Complete; Learn and Profile; friends; recordings), each with a version bump and phone install per the release rule.

## Considered and rejected

- **Remove XP, the streak and the celebrations from the learner's screens** (the first accepted version, 2026-10-17). Withdrawn by Ben the same day: the app keeps everything it has; learning value is added, not swapped in.
- **Delete XP and the streak from the data model.** Breaks sync events, the Worker's friend rows and history.
- **No new game features at all** (the first revision's §5, 2026-10-17). Replaced on 2026-10-18 by the case-by-case test: fun that makes the learning better is wanted.

## 7. Decisions (Ben, 2026-10-17 and 2026-10-18)

1. **The streak stays on every screen it is on today**; the practice calendar is added beside it on Profile.
2. **The daily goal stays** (minutes, measured in XP, adaptive); the ring gains a line saying in words what is waiting.
3. **Friends keep** streak, longest streak, total XP and the XP bars; practice days this week are added.
4. **The learner's own recordings count as progress**, on the device only (§4).
5. **The Yossi persona** ([00-vision.md](../00-vision.md) §2) needs "fast, visible progress, streaks and slang".
6. **Fun is welcome when it makes the learning better** (2026-10-18): §1 goal 4 and the §5 table; anything whose only effect is keeping the learner in the app is not built.
