# Staleness check of six audit reports against origin/main (095d2684, 1.9.80)

Reports were written on local main c78e4bbb (1.9.66). Checked read-only in `C:\dev\ArabicLearning-build` (clean origin/main) and with `git diff main origin/main`. Its `generated/content/course.json` was built at 22:36 after the last commit (22:23), so it was used for course statistics.

Verdicts: **STILL** = unchanged and real; **FIXED** = no longer true; **CHANGED** = partly; **DOUBTFUL** = original claim wrong even on old code. "same" = path and line numbers unchanged.

What moved between the two commits that matters here:
- catch-up lessons for u01–u12 (ADR 0023): 166 → 187 lessons, 860 → 978 lexicon items;
- I14: niqqud on addressee prompts;
- I12: recognition exercises show both gender forms;
- speech: start/end earcons, a listening window, "לא שמענו כלום";
- problem-report screenshots;
- speaker tags on texts (ADR 0015 §1b);
- open-items I1, I3, I5, I7, I8, I9, I10, I12, I14, I27 closed; E3 removed.

Untouched between the commits: the Worker (except problem reports), the sync engine, the account feature, the lesson routes, TypeAnswer, WordGloss, checkpoint code, the friends feature and the lexicon of u01–u08 (additions only).

---

## pedagogy-product.md (PED)

| ID | Verdict | origin/main location | Note |
|---|---|---|---|
| PED-01 | STILL | `packages/core/src/engine/checkpoint.ts:17-26`; `Dialogue.tsx:589-597` (SpeakFlow without `hideNative`); `SpeakFlow.tsx:72-74`; `app/checkpoint/[unitId].tsx:90-100` | Every checkpoint learner turn is still `userTask: speak` (u01–u08, u16, u24). The u08 rubric still contains the Arabic answers (`u08/unit.yaml` rubricHe, now about line 167). |
| PED-02 | STILL | content | Worse. On origin/main 127 of 164 lessons with intro cards put every card before the first exercise, and 69 lessons have 7 intro cards in a row. The catch-up lessons follow the same pattern. |
| PED-03 | STILL | `LessonPlayer.tsx:133`; `components/useTranslitFade.ts:23` | `prefs.translit ?? unitSection <= 2` is unchanged. |
| PED-04 | STILL | `tools/tts-azure/generate.mjs:63`; `story/StoryParts.tsx` | Still 26 listen_select prompts of 4+ words; the catch-up lessons added mostly 1–3-word ones. Fix (3), "drop the -10% for ElevenLabs takes", is moot: ElevenLabs takes never go through the Azure prosody. Still m/f voices before u27 (speaker tags give gender only outside characterVoices units). |
| PED-05 | STILL | — | No pattern or transformation drill exists. |
| PED-06 | STILL | — | The recognition side improved: I12 shows both gender forms in recognition (5f224206). Production still resolves addressee forms by the learner's gender. |
| PED-07 | STILL | `ListenSelect.tsx`, `ChoiceList.tsx`, `ArabicChoices.tsx` (no shuffle) | Worse: index 0 is right in 184 of 339 four-option items (54%). Generated exercises shuffle (`practice/generate.ts:372`); authored ones do not. |
| PED-08 | STILL | `FeedbackSheet.tsx` (no mistake text) | `explainHe` is on 264 of 1,588 graded exercises and on 1 of 316 `say_he_to_ar`. |
| PED-09 | STILL | `progress/level.ts:49,78`; `engine/gate.ts:9-25` | — |
| PED-10 | STILL | schema `root` at `content-schema/src/schema.ts:49` | 0 of 978 items set `root`. |
| PED-11 | STILL | `content/course.yaml:33` (u00, no dir) | The ق=א tip still appears first in u13/l3 (and u18/l4). |
| PED-12 | STILL | — | — |
| PED-13 | STILL | — | I21 and I24 are still open. |
| PED-14 | STILL | — | No duration is recorded. |
| PED-15 | STILL | `IntroCard.tsx` | — |
| PED-16 | STILL | `progress/testout.ts:23` (0.95) | — |
| PED-17 | STILL | — | — |
| PED-18 | STILL | `reminder/reminder.ts:16` | — |

## app-data.md (DATA)

