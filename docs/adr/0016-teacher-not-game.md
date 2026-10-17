# ADR 0016 · Teacher, not game: every feature has to earn its place by learning

- Status: **principle accepted** (Ben, 2026-10-16: "Many people criticize Duolingo for being more a game than a language learning app … This app must thrive to be the best digital teacher possible. Anything that's just for the 'game' feel or to make a user stay in the app for the XP, or the long streak and not for really feeling progress should not be there."). **§3–§8 accepted** (Ben, 2026-10-17: "Accept the recommended answers to the five open questions in ADR 0016 §9, mark §3–§8 accepted"); the answers are recorded in §9. **Not built yet** (1.9.9 still shows XP and the streak): the work is listed in [open-items.md](../open-items.md) I11.
- Amends: [00-vision.md](../00-vision.md) §3 (new principle 9) and §4 (the "meaningful gamification" line, "one more lesson", the Yossi persona); [01-product-spec.md](../01-product-spec.md) §4 (the gamification table) and §9 (reminder copy); [ADR 0008](0008-retention-and-challenge.md) §5 (XP v2 stays as an internal number, no longer the learner's headline measure); [ADR 0010](0010-friend-day-chart-and-nudges.md) (the friend day chart shows sessions, not XP). **Not** amended: [ADR 0001](0001-no-business-features.md) (still no hearts, limits, leagues, payments or analytics), [ADR 0002](0002-v1-reliability-first.md)'s cuts, which this ADR makes permanent rather than "later" (§7).

## Context

The common criticism of Duolingo is that it optimises for time in the app and streak length, not for what the learner can do: XP races, streak anxiety, celebrations for tapping, and easy recognition exercises that keep the streak alive without teaching. This app's goal ([00-vision.md](../00-vision.md) §1) is that a Hebrew speaker *speaks* Palestinian Arabic with the people around them. Every screen is either teaching toward that or spending the learner's time.

What the app shows today (1.9.9) that is about points rather than ability:

| Where | Element | Code |
|---|---|---|
| Lesson player | "Streak burst" celebration after 3, 5, 10 … correct answers in a row | `apps/mobile/src/features/lesson/components/StreakBurst.tsx`, `FeedbackSheet.tsx` |
| Lesson Complete | XP counting up with a star burst; "N days streak" with a flame; "longest run in this lesson: N correct in a row"; "N XP left to the daily goal" | `apps/mobile/src/features/complete/LessonCompleteScreen.tsx`, `Celebration.tsx`, `countUp.ts` |
| Learn tab | Daily goal ring in XP on the Continue card | `apps/mobile/src/features/learn/GoalRing.tsx`, `ContinuePath.tsx` |
| Profile | "XP per day" chart; stats "days in a row", "longest streak", "total XP", "XP today"; "N more days to the next streak milestone"; "N/goal XP today" | `apps/mobile/src/features/profile/ProfileScreen.tsx`, `ProgressHistory.tsx`, `ProgressSummary.tsx`, `streakMilestone.ts` |
| Settings | Daily goal in minutes, converted to XP (2 XP a minute) and adapted to recent XP | `packages/core/src/progress/xp.ts` (`XP_PER_GOAL_MINUTE`), `apps/mobile/src/data/store/helpers.ts` |
| Reminder | "A few minutes today keep the streak" | `apps/mobile/src/features/reminder/reminder.ts` |
| Friends | Streak and longest streak per friend; "total XP"; seven-day bars in XP | `apps/mobile/src/features/friends/copy.ts`, `display.ts`, `DayBars.tsx` |
| XP rules | +5 at 100% accuracy (rewards playing safe, not attempting hard production) | `packages/core/src/progress/xp.ts` (`PERFECT_BONUS_XP`) |

What already measures learning and is shown little or not at all: the weekly learning report (items strengthened, core items at risk, accuracy against the 75–85% target band; `packages/core/src/progress/report.ts`, `LearningReportCard.tsx`), the level estimate (`packages/core/src/progress/level.ts`), mastery (`isMastered`, [ADR 0012](0012-mastery-aware-repetition.md)), the learned-words screen, and the per-unit "what you'll know by the end" goals.

## Decision

### 1. The principle (vision §3, principle 9)

**The app is a teacher, not a game.** A feature, a screen element or a piece of copy belongs in the app only if it does at least one of these:

1. makes the learner **practise in a way that builds the skill**: retrieval from memory, spaced review, speaking aloud, understanding real speech, getting a correction they can use;
2. shows the learner **an honest picture of what they can now do, or what they are forgetting**, in terms of the language, not points;
3. helps them **come back to practise regularly** (spacing is learning), without pressure, guilt or loss.

Anything whose main effect is time in the app, points, collecting, or fear of losing a number is out. Feedback and pleasure are welcome when they carry information (a clear right/wrong, hearing your own improvement, the satisfaction of understanding a story); they are not added for their own sake.

Every new ADR and feature brief states in one line which of 1–3 it serves. A reviewer rejects a feature that cannot name one.

### 2. What the learner sees as progress

The headline measures become **language measures**, all computed from data the app already has (pure functions in `packages/core`, time passed in):

- **Words and phrases you know**: learned items, and of them the ones that are solid (`isMastered`) versus fading (R < 0.8, the report's "at risk").
- **What you can do**: the can-do statements of the units and sections completed (the unit goals and [07-syllabus.md](../07-syllabus.md) §7.1), not a lesson count.
- **What you said aloud**: speaking exercises answered this week, and the learner's own recordings over time (§9, answer 4).
- **What needs you today**: items due for review, in words ("12 words are fading"), not as a debt.

XP stays in the data (session events, sync, the Worker's friend rows, `levelEstimate` pace) so nothing has to migrate, but **the learner never sees an XP number**.

### 3. Element-by-element

| Element | Decision | Why |
|---|---|---|
| Streak burst in the lesson (3/5/10 in a row) | **Remove** | Rewards a run of taps, carries no information beyond the green bar already shown. |
| Lesson Complete: XP count-up, star burst | **Replace** with what was learned: the new items with audio (already there), "you can now say: …" (the lesson's headline sentence), and items that need more work (the ones answered wrong) | Ends the lesson on content, not points. |
| Lesson Complete: "longest run in this lesson" | **Remove** | Same as the streak burst. |
| Lesson Complete: accuracy | **Keep**, with the report's framing (75–85% is the right difficulty, 100% means the lesson was easy) | Honest feedback about difficulty. |
| Lesson Complete and Learn: streak flame and day count | **Remove** from Lesson Complete; on Learn/Profile, see §4 | Loss aversion is the main Duolingo complaint. |
| Daily goal in XP, goal ring | **Change** to a daily plan in learning terms (§5) | XP per minute is a proxy for time in the app. |
| Profile: total XP, XP today, XP-per-day chart | **Replace** with the §2 measures and a practice-days calendar (§4) | |
| Profile: "N more days to the next streak milestone", longest streak | **Remove** | Milestones of a number are the point-chasing this ADR rules out. |
| Weekly learning report | **Promote**: first card on Profile | Already the most honest view the app has. |
| Level estimate (CEFR band, months to B2) | **Keep** | Ties effort to a real level; its pace input may stay XP internally. |
| Reminder copy "keep the streak" | **Change** to content ("Five minutes of Arabic today: your words are waiting") | No loss framing. |
| Friends: streak, longest streak, total XP, XP bars | **Change**: show practice days this week and lessons/reviews done, no XP and no streak numbers; follow, nudges and the day chart (in sessions) stay | Accountability between friends helps practice; comparing points does not. ADR 0010 stays otherwise. |
| XP rule +5 at 100% | **Remove** the bonus (internal) | It rewards avoiding difficulty. The +1 per first-try production stays internal. |
| Haptics, green/red feedback bar, "almost!" | **Keep** | They are information. |
| ADR 0002 "later" items: achievements, crowns/legendary, timed challenges, streak freeze/repair, confetti | **Not built** (no longer "later") | They fail §1. |

### 4. The streak

The day count is removed from every screen of the learner (§9, answer 1) and replaced on Profile by a **practice calendar**: the last 4–5 weeks as dots, "practised 5 of the last 7 days". It shows regularity (which matters for spacing) without a number that can be lost in one day. `recordActivity` and `StreakState` stay in core and sync (friends and history read them); only the display changes.

### 5. The daily goal

The goal stops being XP. Decided form (§9, answer 2): **"today's practice"** = the due review when there is one (up to one review session) + the number of new lessons the learner chose (1, 2 or 3, replacing 5–60 minutes). The ring fills as these are done and says what is left in words ("one review and one new lesson"). The adaptive-goal rule (`adaptiveGoalXp`) goes away with the XP goal.

### 6. Celebration

There is one kind of celebration left: **a real milestone of ability** — finishing a unit ("you can now order food and ask the price", with the unit's best sentence played back) or a checkpoint. No animation for streak days, XP or correct-answer runs.

### 7. ADR 0002's cut list

Achievements, crowns/legendary levels, timed challenges, streak freeze and repair, and confetti/Rive celebrations move from "later" to **not planned**: they fail §1. Leagues and gems were already out (ADR 0001).

### 8. Copy

Product copy stops using "XP", "streak" (רצף) and milestone language toward the learner. `apps/mobile/src/data/changelog.ts` entries already shipped stay as history.

## Consequences

- No data migration: XP, streak and goal data stay in events, the local store, sync and the Worker; core keeps their functions. The changes are display and copy, plus a new daily-plan function in core and the removal of `PERFECT_BONUS_XP`.
- `levelEstimate`'s pace keeps reading XP per day internally until a learning-based pace replaces it (not required by this ADR).
- Tests that assert XP or streak text in the mobile app change with the screens; core XP tests stay except the 100% bonus.
- [01-product-spec.md](../01-product-spec.md) §4 and §9, [03-design-system.md](../03-design-system.md) (celebration, streak colours) and the `docs/screens/` pages for Lesson Complete, Learn and Profile are updated when the changes are built, each in the PR that builds them.
- Implementation is a separate package per area (lesson player and Lesson Complete; Profile and Learn; friends; reminder and settings), each with a version bump and phone install per the release rule.

## Considered and rejected

- **Delete XP and the streak from the data model.** Breaks sync events, the Worker's friend rows and history for no learning gain; hiding them is enough.
- **Keep the streak but add a freeze.** Softens the loss mechanic instead of removing it.
- **Keep everything and add learning measures beside it.** Two scoreboards; the louder one (XP) wins attention.

## 9. Decisions on the open questions (Ben, 2026-10-17)

1. **The streak number goes from every learner screen**, Lesson Complete, Learn, Profile and the reminder included; the practice calendar (§4) replaces it.
2. **The daily goal is "today's practice"**: the due review when there is one, plus 1, 2 or 3 new lessons chosen in onboarding and settings (§5). The 5–60 minute choice and the adaptive XP goal go.
3. **Friends see practice days this week and sessions**, never XP or a streak number. Follow, nudges and the day chart (in sessions) stay.
4. **The learner's own recordings count as progress**: the recording of each unit's final `speak_respond` is kept **on the device only** (never synced, deleted with "reset progress"), and Profile can play an early one next to a recent one.
5. **The Yossi persona** ([00-vision.md](../00-vision.md) §2) now needs "fast, visible progress and slang" instead of "a game-like experience and streaks".
