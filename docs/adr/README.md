# Architecture decision records

Scope decisions that override older text anywhere in the repo. A new scope change gets a new ADR here (next number), and
a row in this table. An ADR that changes another one says so in its own `Amends:` line, and the changed ADR lists it in
its `Amended by:` line; `tools/doc-lint` checks both lines and this table.

"In force" is the short version of what the ADR decides **today**, after its own amendments and the later ADRs that
change it. The ADR itself is the authority; read it before changing what it covers.

| ADR | Accepted | In force | Amends | Amended by |
|---|---|---|---|---|
| [0001](0001-no-business-features.md) | 2026-10-01 | No payments, ads or in-app purchases (§1), no usage limits or hearts (§3), no product analytics (§7). Its accounts, local-only, friends and backend sections are replaced by 0007. | | 0007, 0011, 0018 |
| [0002](0002-v1-reliability-first.md) | 2026-10-01 | v1 is reliability-first: content and audio bundled and offline, lessons run as authored, minimal gamification (XP, streak, daily goal). What it still lists as cut needs a new ADR. | | 0003, 0008, 0016, 0025 |
| [0003](0003-typing-speech-guided-path.md) | 2026-10-01 | Typing exercises accept Arabic or Hebrew transliteration with typo tolerance; speaking is optional, always with "I said it right" and record-and-compare; a fixed linear guided path with one Continue (its order is in docs/02 §3). | 0002 | 0004, 0017, 0023, 0025 |
| [0004](0004-on-device-speech-recognition.md) | 2026-10-01 | Speech is checked by the device's own recognizer (`expo-speech-recognition`); no backend, no `stt-proxy`. | 0003 | |
| [0005](0005-learner-feedback-explanations-levels.md) | 2026-10-01 | `tip_card`, `explainHe` on every exercise, gendered Hebrew, the level map, the changelog / What's new. | | 0020 |
| [0006](0006-full-syllabus-to-c2.md) | 2026-10-02 | The full syllabus to C2 in docs/07 (authority for U33+), the Hebrew bridge, and the tiered content pipeline (`delegation/`). | | |
| [0007](0007-accounts-backend-sync-friends.md) | 2026-10-05 | Optional Google accounts, the Cloudflare Worker (`backend/api`), offline-first sync of immutable events, downloadable content packs, friends (no chat, no ranking by XP) and the web app. | 0001 | 0010, 0011, 0018, 0023 |
| [0008](0008-retention-and-challenge.md) | 2026-10-05 | Importance tiers (everyday words first), FSRS reviews and warm-ups inside lessons, generated review exercises, the per-skill challenge controller, latency grades, transliteration fading, test-out. | 0002 | 0009, 0012, 0017, 0018, 0019, 0020 |
| [0009](0009-refresh-unseen-items.md) | 2026-10-06 | An item unseen for 60 days is due; a section refresh tests items unused for 20 lessons or 14 days. Its "due review before the next new step" was withdrawn on 2026-10-07. | 0008 | 0012 |
| [0010](0010-friend-day-chart-and-nudges.md) | 2026-10-09 | A sessions-and-XP day chart on a friend's profile and nudges between mutual friends. Still no chat, leagues or ranking by XP. | 0007 | |
| [0011](0011-problem-reports.md) | 2026-10-10 | A signed-in learner reports an exercise or a screen (`POST /v1/problem-reports`, queued offline, optional screenshot since 2026-10-24), read with `backend/api/scripts/reports.mjs`. | 0001, 0007 | |
| [0012](0012-mastery-aware-repetition.md) | 2026-10-10 | A mastered card (stability ≥ 30 d, ≥ 4 reps, R ≥ 0.9, not due, no leech) is skipped by the section refresh and ranked last in extra practice; warm-ups and the refresh rank by neglect. In-lesson substitution was rejected. | 0008, 0009 | |
| [0013](0013-story-lessons.md) | 2026-10-11 | The story of a unit's last lesson is a short lesson of its own (`l6`, no new items) in u09–u24. Its `story` row and u13 exception are superseded by 0014. | | 0014 |
| [0014](0014-story-player.md) | 2026-10-12 | The `story` exercise kind (two characters, 8–12 lines, 2–4 checks inside, no feedback sheet) and its player; a story lesson is `story` + one comprehension question + one `speak_respond`. | 0013 | 0020, 0021 |
| [0015](0015-elevenlabs-audio.md) | 2026-10-15 | Course audio is ElevenLabs (Eleven v4), every clip heard by Ben before it ships; no new Azure clip in any unit (§5b), the remaining Azure clips are frozen legacy; from u27 a voice per character (`char:<id>` keys, §1a); a text's speaker (§1b). | | |
| [0016](0016-teacher-not-game.md) | 2026-10-16 | Teacher, not game: whatever is added must serve learning, an honest picture of ability, practice without pressure, or fun that makes the learning better. Nothing the app has is removed. | 0002 | 0020 |
| [0017](0017-say-he-to-ar.md) | 2026-10-18 | The `say_he_to_ar` kind: the learner sees the Hebrew and says the Arabic from memory; "I said it right" grades `hard`; typed as `type_ar` with speaking off. `speak` stays for first exposure. | 0003, 0008 | 0019, 0020 |
| [0018](0018-learning-signals.md) | 2026-10-18 | On the device: mistake types, confusion pairs with contrast drills, `remedyFor` cards, "עזר לי / לא הבנתי". Opt-in statistics to the Worker and the course-health agent are not built. FSRS stays the only scheduler. | 0001, 0007, 0008 | 0019 |
| [0019](0019-recall-and-review-capacity.md) | 2026-10-18 | `say_he_to_ar` in every unit (≥ 1 in `l2`, ≥ 2 in `l3`–`l5`, about a third recalling earlier units); the warm-up grows with review pressure (3–8); grades by kind of evidence (recall `good`, recognition `hard` only without recall evidence, a clean repetition nothing); up to two review steps inside a unit while pressure ≥ 15; test-out cards by evidence. | 0008, 0017, 0018 | 0020 |
| [0020](0020-contextual-glosses-and-hints.md) | 2026-10-19 | A tapped word shows its phrase and its meaning in this sentence; a gloss that gives the answer away is an offered "רמז": a hinted recognition answer grades `hard`, a production hint grades the items it showed `hard` (§5), and any hint cancels the +5 for 100%. | 0005, 0008, 0014, 0016, 0017, 0019 | |
| [0021](0021-dialogue-recall-lines.md) | 2026-10-23 | A learner dialogue line with `userTask: "say"` shows only its Hebrew meaning and is said from memory like `say_he_to_ar`; a checkpoint plays its `speak` turns with a `hintHe` as `say` lines (§4). Schema 6. | 0014 | |
| [0022](0022-level-vocabulary-standard.md) | 2026-10-24 | `content/reference/level-vocab.yaml` lists each level's words, taught or planned; the validator checks them. | | |
| [0023](0023-catch-up-lessons.md) | 2026-10-24 | Missing words go into new lessons of the released unit they belong to; a learner past them gets a Learn catch-up card, and the level estimate waits for them. | 0003, 0007 | |
| [0024](0024-work-without-a-native-reviewer.md) | 2026-10-28 | While no native reviewer is available: content merges as `draft`, no taught form is replaced on a model's opinion, fixes reuse taught Arabic, every native question goes to `docs/native-review-backlog.md`. | | |
| [0025](0025-reading-course.md) | 2026-11-03 | A six-unit reading track (`r01`–`r06`, Section 0) built on the Hebrew script: on the path before U01 for a non-reader, skippable by a reading test or hidden; a letters panel in Practice; reading drills hide the transliteration until answered (`readingDrill`, `newLetters`, schema 7); the learner is told about dialect variation. | 0002, 0003 | |

