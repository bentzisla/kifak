# Plan: what the Duolingo comparison changes (2026-11-14)

Source: the comparison of this course with Duolingo's Italian course to B2 ([report](https://claude.ai/artifact/DMd8G9A294WYgiuddnDMX5)). Ben accepted all ten recommendations on 2026-11-14 and added four points: his ear cannot carry large amounts of new audio; the teacher's material is marked as native-approved; analytics may be added; the first lessons teach phrases for talking to Arabic speakers.

Decisions: [ADR 0028](../adr/0028-volume-input-and-pace-to-b2.md) (volume, input, building, pace, first-week phrases), [ADR 0029](../adr/0029-first-party-usage-analytics.md) (analytics), [ADR 0030](../adr/0030-teacher-forms-are-native-approved.md) (the teacher's forms), [ADR 0031](../adr/0031-audio-review-at-scale.md) (audio review: Ben hears the risky clips and a random half of the rest).

## Order of work

Each row is its own PR. A row that adds audio waits for Ben's ear, so the rows that add none come first.

| # | Work | Recommendation | New audio | Status | Open item |
|---|---|---|---|---|---|
| 1 | The four ADRs, docs/00 §1 milestones, docs/07 §7 volume, this plan | 1, 5, 8 | None | Done (this PR) | |
| 2 | Mark the teacher's forms `native_approved` (83 items, then 93 more from the whole notebook) | 9 | None | Done; the whole notebook matched on 2026-11-28 ([record](../curriculum/audit/native-teacher-notebook-2026-11-28.md)): 176 items | closed |
| 3 | Lessons u01.l8 ("I am learning Arabic"), u02.l8 (a whole first conversation: asking to speak Arabic, "how do you say", "what does it mean") and u08.l9 (saying why I am learning Arabic) | Ben's addition | 3 takes | Done: u01.l8 (1.10.44), u02.l8 (1.10.45) and u08.l9 (1.10.49); reuse in later lines is left | I53 |
| 4 | Lesson time measured on the device and used for the time left to a level | 7 | None | Done (1.10.50) | |
| 5 | Daily-goal copy: what each goal means in time to the next level, 15 minutes recommended | 6 | None | Done (1.10.51; the level map's time to B2 follows the plan since 1.10.61; the store listing checked 2026-11-28, [store/google-play.md](../store/google-play.md) §3) | closed |
| 6 | The tooling of ADR 0031: sampler, Gemini on every take, `audio: none`, report count, continuous listening mode | Ben's limit | Lowers it | Done (1.10.53): `sample.mjs`, `reuse.mjs`, `page.mjs mark --continuous`, `apply.mjs --sample`, `audio: none` | |
| 7 | Build exercises: the validator's count, then new combinations in catch-up and review lessons | 3 | Lowered by row 6 | The count is built (2026-11-27): 23% of `say_he_to_ar` targets are new combinations, none in u17–u24. The new exercises are left | I46 |
| 8 | Sentence-length listening prompts in Sections 1–4, from lines that have a clip | 10 | None at first | Done: 20 lessons in 1.10.64, 5 more in 1.10.80, all with existing clips. Counted again on 2026-11-29: of 304 prompts of one to three words in u01–u33, 187 are in the lesson that introduces the word (its sound, and the pick before recall), most others are already two- or three-word sentences or minimal-pair and number drills; no word prompt outside those needed a new clip | closed |
| 9 | The 184 A2 catch-up words (ADR 0022) and the B1 word list | 4, 8 | Yes | B1 list done (1.10.68): 406 B1 words, B1 `verifiable`. The catch-up words run in their own thread (earlier plan) | I35 |
| 10 | The long-input kind (ADR, schema, player) and docs/07 for Sections 5–7 unit by unit | 1, 2 | Yes | Done (1.10.69): ADR 0032 (long stories, `listen: true`, pilot `u33.l6`), docs/07 §5.1 | |
| 11 | The usage batch to the Worker, with the privacy policy and the Play Data safety form | 7 | None | Done (1.10.66): `POST /v1/usage`, the Settings switch, the onboarding sentence, `/privacy`, the report `pnpm --filter @app/api usage`. Ben updates the Play Data safety form ([store/google-play.md](../store/google-play.md) §4) | |
| 12 | A speaking part for the proven marker | 4 | None | Done: ADR 0027 §2a (from B1: half the level's words said aloud and heard, and the section checkpoint) | |

## What limits the pace

- **Ben's ear** (ADR 0015): rows 3, 7, 9 and 10 add clips. The tooling of ADR 0031 exists since 1.10.53 (`tools/tts-eleven/README.md`, the sampling flow): a whole new unit goes through it, and new lessons still reuse lines that have a clip where they can (`reuse.mjs`).
- **No native reviewer** (ADR 0024): no taught form changes; the first-week phrases are forms the course already teaches (u08, u12, u15).
- **Released units** change only through catch-up lessons (ADR 0023).
