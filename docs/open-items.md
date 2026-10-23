# Open items

The one place for everything that is **not fixed or not decided yet**: owner decisions, native-speaker checks, audio waiting for Ben's ear, learner reports left open, proposed improvements and known gaps. Started 2026-10-17.

**Rules for every session and agent:** when you leave something unfixed or undecided (a skipped finding, a "needs native check", a report you did not handle, a follow-up you noticed), add a row here in the same PR. When you fix or decide one, delete its row in the PR that does it (git history keeps the record). One row per item, newest last in its section; say where it is and what would close it. Details stay in the linked source; this file is the index.

## 1. Owner decisions

| ID | Question | Options / recommendation | Source |
|---|---|---|---|
| D1 | FSRS short-term steps: a first `good` makes a card due in 10 min; ADR 0012 assumes days. | Turn short-term steps off (`enable_short_term: false`) and rerun the sims (recommended), or amend ADR 0012. | [audit §3](plans/2026-10-audit.md), C3 |
| D2 | "`again` for the items the diff blames" (ADR 0008 §1) is not implemented. | Implement (recommended) or amend ADR 0008. | audit §3, C5 |
| D5 | CLAUDE.md says UI copy has i18n keys; the app hard-codes Hebrew in components. | Amend the sentence now, add i18n when English UI starts (recommended). | audit §3 |
| D6 | Backdated sessions can fake a streak that friends see. | Accept the risk in an ADR for now (recommended) or reject old `createdAt` on the server. | audit §3, B7 |
| D7 | Onboarding spec (7 steps, notification step) vs the 4-step screen. | Keep the 4 steps and add one reminder prompt at the end (recommended). | audit §3, [screens/onboarding.md](screens/onboarding.md) |
| P1 | The onboarding choice "from zero" does nothing: Section 0 has no content and `buildPath` ignores `includeSection0`. | Build Section 0, or drop the choice. | docs pass 2026-10-15, [01-product-spec](01-product-spec.md) |
| P2 | Only U01–U08, U16 and U24 have a checkpoint. | Add checkpoints to the other units, or document why not. | docs pass 2026-10-15 |
| P4 | Google ID tokens are verified without a nonce / `azp` check (matches ADR 0007, leaves a one-hour replay window). | Add a nonce and record it in the ADR. | audit B11 |
| P5 | iOS Google sign-in registers the placeholder `REPLACE_WITH_IOS_CLIENT_ID` URL scheme. | Set the real iOS client id before any iOS build. | audit M14 |
| P6 | Dialogue `say` lines: a user turn that shows only `hintHe` (recall inside a conversation). | A separate ADR after the ADR 0017 pilot. | [adr/0017](adr/0017-say-he-to-ar.md) decision 6 |
| D8 | UI redesign character art (R9): nine characters are in the app since 1.9.51, all with five states (idle, happy, empathetic, talking, celebrate) since 1.9.57, from Ben's Gemini images cut out with `tools/char-art`. Still open: a native speaker's check of cultural fit (Umm Samir's and Dr. Nadia's head covering left out until then). | Close when a native speaker has looked at the cast. | [plans/2026-10-ui-redesign.md](plans/2026-10-ui-redesign.md) §5.1 |

