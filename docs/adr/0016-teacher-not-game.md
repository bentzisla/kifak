# ADR 0016 · Teacher, not game: what is added has to earn its place by learning

- Status: **accepted**, **revised 2026-10-17**.
  - Principle (Ben, 2026-10-16): "Many people criticize Duolingo for being more a game than a language learning app … This app must thrive to be the best digital teacher possible. Anything that's just for the 'game' feel or to make a user stay in the app for the XP, or the long streak and not for really feeling progress should not be there."
  - Revision (Ben, 2026-10-17): "Don't remove anything the app already has. Only take into account additional features to help users learn, or at most you can modify an existing feature." The first accepted version (PR #100) removed XP, the streak and the celebrations from the learner's screens; that is **withdrawn**. Every feature the app has today stays (§3). The principle governs what is **added**, and how an existing feature may be **modified**.
  - **Not built yet**: the additions are listed in [open-items.md](../open-items.md) I11.
- Amends: [00-vision.md](../00-vision.md) §3 (new principle 9) and §4 (the gamification line, the Yossi persona); [01-product-spec.md](../01-product-spec.md) §4 (the "later" game features); [ADR 0002](0002-v1-reliability-first.md)'s "later" game features, which become "not planned" (§5). **Not** amended: [ADR 0001](0001-no-business-features.md), [ADR 0008](0008-retention-and-challenge.md) §5 (XP v2), [ADR 0010](0010-friend-day-chart-and-nudges.md) (friends' streak, XP and day chart).

## Context

The common criticism of Duolingo is that it optimises for time in the app and streak length, not for what the learner can do. This app's goal ([00-vision.md](../00-vision.md) §1) is that a Hebrew speaker *speaks* Palestinian Arabic with the people around them, so new work goes where it makes the learner learn more, or see more honestly what they can do.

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

**The app is a teacher, not a game.** Everything **added** to the app from now on (a feature, a screen element, a piece of copy) and every **modification** of an existing feature has to do at least one of these:

1. make the learner **practise in a way that builds the skill**: retrieval from memory, spaced review, speaking aloud, understanding real speech, getting a correction they can use;
2. show the learner **an honest picture of what they can now do, or what they are forgetting**, in terms of the language;
3. help them **come back to practise regularly** (spacing is learning), without pressure or guilt.

A new feature whose main effect is time in the app, points or collecting is not built. **Nothing the app already has is removed** on these grounds; an existing feature may be modified so that it also teaches or informs.

Every new ADR and feature brief states in one line which of 1–3 it serves. A reviewer rejects a new feature that cannot name one.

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
| XP rules, including +5 at 100% | **Stay**. |
| Haptics, green/red feedback bar, "almost!" | **Stay**. |

### 4. Additions

- **Practice calendar** on Profile, beside the streak: the last 4–5 weeks as dots, "practised 5 of the last 7 days". It shows regularity, which matters for spacing. It reads the same activity days as `recordActivity`.
- **Your own voice over time**: the recording of each unit's final `speak_respond` is kept **on the device only** (never synced, deleted with "reset progress"), and Profile can play an early one next to a recent one.
- **Unit milestone**: finishing a unit or a checkpoint also says what the learner can now do ("you can now order food and ask the price") and plays the unit's best sentence, in addition to what those screens already show.

### 5. New game features are not planned

From ADR 0002's "later" list, achievements, crowns/legendary levels, timed challenges, streak freeze and repair, and confetti/Rive celebrations move to **not planned**: as new features they fail §1. Leagues and gems were already out (ADR 0001). This removes nothing the app has.

### 6. Copy

New copy speaks in language terms (what you can say, what is fading). Existing copy stays.

## Consequences

- Nothing is removed and nothing migrates. XP, the streak, the daily goal, the celebrations and the friend numbers stay as they are, in the data and on the screens.
- New pure functions in core (language measures, practice calendar) and new UI blocks on Lesson Complete, the Learn goal ring and Profile; local-only storage for the unit recordings.
- [01-product-spec.md](../01-product-spec.md), [03-design-system.md](../03-design-system.md) and the `docs/screens/` pages for Lesson Complete, Learn and Profile are updated in the PR that builds each addition.
- Implementation is one package per area (Lesson Complete; Learn and Profile; friends; recordings), each with a version bump and phone install per the release rule.

## Considered and rejected

- **Remove XP, the streak and the celebrations from the learner's screens** (the first accepted version, 2026-10-17). Withdrawn by Ben the same day: the app keeps everything it has; learning value is added, not swapped in.
- **Delete XP and the streak from the data model.** Breaks sync events, the Worker's friend rows and history.

## 7. Decisions (Ben, 2026-10-17, after the revision)

1. **The streak stays on every screen it is on today**; the practice calendar is added beside it on Profile.
2. **The daily goal stays** (minutes, measured in XP, adaptive); the ring gains a line saying in words what is waiting.
3. **Friends keep** streak, longest streak, total XP and the XP bars; practice days this week are added.
4. **The learner's own recordings count as progress**, on the device only (§4).
5. **The Yossi persona** ([00-vision.md](../00-vision.md) §2) needs "fast, visible progress, streaks and slang".
