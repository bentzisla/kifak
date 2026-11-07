# ADR 0026 · Deep lesson: a 20, 40 or 60 minute session with a tutor

- Status: **accepted** (Ben, 2026-11-05). Two rounds of the proposal were reviewed with Ben in the project thread; Ben's decisions: half new content and half depth (1), a Hebrew tutor voice only if a model needs no manual review and almost never misreads Hebrew (2: tested, it does not, §5), a passed chapter completes its path lesson (4), the button is named "שיעור מעמיק" (5).
- Amends: [ADR 0003](0003-typing-speech-guided-path.md) (a path lesson can also be completed by passing its deep-lesson chapter).
- Builds on: [ADR 0016](0016-teacher-not-game.md) (teacher, not game), [ADR 0024](0024-work-without-a-native-reviewer.md) (no new taught Arabic on a model's opinion), [ADR 0015](0015-elevenlabs-audio.md) (every clip is a take Ben picked).

## Context

A path lesson is 3 to 5 minutes: a few new words, practice, done. A learner who has 20, 40 or 60 minutes can only play lessons one after another, and gets the same short cards. Ben asked for a "real" session that teaches like a private tutor: intuition, anecdotes, sharpening, using the time to go deeper, not compressing review lessons into one long run.

## Decision

1. **Chapters.** A deep lesson is a sequence of chapters. A chapter covers one path lesson (`covers`) and is written for it: the lesson's own exercises (its new items, its practice), with the tutor's beats between them, then a short check. About half the time is the lesson's content and half is depth. Chapters live in `content/units/<unit>/deep.yaml` (`DeepChapter`, docs/05 §2) and are compiled into the unit (`deepChapters`); an older app ignores them, so the schema version does not change.
2. **Beats.** `scene` (where we are, what we will be able to say), `predict` (a guess before the explanation, never graded), `insight` (the explanation; its `move` is `why`, `anchor` (a Hebrew parallel), `contrast`, `story`, `trap` or `culture`; `simplerHe` is shown on "לא הבנתי"; `for` shows it only to a struggling or a strong learner, by the challenge levels; a `story` names its `source` and is not told as fact without one) and `exercise` (any exercise kind). A chapter ends with a `missionHe`, a task for real life.
3. **Length.** The learner picks 20, 40 or 60 minutes. `planDeepLesson` (core) takes the chapters of the path lessons from the next step on, in path order, while their `minutes` fit (10% over is allowed, one chapter always), and stops at the first step that has no chapter or is a checkpoint (a step beyond it could not complete).
4. **Passing.** A chapter passes when at least 80% of its check, as asked, is right on the first try without a hint (`chapterPassed`). A pass records the chapter as a play of its lesson that completes the step (the ordinary lesson write: grades, XP, `sessionKind: 'lesson'`, `stepId` of the lesson). A chapter that is not passed is recorded the same way with `completedStep: false` (`writeSession` `completes: false`): it grades and earns XP, and the lesson stays open on the path. The path never goes back: completed steps are immutable events.
5. **The tutor is text.** No Hebrew voice. The test on 2026-11-05 (ElevenLabs `eleven_v4`, the most used Hebrew library voice, 20 tutor sentences, each plain and with niqqud on ambiguous words) had Ben mark 7 of 40 clips wrong, mostly homographs (סֵפֶר/סַפָּר, בִּירָה, מוֹכֵר/מֻכָּר), some even with niqqud: not good enough to ship without listening to every line. The tutor's Hebrew is written text; the Arabic plays its existing clips.
6. **Arabic.** Chapters reuse the Arabic their unit (or an earlier one) already teaches and has clips for: exercises are copied from the lesson, `{ar:}` forms in the Hebrew are taught ones. A new Arabic line in a chapter needs a take Ben picked (the audio gate fails until then), and a new form is a native question (ADR 0024).
7. **Engine.** `buildChapterLesson` turns a chapter into a lesson (`deep.<chapter id>`) the existing engine and player run: each teaching beat is a `tip_card` slot the deep player draws from the beat, then the exercises and the check, in authored order (a deep lesson id is never reordered).
8. **Review before release** (Ben, 2026-11-06). The beats of a unit Ben has already learned (up to U28 today) need his approval before learners see them: until then each of its chapters carries `draft: true`, and the app does not offer it (only e2e builds, `E2E_NO_ACCOUNTS=1`, do). Chapters of the units he has not learned yet ship without `draft`; he reviews them while he learns and reports what is wrong.

## Consequences

- Deep content is written per lesson. U03 has the first five chapters (Ben approved them on 2026-11-06, §8) and U29 the next five; a unit without `deep.yaml` simply has no deep lesson, and the button is offered only when the next step has a chapter.
- The UI (length chooser, beat cards, the Today card) is built on the redesigned components.
- The Hebrew of the beats is a draft written without a reviewer, like the rest of the course's Hebrew copy.