| ID | Verdict | origin/main location | Note |
|---|---|---|---|
| DATA-01 | STILL | `data/store/progress.ts:262-280`; `data/sync/engine.ts:162-171` (setSyncState in the apply transaction, no deviceId/cursor re-check); `syncRuntime.ts:215` | Re-traced: `resetProgress` neither stops sync nor bumps the generation, so the in-flight answer writes the head cursor into the reset store. |
| DATA-02 | STILL | `features/account/store.ts:213`; `syncRuntime.ts:265` (the 429 gate exempts only retry and manual) | — |
| DATA-03 | STILL | `data/sync/engine.ts:154-160,170` | — |
| DATA-04 | STILL | `data/sync/engine.ts:166-167`; `sync/rejected.ts` | — |
| DATA-05 | STILL | `data/repo.web.ts` (unchanged) | — |
| DATA-06 | STILL | `store/load.ts`, `sync/clientStats.ts` (now also takes `plannedSections()`), `persist.ts` | Still full re-reads. |
| DATA-07 | STILL | `repo.native.ts:103-121` | — |
| DATA-08 | STILL | — | — |
| DATA-09 | STILL | `features/account/api.ts` | — |
| DATA-10 | STILL | `account/store.ts`; `store/sync.ts` | — |
| DATA-11 | STILL | `features/storage/StorageScreen.tsx:56` | — |
| DATA-12 | STILL | `db/transaction.ts` | — |
| DATA-13 | STILL | — | — |
| DATA-14 | STILL | `store/sync.ts` | — |
| DATA-15 | STILL | `persist.ts:277,446` | — |
| DATA-16 | STILL | same | — |
| DATA-17 | STILL | same | — |
| DATA-18 | STILL | `app/_layout.tsx:60` | The new foreground reminder sync (`_layout.tsx:122`) reads it once per foreground. That part is fine; the selector is unchanged. |
| DATA-19 | STILL | `store/sync.ts:150-153` | — |

## backend.md (API)

Of the Worker files the report cites, only problem reports changed: `routes/problemReports.ts`, `db/schema.ts`, migration 0011, `scripts/reports*.mjs`, README. `routes/sync.ts`, `auth.ts`, `me.ts`, `nudges.ts`, `reports.ts`, `sync/*`, `auth/gate.ts`, `lib/rateLimit.ts`, the sweeps, `assemble-public.mjs`, `wrangler.jsonc`, `.gitattributes` and `packages/sync-protocol` (except problemReport) are byte-identical.

| ID | Verdict | origin/main location | Note |
|---|---|---|---|
| API-01 | STILL | same | — |
| API-02 | STILL | same | — |
| API-03 | STILL | same | — |
| API-04 | STILL | same | — |
| API-05 | STILL | same | The suggested "migration 0011" is now taken (0011_problem_report_screenshots); it would be 0012. |
| API-06 | STILL | same | — |
| API-07 | STILL | same | Account deletion now also cascades to screenshot rows: up to 100 × 400 KB of blob per user. |
| API-08 | STILL | `scripts/reports.mjs` | The script gained screenshot support; it still reads only `problem_reports`. |
| API-09 | STILL | same | — |
| API-10 | STILL | same | — |
| API-11 | STILL | same | — |
| API-12 | STILL | same | — |
| API-13 | STILL | same | — |
| API-14 | STILL | same | — |
| API-15 | STILL | same | — |
| API-16 | STILL | `src/db/schema.ts:4-11` | The header still claims "the size limits of problem reports" as SQL CHECKs. 0008 has none; the new 0011 has one, on screenshot bytes only. |
| API-17 | STILL | same | — |
| API-18 | STILL | `.gitattributes` unchanged; `test/assets.test.ts:31` expects `"FIXTURE\n"` | On origin/main, open-items removed E3 as "the missing fixture step, not CRLF" (615b06ca). That disagrees with the working trees: `scripts/fixtures/packs/audio/u01.fedcba9876543210.bin` is `i/lf w/crlf` in both checkouts and its bytes are `FIXTURE\r\n`, so the test fails on them. A fresh checkout may give LF (attr `eol=lf`). |
| API-19 | STILL | same | — |
| API-20 | STILL | same | — |
| API-21 | STILL | same | — |
| API-22 | STILL | same | — |
| API-23 | STILL | same | — |
| API-24 | STILL | same | — |

## app-screens-ux.md (UX)

