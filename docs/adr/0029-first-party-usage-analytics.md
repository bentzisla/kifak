# ADR 0029 · First-party usage analytics

- Status: **accepted** (Ben, 2026-11-14, project thread "Compare Duolingo's Italian B2 course to Kifak": "ניתן להוסיף אנליטיקה ולשנות את ה-adr המקורי"). The details of §2–§5 are this ADR's proposal on that permission; Ben confirms them by merging it. §1 is built since 1.10.50, §2–§5 since 1.10.65.
- Amends: [ADR 0001](0001-no-business-features.md) §7 (no product analytics), [ADR 0002](0002-v1-reliability-first.md) (analytics cut from v1), [ADR 0007](0007-accounts-backend-sync-friends.md) (data minimisation: "no analytics"; a guest's app may now send usage counts), [ADR 0018](0018-learning-signals.md) §6 (its opt-in statistics stay opt-in and separate; this is a second, coarser stream).
- ADR 0016: serves goal 2 (an honest time-to-level from measured lesson length) and, through better lessons, goal 1. It measures the course, never the learner's value as a user: no metric here is a target for time in the app.

## Context

The course is planned and judged on numbers nobody has measured: a lesson is counted as 5 minutes (`LESSON_MINUTES`), the audit suspects more (PED-14), and nothing shows where learners stop, which lessons run long or which exercises are abandoned. With learners coming from Google Play, Ben's own use stops being a sample. ADR 0001 §7 and ADR 0002 ruled analytics out to keep the first version small and its privacy forms empty.

## Decision

### 1. Two layers

- **On the device, always** (no network, no consent needed): the app records how long each lesson took (active time, pauses over 60 seconds cut) in the lesson's own progress event. The learner's time-to-level uses their measured average (ADR 0028 §4).
- **Sent to the course's own Worker** (§2–§5): coarse counts for the course.

### 2. What is sent

One small batch a day at most, over the existing Worker (`backend/api`), never to a third party and with no analytics SDK:

- app version, platform, content schema version;
- per lesson played that day: lesson id, completed or left (and at which exercise index), active seconds, first-try share;
- per exercise kind: count, median active seconds, how many were skipped with speaking or listening off;
- day-level: lessons, reviews, whether the daily goal was met.

Not sent: the account, email or name, the answers themselves, audio, free text, device identifiers, advertising ids, location, IP beyond what the request carries (not stored).

### 3. Identity

A random analytics id, made on the device, unrelated to the account and to the stats id of ADR 0018. Resetting analytics or deleting the account's data makes a new one. The Worker stores rows by that id for 180 days and aggregates beyond that (180 by Ben, 2026-11-23, before the first release; the proposal said 90).

### 4. Consent

On by default, with a plain sentence at onboarding and a switch in Settings ("שיפור הקורס: שליחת נתוני שימוש אנונימיים"); off means nothing is sent and nothing queued. Guests are included: this is the one case where a guest's app uses the network without being asked first, and it carries no progress (ADR 0007's rule that a guest's progress never leaves the device stands). The privacy policy (`/privacy`) and the Play Data safety form are updated in the release that first sends anything.

### 5. Reading it

A script beside `backend/api/scripts/reports.mjs` prints: median active time per lesson and per kind, completion and drop-off per lesson, lessons per active day. docs/07 §7's hours and `LESSON_MINUTES`'s default follow the measured median once there are 20 learners.

## Consequences

- CLAUDE.md's "no analytics" rule, docs/02's Analytics and Privacy rows change with the release that builds §2.
- The first build is §1 alone (built in 1.10.50: `packages/core/src/progress/lessonTime.ts`; a gap over 60 seconds between two steps counts as 60 seconds, and only the first play of a lesson enters the average); §2–§5 follow as their own release (open item I50). For a signed-in learner the lesson's active seconds travel with its progress event in the sync, like its accuracy; a guest's stay on the device.
- §2–§5 as built (1.10.65):
  - Wire format: `UsageBatch` in `packages/sync-protocol/src/usage.ts`, strict, closed patterns and numbers only. The log and the day's entry: `packages/core/src/usage`. Device side (switch, id, log): `apps/mobile/src/data/usage.ts`; sender: `apps/mobile/src/features/usage`. Worker: `POST /v1/usage` (`backend/api/src/routes/usage.ts`, outside the auth gate, so no token is read), tables `usage_days`, `usage_lesson_months`, `usage_months` (migration `0012_usage.sql`), the daily sweep `src/usage/sweep.ts`, the report `pnpm --filter @app/api usage`.
  - "Per lesson" covers path lessons (a checkpoint, a review and a deep chapter are not listed; reviews are counted). A lesson is "left" when the learner leaves through the exit dialog; an app that was killed mid-lesson notes nothing. "Median active seconds" per kind is the median first-try answer time of the kinds the engine times (not dialogues or stories).
  - Only finished local days are sent, a week back at most; a day leaves the device when it was delivered. The Worker keeps the first batch of an (id, day), stores the UTC date it arrived and nothing else of the request, and after 180 days keeps monthly totals per lesson with no id. The per-kind numbers do not survive the 180 days.
  - The analytics id is 128 random bits. It lives in the store's key/value table, so "reset progress", removing an account's data from the device, and turning the switch off all delete it. The learner's "off" survives a reset. The switch is per local store, like the other device settings.
  - A dev build, a test, the e2e export and a build without a backend note nothing and show no switch.
  - Learners who onboarded before 1.10.65 never saw the onboarding sentence: they are told by a What's new line in that release, which is the notice the privacy policy (§8 there) promises for a change of substance.
- The opt-in learning statistics of ADR 0018 §6 are still not built and still need their own consent.
