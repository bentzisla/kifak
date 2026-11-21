# ADR 0029 · First-party usage analytics

- Status: **accepted** (Ben, 2026-11-14, project thread "Compare Duolingo's Italian B2 course to Kifak": "ניתן להוסיף אנליטיקה ולשנות את ה-adr המקורי"). The details of §2–§5 are this ADR's proposal on that permission; Ben confirms them by merging it.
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

A random analytics id, made on the device, unrelated to the account and to the stats id of ADR 0018. Resetting analytics or deleting the account's data makes a new one. The Worker stores rows by that id for 90 days and aggregates beyond that.

### 4. Consent

On by default, with a plain sentence at onboarding and a switch in Settings ("שיפור הקורס: שליחת נתוני שימוש אנונימיים"); off means nothing is sent and nothing queued. Guests are included: this is the one case where a guest's app uses the network without being asked first, and it carries no progress (ADR 0007's rule that a guest's progress never leaves the device stands). The privacy policy (`/privacy`) and the Play Data safety form are updated in the release that first sends anything.

### 5. Reading it

A script beside `backend/api/scripts/reports.mjs` prints: median active time per lesson and per kind, completion and drop-off per lesson, lessons per active day. docs/07 §7's hours and `LESSON_MINUTES`'s default follow the measured median once there are 20 learners.

## Consequences

- CLAUDE.md's "no analytics" rule, docs/02's Analytics and Privacy rows change with the release that builds §2.
- The first build is §1 alone (built in 1.10.50: `packages/core/src/progress/lessonTime.ts`; a gap over 60 seconds between two steps counts as 60 seconds, and only the first play of a lesson enters the average); §2–§5 follow as their own release (open item I50). For a signed-in learner the lesson's active seconds travel with its progress event in the sync, like its accuracy; a guest's stay on the device.
- The opt-in learning statistics of ADR 0018 §6 are still not built and still need their own consent.