| ID | Verdict | origin/main location | Note |
|---|---|---|---|
| UX-01 | STILL | `core/src/text/word-gloss.ts:294` (was 273); `WordsScreen.tsx:41,53`; `PracticeScreen.tsx:26-28`; `data/content.ts:151-152` | Worse. Catch-up lessons behind the frontier (`path.newBefore`, never played) also fall inside `lessonOrder.slice(0, nextIndex)`, so their words count as "learned" too. `playedLessons` excludes them; this function does not. |
| UX-02 | STILL | `account/store.ts:273` | `updateDisplayName` still has no caller. |
| UX-03 | STILL | `profile/ResetProgress.tsx:24-31` | No navigation after the reset. |
| UX-04 | STILL | `friends/InviteLandingScreen.tsx` | No onboarding guard in either layout. |
| UX-05 | STILL | `reminder/reminderLogic.ts:86-87` (was 74-76) | — |
| UX-06 | STILL | `app.json:72` (`privacyPolicyUrl: ""`) | — |
| UX-07 | STILL | `ui/Screen.tsx`, `_layout.tsx` | No `maxWidth` outside `ArabicText`. |
| UX-08 | STILL | `app.json:45` | — |
| UX-09 | STILL | OnboardingScreen unchanged | — |
| UX-10 | STILL | `core/progress/xp.ts` unchanged | — |
| UX-11 | STILL | `reports/ReportHost.tsx:114-115`; ReportToast below it | Still one success style for `failed` and `queued`. |
| UX-12 | STILL | `StorageScreen.tsx:56` | Same issue as DATA-11. |
| UX-13 | STILL | no `app/+not-found.tsx` | — |
| UX-14 | STILL | same | — |
| UX-15 | STILL | same | — |
| UX-16 | STILL | same | — |
| UX-17 | STILL | `continueHero.ts:64-65`; `LearnScreen.tsx:782-787` | — |
| UX-18 | STILL | `LearnScreen.tsx:672-681` | — |
| UX-19 | STILL | same | — |
| UX-20 | STILL | same | The InitError screen spec now exists (`docs/screens/init-error.md`, I8 closed); the English `error.message` remains. |
| UX-21 | STILL | checkpoint route unchanged; `LessonCompleteScreen.tsx:294,338,383` | — |
| UX-22 | STILL | same | — |
| UX-23 | STILL | same | — |
| UX-24 | STILL | `LearnScreen.tsx:826-834` | Also true when an unplayed catch-up lesson lies behind the frontier. |
| UX-25 | STILL | `app/lesson/[id].tsx` unchanged | — |
| UX-26 | STILL | same | — |
| UX-27 | STILL | `LearnScreen.tsx:128` (a11y "רצף: N ימים"), `:363` (`${count} מילים לרענון` in the current-row branch); `LessonCompleteScreen.tsx:175` | The other refresh-row variant (`:324`) already handles 1. |
| UX-28 | STILL | same | — |
| UX-29 | STILL | same | — |
| UX-30 | STILL | same | — |
| UX-31 | STILL | same | — |
| UX-32 | STILL | `LessonCompleteScreen.tsx:140` (was 127) | The rest is unchanged. |
| UX-33 | FIXED | — | The I7 row was deleted (94d93477; I7 work in 5e46821a). |
| KNOWN table | CHANGED | — | I1 (b4456215), I5 (5a8df150), I8 (b484dc50) and I9 (be55fde6) are closed on origin/main. D9 is still open. |

## app-player.md (PLY)

