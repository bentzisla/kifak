# ADR 0003 · Restore typing and speech recognition, guided path instead of "everything unlocked"

- Status: **accepted** (Ben, 2026-10-01). §2 (the `stt-proxy` path) is replaced by [ADR 0004](0004-on-device-speech-recognition.md) (device recognizer, no backend). §3 (Continue priority) is amended by [ADR 0008](0008-retention-and-challenge.md) and [ADR 0009](0009-refresh-unseen-items.md): Continue is now the section-refresh gate, then the next lesson, then the unit's checkpoint; **there is no due-review step** (withdrawn 2026-10-07).
- Amended by: [ADR 0004](0004-on-device-speech-recognition.md), [ADR 0017](0017-say-he-to-ar.md), [ADR 0023](0023-catch-up-lessons.md), [ADR 0025](0025-reading-course.md), [ADR 0026](0026-deep-lesson.md) (what each changes: its "Amends" line; the index is [README.md](README.md)).
- Amends: [ADR 0002](0002-v1-reliability-first.md). The three rows below replace the matching rows there. Everything else in 0002 still holds.

## 1. Typing exercises are back (`type_ar`, `listen_type`)
- Assume users can type Arabic. Every typing exercise offers **two input modes**, with a toggle on the exercise: **Arabic script** (system Arabic keyboard) or **Hebrew transliteration** (Hebrew keyboard). The last mode used is remembered.
- Either mode is checked against the answer: Arabic input against `answers` / `answersByGender` / `acceptedVariants`, and transliteration input against the answers' `heTranslit`.
- **Typo help** uses the answer-matching rules in [05-content-schema.md](../05-content-schema.md): normalization, then up to 1 edit per 6 characters. That gives the verdict **"almost, check the spelling"**, which counts as correct and shows the user's text and the correct text with the difference highlighted. Larger differences are wrong.
- No custom in-app keyboard. If the device has no Arabic keyboard, the exercise opens in transliteration mode and shows a one-time tip on how to add one.

## 2. Speech recognition is back, as an optional check
- `speak` and `speak_respond` record the learner. The recording goes to the stateless `stt-proxy` (Edge Function, device-attested, rate-limited, audio discarded after transcription; no accounts, per ADR 0001), and the result is scored as in [02-architecture.md §5](../02-architecture.md).
- **It never blocks the learner.** Every result screen offers "play my recording" and "I said it right", which accepts the answer. If STT is offline, errors out or times out (3 s), the exercise falls back silently to record & compare.
- **Settings → "Automatic speech check" on/off** (default on). Off means record & compare only. The same switch is offered after 2 failed STT attempts in a row ("Speech check seems off, switch to self-check?").
- Spike S1 is still run, to tune thresholds, but it no longer gates shipping.

## 3. Guided path: the app decides what to learn next
- The Learn screen is **one fixed, linear path** (sections → units → lessons in curriculum order). Only the **next lesson** is available. Later lessons are locked, and completed lessons can be replayed.
- A single prominent **"Continue"** button always starts the right next step, in priority order:
  1. A due SRS review, once 10 or more items are due. *(Withdrawn: replaced by the section-refresh gate, [ADR 0009](0009-refresh-unseen-items.md) §2–§3.)*
  2. Otherwise the next lesson on the path.
  3. Otherwise, at the end of a unit, its checkpoint.

  The user never has to choose.
- Section 0 (sounds) is chosen once, in onboarding ("starting from zero" → it is on the path; "I read letters" → the path starts at Unit 1). There are no placement tests or jumping ahead in v1.
- The Practice tab stays, as optional extra review. The Continue button already schedules reviews, so using it is never required.

## Consequences
- v1 again has a small backend: only `stt-proxy`. The app is still fully usable offline.
- `content/course.yaml` → `enabledExerciseKinds` includes `type_ar` and `listen_type` again.
- Path locking is simple linear state (index of the next lesson). There is no branching or test-out logic.