| D9 | "What's new" reads like a developer log: 92 versions between 2026-10-10 and 10-22 (up to 12 a day), items about UI internals ("לכפתור יש מסגרת וחץ"), a pop-up after every update on Learn (`features/learn/WhatsNew.tsx`), every version expanded at the bottom of Settings. Ben keeps it as it is while the app is in development (2026-10-22). | Before a public release: a pop-up only for changes a learner feels (a new unit, a new feature), one learner-language sentence each; Settings shows the last five versions collapsed; button "סגירה" (recommended). Or "What's new" for content only, batched per week, the full log moved to docs. | [vibe-coded audit](https://claude.ai/artifact/G1hMtYowTdNEKzyXCxCT8X) finding 3 |

## 2. Native-speaker checks

Nothing here is `native_approved`; every lexicon item stays `draft` until a native reviewer signs it off (CLAUDE.md rule 5).

| ID | What to check | Where |
|---|---|---|
| K8 | Everyday "evening": عشيّة vs المسا; the u01 tip says مسا survives only in the greeting. | u01/l3 tip; audit K8 |
| K11 | Gloss of ماشي الحال ("so-so" vs "סבבה"). | `content/lexicon/items.yaml` `c.mashi_elhal` |
| K12 | جوّال vs موبايل / خلوي as the main word for a mobile phone. | u04, `w.jawwal` |
| K13 | `في` = "in" is used but never taught; is `بـ` the heard form? | u09–u12 |
| K17 | الاثنين spelling (التنين / الاتنين?); hard g in إنجليزي. | items.u11 `w.elitnen`, items.u12 `w.inglizi` |
| K19 | `arVocalized` (full niqqud, docs/04 §3.3) is missing on u02–u12 items; u12 conjugation has no plurals though §5 says "full". | lexicon u02–u12; docs/04 |
| K22 | المحطّة مش بعيد vs مش بعيدة. | u13 l3, l5, l6 |
| K25 | الأسبوع الجاي في الصيف. شو ناوي؟ reads as nonsense. | u20/l5 |
| K27 | زعلان glossed "מוטרד"; upset/offended/sad? | items.u16, u16/l3, l5 |
| K28 | ة after ر as -e or -a (شاطرة; دوشة is -e, teacher 2026-10-23) and kubutz in دوّار, سوّاق; the ElevenLabs respelling follows the current -e. | items.u13, u15, u21 |
| K30 | سودا (ū or o), وقف هون translit, بتشتغلي, عليكِ, qamats in قال. | items.u13, u14, u18, u21; u22/l3 |
| K34 | شقة … قريب agreement; Samira called a nurse though she is a nursing student. | u21/l6; u16/l5, u23/l6 |
| N1 | Composed `answersTranslit` forms: תְּדַח'ֵּנִי, וּפַגְ'אַה / וּצַארַת. | u23/l4, u24/l4 |
| N2 | u22.l4 headline became الناس كانوا شاطرين (no room for a new item); bring back طيّبين later? | u22/unit.yaml TODO |
| N3 | Respelling-table rows marked `"heard": false` (guesses nobody listened to yet). | `tools/tts-eleven/respell.json` |
| N4 | Word order `زمان كان في هون ناس كتير` ("there were many people here once"), typed by a learner (report 2026-10-19, then a `type_ar`). Accepted today: `…في ناس كتير هون` and `…هون في ناس كتير`. Is `في هون ناس كتير` natural too? If so, add it to `alsoAccept`. | u22/l5, exercise 11 (now `say_he_to_ar`) |
| N5 | "לא כואב לי" with no subject: is it ما بوجعني (default masculine "it") or ما بتوجعني, or both? Ben marked the exercise "none correct" (report 2026-10-20, 1.9.29). Since 1.9.50 a generated review of an "A / B" chunk asks for its first form (the one its clip says) with that form's Hebrew. Ben decided on 2026-10-21 that the generic "לא כואב לי", "מה זה?" and "מי זה?" accept the feminine form too (`acceptedVariants` of c.ma_booja3ni, c.shu_hada, c.meen_hada, so authored u08 exercises do as well), and that "עליו", "בתוכה", "אצל הרופא" and the u17–u18 verbs ("נהייתי") accept only their own form. c.ilo is still asked whole (إلو is ألو؟ once normalized). Native check left: is ما بتوجعني natural for "לא כואב לי"? | u24/l4 warm-up `say_he_to_ar` (w2), `c.ma_booja3ni`; `askedForm` in `packages/core/src/practice/generate.ts` |
| N6 | The story closing questions now expect one short sentence (rewritten 2026-10-20, 1.9.44); the new answer lines are recombined from each story's own sentences (e.g. لأ، جودي مش مريضة., الموعد يوم السبت قبل الظهر., سميرة رح تروح على البحر.). Check they are natural answers to the spoken question. | u09–u24 `l6.yaml`, last exercise |
| K35 | u25 (Section 4, first unit): 16 open questions in `docs/curriculum/u25.md` §11 (e.g. `يعطيكِ` vs `يعطيكي`, `على السلامة` as ʕas-salāme, `ينعم` yinʕim/yinʕam, the reply to `سفرة دايمة`, `تكرم`, `دوام` vs `شيفت`), plus the new character `dr_nadia` (T1, provisional). | `docs/curriculum/u25.md`, `content/units/u25-greetings-courtesy/` |
| N7 | Which form of the thank-you for cooking should be the main one: `تسلم إيدك` (taught in u25.l2) or `يسلمو إيديك` / `يسلمو إيدك` / `يسلمو`? A learner asked "isn't it يسلمو?" (report 2026-10-21, 1.9.49). Since 1.9.52 the three `يسلمو …` forms are `acceptedVariants` and `hearAlso` of `c.tislam_iidak`; the taught form is unchanged. Also: is `يسلمو` alone right as thanks for food, or only with إيد(يـ)ك? Ben's teacher (2026-10-23) gives يسلمو إيديك / إيديكِ and never تسلم إيدك ([notes](curriculum/audit/native-teacher-2026-10-23.md)). | `content/lexicon/items.u25.yaml` `c.tislam_iidak`, u25/l2 |

## 3. Audio waiting for Ben's ear

| ID | What | Where / how to close |
|---|---|---|
| A2 | u21.l4 `أروح` (in رح أروح) is read as "arwaah". | ElevenLabs retake with a respelling row. |
| A3 | Lines deliberately left on Azure in the ElevenLabs units (u17 3, u18 1, u21 1, u22 2, u23 8 (`شو بدّك` m is a doubt, plan §14), plus `طبخت غدا وأكلت.` from the Karim batch) and units not started (u20, u24 and Sections 1–2). | [ElevenLabs plan](plans/2026-10-elevenlabs-tts.md) §12, ADR 0015 |
| A5 | New story-answer lines (1.9.44, u09–u24 `l6` `speak_respond`, played by "הצגת תשובה") have Azure clips only; u20 and u24 lines join A3, u17–u19 and u21–u23 need ElevenLabs takes. | `tools/tts-eleven/lines.mjs` for those units |
| A6 | Two lines changed by the teacher review of 2026-10-23 (1.9.59) still play Azure: `هنّي شافوا السوق` (u18.l3; السوق came out as is-sawwa) and `هو كبير، وهنّي كبار.` (u21.l2). Ben heard and rejected every take so far; the other 14 lines are ElevenLabs. | [notes](curriculum/audit/native-teacher-2026-10-23.md); retake with `tools/tts-eleven/retake.mjs` |
| A4 | Section 4 (ADR 0015 §5a, ElevenLabs only): u26-u32 are written and reviewed on the `section4` branch with first takes ready (`tts-samples/section4/u26-mark.html` … `u32-mark.html`); each unit ships after Ben hears it (the gate test blocks a unit with a missing or unapplied clip). | [ElevenLabs plan](plans/2026-10-elevenlabs-tts.md) §15 |
| A7 | Character voices (ADR 0015 §1a, 2026-10-23): in u27–u32 every character and narrator line has a new `char:<id>` key (174 clips), so the first takes of those lines in `tts-samples/section4` (gender voices) no longer apply: rerun `lines.mjs` + `pilot.mjs` per unit with `voices.json` (every voice chosen on 2026-10-23; Rana's Layla is provisional). | `tools/tts-eleven/voices.json`, README "Character voices" |

## 4. Learner reports left open

Pulled with the `triage-reports` skill; a report is marked handled only after its fix ships (or Ben says so).

| Report | Problem | Status |
|---|---|---|
| u21.l4 match_pairs (×2) | أروح read as "arwaah". | A2. |
| u09.l6 warm-up translate_select | The gloss of "הולך" does not fit the sentence. | Fixed in 1.9.31 (ADR 0020: a Hebrew prompt word opens only Arabic of the exercise's own answer). Mark handled once on phones. |
| u19.l3 / u18.l4 warm-ups (×2) | No gloss on tap in translate/listen exercises. | Fixed in 1.9.31 (ADR 0020: an offered "רמז" that grades `hard`; listen_select can show its text). Mark handled once on phones. |
| u17.l5 dialogue | "More than two speakers in the story." | Not reproduced in current content; watch. |
| u02.l2 speak (web) | Note about the dagesh in الناصرة (אִנַּאצְרַה). | The transliteration is right; unclear what was wrong; watch. |
| review type_translit دفتر / type_ar (×2, 1.9.18 Android) | The feedback sheet and the check button stuck mid-screen; "המשך" could not be pressed. | Fixed in 1.9.27 (the sheet's Reanimated `SlideInDown` replaced, as the explanation sheet in f790b1f7; checking closes the keyboard; no keyboard lift during feedback or without a focused field). Mark handled once 1.9.27 is on phones. |
| /lesson-complete (1.9.24) | "סיום" far below, had to scroll. | Fixed in 1.9.27 (fixed bottom bar on every result variant). Mark handled once on phones. |
| /lesson-complete words list (1.9.18) | Huge white space in the first row of the new words. | Fixed in 1.9.27 (a grammar paradigm took the row's whole width; Arabic now at most 60% and wraps). Mark handled once on phones. |
| u22.l6 story (1.9.16 Android) | Story text aligned left. | Fixed in 1.9.27 (`textAlign: 'right'` is drawn left under RTL on Android; `textAlignStart` in story, dialogue, ArabicBlock, WordGloss). Mark handled once on phones. |
| u24.l5 dialogue (1.9.29, stuck) | "What I say jumps to the next message without waiting for me to press continue." | Fixed in 1.9.44: after "I can't speak now" a learner speak line moved on by itself after 300 ms (and every later one in that dialogue); it now shows its text marked "דילגתם על הדיבור" and waits for "הבא" (`e2e:dialogue-skip`). Mark handled once on phones. |
| u24.l4 speak (1.9.29) | "Why is something written, and why is it not what I have to say?" ("שאלו גבר מה קרה לו" over شو صار معك؟). | Fixed in 1.9.44: every `speak` prompt in reported speech (50) now reads "<instruction>: <the shown sentence's meaning>" ("שאלו גבר: מה קרה לך?"); a validator error keeps it so. Mark handled once on phones. |
| u23.l6 speak_respond (1.9.29) | No way to start the answer to the closing question without looking. | Fixed in 1.9.44: all 16 story questions (u09–u24) ask one direct question with the start of the answer in Hebrew ("ענו במשפט אחד: למה כרים איחר? (כי…)") and expect one short sentence. Native check N6, audio A5. Mark handled once on phones. |
| u24.l1 warm-up fill_gap (u21.l4, several_correct) | أزغر / أكبر / أحلى for "…وأختي ___ من أخوي". | The meaning ("…ואחותי קטנה מאחי") is shown in warm-ups too and allows only أزغر. Found and fixed in 1.9.44: with transliteration on, every fill_gap printed the whole sentence's transliteration, answer included; the gap is now blank there too. Ask Ben what read as a second answer if it recurs. |
| u24.l5 type_ar (1.9.29) | صارت تعبان بعد الشغل marked wrong. | Right to be wrong (صارت is "she became"). Class fixed in 1.9.44: a translation without a redundant subject pronoun before a marked verb (صرت تعبان بعد الشغل) is now accepted, exactly. Mark handled once on phones. |
| u24.l4 warm-up say_he_to_ar (1.9.29, none_correct) | "לא כואב לי" with ما بوجعني / ما بتوجعني. | Found and fixed in 1.9.44: the generated review expected both forms of the chunk ("ما بوجعني / ما بتوجعني", 4 words), so either right answer alone was wrong; an answer written "A / B" now accepts A or B (16 such chunks: c.shu_hada, c.meen_hada, c.fiha, c.3aleeh, c.ilo, c.ma_booja3ni, c.3ind_doktor, c.darast, c.li3ibt, c.fataht, c.sabht, c.shribt, c.smi3t, c.haka, c.nimt, c.surt). In 1.9.50 generated reviews of these chunks ask for one form with its own Hebrew ("נהייתי" → صرت, not "נהייתי / הוא נהיה"). Which forms to accept: native check N5. Mark handled once on phones. |

## 5. Proposed improvements (not started)

| ID | Proposal | Source |
|---|---|---|
| I1 | `maxFontSizeMultiplier` and a `minHeight` for buttons: very large system fonts clip fixed-height buttons. | docs/03 pass |
| I3 | Since 1.9.29 cards and the feedback sheet draw no shadow in dark and `Button` has a keyboard focus ring; the explanation sheet still draws `shadowLg` in dark, and other pressables (options, tiles, rows) have no focus ring. | UI redesign R7/R8 |
| I4 | App icon and splash are still the Expo template. | docs/03 pass |
| I5 | Locked path rows: a gentle "finish the current lesson first" message instead of a dead tap. | docs/03 pass |
| I7 | Report sheet: show the reported tip's text so the learner can point at the wrong part. | report u19.l3 (2026-10-12) |
| I8 | Missing screen specs: report sheet, story player UI, What's new, boot InitError. | docs pass 2026-10-15 |
| I9 | Daily reminders are planned 30 days ahead; after 30 days without opening the app they stop. | #101 |
| I10 | A `speak_respond` answer revealed with "הצגת תשובה" before the attempt could grade `hard` (the engine has no hint concept today; the reveal changes nothing in grading). | report u22.l2 (2026-10-17) |
| I22 | ADR 0016 §5 "fun that teaches" candidates, each needing its own brief: illustrated characters in dialogues/stories/feedback, optional sound effects, celebrations at real milestones, ability achievements ("first conversation"), fluency drills on latency grades, a no-hints mastery challenge per unit, playful exercise forms (unscramble a conversation, minimal-pair listening games). | [ADR 0016](adr/0016-teacher-not-game.md) §5 |
| I12 | Learner-gendered recognition items whose ending marks the addressee were left as they are (display and audio only, the learner never says them): match pairs and distractor options with `لو سمحت/سمحتِ`, `تفضّل/ي`, `عندَك/عندِك`, `بتعمل/ي`, `بتشتغل/ي`, `تعال/ي` (u01.l1, u03.l3, u03.l5, u04.l5, u08.l1, u10.l5, u12.l1). Name a character there too if a learner reports it. | sweep of report classes 2026-10-17 |

| I14 | ADR 0017 `say_he_to_ar`: code done (schema v3, player, engine, generated reviews); **every unit converted 2026-10-18** (ADR 0019 §1: 218 exercises in u01–u24: 9–12 per unit in u01–u16 with about a third recalling earlier units, 7–8 per unit in u17–u24 from the unit-by-unit rollout (PRs 117, 128, 130, 133), about a third recalling earlier units, targets copied verbatim, coverage now a validator error). **Web e2e:** every lesson u01–u24 played correct on 1.9.24 (2026-10-19, `E2E_LESSONS`). **Still open:** Ben reads the new Hebrew prompts (several carry "(פונים לגבר)" or identical `{m|f}` halves, e.g. "מה {שלומך|שלומך}?"); a phone check of the feel. | [adr/0017](adr/0017-say-he-to-ar.md) §9, [adr/0019](adr/0019-recall-and-review-capacity.md) §1 |
| I15 | `say_he_to_ar`: after the reveal the learner can say the sentence again for practice ("לנסות שוב"; the retry is not graded). **Done 2026-10-18** (`recallRetry.ts`, player fix after Ben's report). | I14 |
| I17 | A unit test and the test-out pool may now draw `say_he_to_ar` (it is in `PRODUCTION_KINDS`, ADR 0017 §4), although the unit test comment says it is silent. With the mic off it is typed. Check in the pilot that a test with spoken exercises is acceptable. | I14 |
| I18 | `say_he_to_ar` grades only the target's items (`testedItems`), not its `alsoAccept` texts: a learner who says the alternative is credited as if they said the target, and a miss blames the target only. Close enough for the pilot; revisit if `alsoAccept` gets common. | I14 |
| I19 | A gendered `say_he_to_ar` played as typing (`sayHeToArAsTypeAr`) has one flat `answersTranslit` list, so transliteration of either gender's form is accepted and the first form is shown as "the correct answer" whatever the learner's gender (the same limit authored `type_ar` has). | I14 |
| I20 | The full web e2e (`E2E_UNITS` u01–u22, 2026-10-18) passed u01–u12, then at u13.l6 found the lesson-complete screen where the speak_respond should be; every u13–u22 lesson passes when opened directly (`E2E_LESSONS`). Find what state the long run carries into u13.l6. | e2e course.web.mjs |
| I21 | Build ADR 0018 (accepted 2026-10-18). Step 1 is done (1.9.19, schema v4: mistake types and `contrast` on `ReviewEntry`, confusion pairs and contrast exercises, `remedyFor` cards in the next lesson with Units 22 and 23 linked as the pilot, the "קשות לך" words filter, "עזר לי / לא הבנתי" kept on the device); deploy the Worker before or with that release, or other devices never get the pairs (it strips the new fields). Step 2: Worker `/v1/learning-stats`, Settings opt-in after the first unit, privacy policy first, sending the card presses step 1 keeps (`card_feedback`). Step 3: weekly course-health agent with an Artifact report. Link more units' cards with `remedyFor` once the pilot is judged. | [adr/0018](adr/0018-learning-signals.md) §8 |
| I24 | ADR 0019 §5: predicted R on ADR 0018's learning statistics and a calibration line in the course-health report; with ADR 0018 steps 2–3. | [adr/0019](adr/0019-recall-and-review-capacity.md) §5 |
| I25 | Tier 2 stays furthest below its retention target in every simulated scenario (39–74% below 0.93): its target is close to tier 1's while its warm-up weight is flattened. Re-check a few weeks after 1.9.22 (ADR 0019 §2–§4) ships. | review of 2026-10-18 |
| I26 | Several lessons have no listening exercise at all (before and after the say_he_to_ar rollout), e.g. u06.l4–l5, u07.l4, u08.l4, u10.l4, u11.l4, u12.l4, u14.l5, u15.l4–l5, u16.l4–l5, u17.l3, u18.l3, u19.l3, u19.l5, u21.l5. Consider a rule (at least one `listen_*` per lesson). | say_he_to_ar rollout 2026-10-18 |
| I27 | ADR 0016 package 4 ("הקול שלך"): with the speech recognizer on, the unit's final `speak_respond` asks it to keep its audio (`recordingOptions.persist`, which on Android 13+ feeds the recognizer from the app's own microphone source). Not tried on a phone yet: check on the phone that recognition there still works as before and that the card plays the kept recording; a failure falls back to record & compare and turns keeping off for the app session. | `features/speech/useSpeechCheck.ts`, [profile.md](screens/profile.md) §3 |
| I29 | UI redesign R10 left two motion items: the tile flying to the answer line and back (`spring.settle`; needs measuring both rows, then a Reanimated or Animated layout move that never strands the touch target, see FeedbackSheet) and the check of every R7–R10 motion on a low-end Android phone (frame drops on tiles, sheets and the exercise change). Done = tile flight shipped behind reduce-motion, and Ben has played a lesson on the phone without stutter. | UI redesign R10 (plan §4.4) |
| I30 | Optional words in answers. Since 1.9.52 `يوم` before a weekday is optional in typed and spoken answers (`answer-match/optional-words.ts`). Not done, because not clearly safe: a leading `و` ("and": وأنا vs أنا changes the sentence), `اليوم` before a weekday ("today is Thursday" vs the day alone), a leading `يا` + name, `الـ` on a weekday, and the `كلّ` in `كلّ يوم`. Tile builds keep fixed tiles. | PR of 2026-10-21 (reports fixes 3) |

## 6. Known gaps and environment

| ID | Gap | Note |
|---|---|---|
| E1 | GitHub Actions is blocked by the account's billing: CI never runs; the gate is the local four-part check. | `.github/workflows/ci.yml` |
| E2 | Windows Defender real-time scanning slows builds; exclusions need admin. | memory, tools/phone-build |
| E3 | `backend/api/test/assets.test.ts` fails on Windows checkouts (CRLF in fixtures). | dev quirks |
| E4 | Validator warnings: 192 (heTranslit mismatches and unknown stems), never errors. | `node tools/validate-content/index.mjs content` |