| ID | Verdict | origin/main location | Note |
|---|---|---|---|
| PLY-01 | STILL | `app/lesson/[id].tsx:19-21,34`; `data/store/reviewStep.ts` (memo per minute, `now`-dependent pressure) | The route still re-evaluates the gate live. |
| PLY-02 | STILL | `exercises/Speak.tsx:93-148` (`hideNative={!revealed}` at 140, `takeHint` at 133); `core/engine/session.ts:718-721` (`self` → hard only for `say_he_to_ar`); `FeedbackSheet.tsx:141` | `docs/screens/lesson-player.md:165` still says the reveal does not change the grade. |
| PLY-03 | STILL | `SpeakFlow.tsx:91,97` ("בודקים מיקרופון…"), SttPanel `158-260` (self-check only after a miss; new `starting` state has none either), Recorder `370-400` (`rec.failed` at 380), RecallFlow `488` | — |
| PLY-04 | STILL | `features/speech/engine.ts:82-99` (unchanged, no time-out) | — |
| PLY-05 | CHANGED (mostly fixed) | `features/audio/useArabicAudio.ts:226-252` (`playEarcon` calls `stopClip()`); `listenCues.ts`; `useSpeechCheck.ts:453`, `useMicRecording.ts:138` await `cueBeforeListening()` | Since b5df7e11 / 78b27ec5, opening the mic stops a playing model clip whenever audio is on. Still open: the speaker buttons stay live while listening, so a tap during listening can still feed the clip in. |
| PLY-06 | STILL | `exercises/TypeAnswer.tsx:79` (`emit(t, mode)`) | — |
| PLY-07 | STILL | `components/WordGloss.tsx:198` | Worse: 429 promptHe / situationHe / meaningHe lines now contain braces (389 before). Prompts like «מה {שְׁלוֹמְךָ|שְׁלוֹמֵךְ}?» still contain `{`, so they still lose glosses. |
| PLY-08 | STILL | `core/engine/answers.ts:589` (was 557); `useArabicAudio.ts:92-106` (bare string → `heTranslit: ''`); `tts/ttsKey.ts:56-58` | Re-traced: a non-lexicon sentence string is keyed on raw Arabic, so no clip matches. |
| PLY-09 | STILL | `LessonPlayer.tsx:495-504` | — |
| PLY-10 | STILL | `LessonPlayer.tsx:478,486` | — |
| PLY-11 | STILL | `LessonPlayer.tsx:282` | — |
| PLY-12 | CHANGED | `useSpeechCheck.ts:57,197-211,385`; `SpeakFlow.tsx:54-58,465-469` | Fixed part: `no-speech` / `speech-timeout` now return to idle with "לא שמענו כלום…" (`heardNothing`) and fall back only after repeated empty runs. Still open: `fellBack` is per component, so a denied permission or network errors cost a dead tap on every speak exercise. |
| PLY-13 | STILL | `SpeakFlow.tsx:111-126` | Extracted into `Heard`; the logic is unchanged. |
| PLY-14 | STILL | Dialogue and Story unchanged | — |
| PLY-15 | STILL | `FeedbackSheet.tsx:84,105` | — |
| PLY-16 | STILL | `exercises/FillGap.tsx:34` | — |
| PLY-17 | STILL | TileBuilder (FocusPressable added, still no per-tile labels), FillGap, Dialogue, AudioButton | — |
| PLY-18 | STILL | `SpeakFlow.tsx:520-522` | The cant-speak link is still shown after `revealed`. |
| PLY-19 | STILL | `useArabicAudio.ts` | — |
| PLY-20 | CHANGED | — | New tests: `features/audio/listenWindow.test.ts`, `features/speech/transcript.test.ts`. Still untested: locale, `recordAttempt`, `markWords`, clip ownership, player flow. |
| PLY-21 | STILL | `docs/screens/lesson-player.md:165` (reveal), `:250` (expo-speech fallback), `:264,309` ("כמעט שם"), `:131,341` ("שימו לב"), `:323` ("לא מומש") | New mismatch: `:295` says there are no sound effects at all, but the mic earcons now exist. |
| PLY-22 | CHANGED | — | I14 is closed on origin/main and the niqqud prompts fixed most identical halves. Three remain: `u01/l3.yaml:96` and `u02/l2.yaml:78` «אני {בסדר|בסדר}», `u16/l4.yaml:113` «אני {חולה|חולה}». The hint loss itself is PLY-07. |
| PLY-23 | STILL | `LessonPlayer.tsx:466-504` | — |
| PLY-24 | STILL | `GrammarTip.tsx:18`, `TipCard.tsx:14` | — |
| PLY-25 | STILL | `PracticeScreen.tsx:43-53,145,156` | — |
| PLY-26 | STILL | `SpeakFlow.tsx:184-201` | `keep()` still runs 600 ms after the result. |
| PLY-27 | STILL | same | — |

## curriculum-u01-u08.md (CA)

Edits to existing u01–u08 files: speaker tags; the I14 niqqud on prompts; "(פונים לגבר/לאישה)" removed from prompts that name the character; two u02/l5 dialogue lines turned into `say` lines; new catch-up lessons (u01–u02 l6, u05 l6, u06 l6–l7, u07 l6–l8, u08 l6–l7) with lexicon additions only.

| ID | Verdict | origin/main location | Note |
|---|---|---|---|
| CA-01 | STILL | lexicon unchanged | Worse: the cited undotted spellings now occur 161 times in units and lexicon (132 before), because the catch-up lessons reuse them. |
| CA-02 | STILL | `u03/l2.yaml:93-102` (no `alsoAccept`), `u04/l4.yaml:133-142`, `u08/l3.yaml:162-171`, `u03/l1.yaml:84-88` | — |
| CA-03 | STILL | `u03/unit.yaml:56` | — |
| CA-04 | STILL | `u06/l1.yaml:33` | — |
| CA-05 | STILL | `u05/unit.yaml:53` (was 48); `items.u05.yaml:318` | — |
| CA-06 | STILL | u06 lessons unchanged; `u06/unit.yaml:98,108` (was 83,93) | — |
| CA-07 | STILL | `items.u07.yaml:314-316` | `c.mashallah` he is still «ברוך השם», «איזה יופי». |
| CA-08 | STILL | `u01/l5.yaml:175-260` (was 170-255) | Dialogue unchanged. |
| CA-09 | STILL | `u02/l5.yaml:277-301` (was 275-299) | The ending is still تشرّفنا يا سميرة → الله يسلمَك. The two earlier learner lines became `say` lines. |
| CA-10 | STILL | `items.u03.yaml:383-401`; `u03/l3.yaml:44` | — |
| CA-11 | STILL | `items.u07.yaml:107,185,200,392`; `items.u06.yaml:22,63,165,185` | Tiers 5 and 4 as reported; ADR 0008 §2 confirms 1 = core, 5 = rare. |
| CA-12 | CHANGED | — | The KNOWN I14 part is fixed: u01/l4, u02/l5, u01/l5 and u07/l2 prompts now carry niqqud (שְׁלוֹמְךָ\|שְׁלוֹמֵךְ etc.). The NEW part stays: `byGender` on kbeer / zghir / mitjawwiz, and `c.shu_bta3mal` he[0] masculine. |
| CA-13 | STILL | `u05/unit.yaml:10`; `u04/l5.yaml:81` | — |
| CA-14 | STILL | `u06/l5.yaml:146-151` | — |
| CA-15 | STILL | `u03/l1.yaml:31`, `u03/l3.yaml:44`, `u04/l2.yaml:42` | 3 hits. |
| CA-16 | STILL | `u08/l2.yaml:49`, `items.u08.yaml:355`, `items.u04.yaml:325`, `u02/unit.yaml:120` (was 115) | — |
| CA-17 | STILL | `u02/l5.yaml:135` | — |
| CA-18 | STILL | `u01/l2.yaml:81`, `u03/l2.yaml:75` | — |
| CA-19 | STILL | `items.yaml:705-718` | — |
| CA-20 | STILL | u04/l3, u04/l5, u05/l3, u05/l5 | Not touched. |
| CA-21 | STILL | `u08/l5.yaml:142-158` | The report's lines 268-282 were wrong even on the old file (the exercise was at 141-155 there). The only change is `speaker: karim`; `expected` is still only `بدّي قهوة`. |
| CA-22 | STILL | `u08/unit.yaml:114-155` (was 103-144) | — |
| CA-23 | STILL | `u06/unit.yaml:120-130` (was 105-115); `u06/l5.yaml:230-246` | — |
| CA-24 | STILL | `u07/unit.yaml:117` (was 95) | — |
| CA-25 | STILL | `items.u07.yaml:416-440` | K28 is still open. |
| CA-26 | STILL | `u01/l3.yaml:29-31` | — |
| CA-27 | STILL | `u04/l4.yaml:82-87,153-157`; `u04/l5.yaml:126-142` | — |
| CA-28 | STILL | `u02/l4.yaml:157` (was 155) | — |
| CA-29 | STILL | same | — |
| CA-30 | STILL | `u08/unit.yaml:70` (was 61) | — |
| CA-31 | STILL | `u05/l3.yaml:146-148` | — |
| CA-32 | STILL | `docs/curriculum/audit/native-review.md:110-112` | — |
| CA-33 | STILL | `docs/curriculum/u01-u08.md` unchanged | — |
| CA-34 | STILL | — | — |
| CA-35 | STILL | `u07/l4.yaml:30-37` | — |
| CA-36 | STILL | `u04/l4.yaml:49-60` | — |
| CA-37 | STILL | `items.u07.yaml:328` | — |
| CA-38 | STILL | `u07/l4.yaml:71-80` | — |
| CA-39 | STILL | `u02/l1.yaml:40` tip bodyHe (was 38; the report's 154 was off) | The text is unchanged. |
| CA-40 | STILL | `u02/l5.yaml:1` | — |

Improvement idea 10 of the CA report (ADR 0021 `say` lines in u02/l5) is done for u02/l5 (192a36c4). u01/l5 still has none.
