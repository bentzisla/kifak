# Open items

The one place for everything that is **not fixed or not decided yet**: owner decisions, native-speaker checks, audio waiting for Ben's ear, learner reports left open, proposed improvements and known gaps. Started 2026-10-17.

**Rules for every session and agent:** when you leave something unfixed or undecided (a skipped finding, a "needs native check", a report you did not handle, a follow-up you noticed), add a row here in the same PR. When you fix or decide one, delete its row in the PR that does it (git history keeps the record). One row per item, newest last in its section; say where it is and what would close it. Details stay in the linked source; this file is the index.

## 1. Owner decisions

| ID | Question | Options / recommendation | Source |
|---|---|---|---|
| D8 | UI redesign character art (R9): nine characters are in the app since 1.9.51, all with five states (idle, happy, empathetic, talking, celebrate) since 1.9.57, from Ben's Gemini images cut out with `tools/char-art`. Still open: a native speaker's check of cultural fit (Umm Samir's and Dr. Nadia's head covering left out until then). | Close when a native speaker has looked at the cast: Ben shows it to his teacher (decided 2026-10-23). | [plans/2026-10-ui-redesign.md](plans/2026-10-ui-redesign.md) §5.1 |

| D9 | "What's new" reads like a developer log: 92 versions between 2026-10-10 and 10-22 (up to 12 a day), items about UI internals ("לכפתור יש מסגרת וחץ"), a pop-up after every update on Learn (`features/learn/WhatsNew.tsx`), every version expanded at the bottom of Settings. Ben keeps it as it is while the app is in development (2026-10-22). | Before a public release: a pop-up only for changes a learner feels (a new unit, a new feature), one learner-language sentence each; Settings shows the last five versions collapsed; button "סגירה" (recommended). Or "What's new" for content only, batched per week, the full log moved to docs. | [vibe-coded audit](https://claude.ai/artifact/G1hMtYowTdNEKzyXCxCT8X) finding 3 |
| D10 | "To eat" in the 2nd person: the teacher wrote بدّك توكُل (tōkol); the course teaches تاكل / تاكلي (and آكل for "I"), in about 100 lines of u09, u16, u19, u20 and u23-u26. Ben is checking with her (2026-10-23). | If she confirms توكل: change it (and probably the 1st person to اوكل; ask her), keep تاكل as hear-also, and make ElevenLabs takes for every changed line. | [teacher notes](curriculum/audit/native-teacher-2026-10-23.md) |
| D11 | Other places where the teacher writes differently from the course, still undecided: فش / مفش vs ما في ("there isn't"); the ش negation (بحكيش, مكنش) as an alternative; دار ("apartment, home") next to شقة / بيت; محلّ ("place") next to مكان; spelling كثير vs كتير and إسم vs اسم (spelling only, no audio change); أدّيش vs قدّيش (the course writes ق by rule). | Recommendation: add فش, the ش forms, دار and محلّ as hear-also; change the spelling to كثير and إسم; keep قدّيش. | [teacher notes](curriculum/audit/native-teacher-2026-10-23.md) |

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
| K36 | The A1–A2 level word list (ADR 0022, drafted 2026-10-24): are the levels right, which basic words are missing from it, and are the taught forms the teacher's (e.g. صاحب vs رفيق, أواعي, كندرة, بسّة, ضو, جنينة, تعرّف على)? Then draft B1's list before U33 is written. Ben 2026-10-24: no teacher review for now; the catch-up lessons go ahead on the draft. | `content/reference/level-vocab.yaml` |

## 3. Audio waiting for Ben's ear

| ID | What | Where / how to close |
|---|---|---|
| A2 | u21.l4 `أروح` (in رح أروح) is read as "arwaah". | ElevenLabs retake with a respelling row. |
| A3 | Lines deliberately left on Azure in the ElevenLabs units (u17 3, u18 1, u21 1, u22 2, u23 8 (`شو بدّك` m is a doubt, plan §14), plus `طبخت غدا وأكلت.` from the Karim batch) and units not started (u20, u24 and Sections 1–2). | [ElevenLabs plan](plans/2026-10-elevenlabs-tts.md) §12, ADR 0015 |
| A5 | New story-answer lines (1.9.44, u09–u24 `l6` `speak_respond`, played by "הצגת תשובה") have Azure clips only; u20 and u24 lines join A3, u17–u19 and u21–u23 need ElevenLabs takes. | `tools/tts-eleven/lines.mjs` for those units |
| A4 | Section 4 (ADR 0015 §5a, ElevenLabs only): u25-u29 are released (1.9.40, 1.9.61-1.9.64); u30-u32 are written and reviewed on the `section4` branch with first takes ready (`tts-samples/section4/u30-mark.html` … `u32-mark.html`, character voices of ADR 0015 §1a); each unit ships after Ben hears it (the gate test blocks a unit with a missing or unapplied clip). | [ElevenLabs plan](plans/2026-10-elevenlabs-tts.md) §15 |

## 4. Learner reports left open

Pulled with the `triage-reports` skill; a report is marked handled only after its fix ships (or Ben says so).

| Report | Problem | Status |
|---|---|---|
| u21.l4 match_pairs (×2) | أروح read as "arwaah". | A2. |
| u17.l5 dialogue | "More than two speakers in the story." | Not reproduced in current content; watch. |
| u02.l2 speak (web) | Note about the dagesh in الناصرة (אִנַּאצְרַה). | The transliteration is right; unclear what was wrong; watch. |
| review speak_respond (1.9.58, unclear) | No note; the question was أنا مريض. كنت في المستشفى. | Not triaged yet. |
| u25.l5 tile_build #5 (×2, 1.9.55, unclear) | No note; "אפשר את החשבון, בבקשה? (מדברים עם גבר…)". | Not triaged yet. |
| u25.l5 listen_type #9 (1.9.55, marked_wrong) | الله يخلّيك typed and marked wrong. | Not triaged yet. |
| u25.l4 type_ar #16 (1.9.52) | "Why is زمان اشتغلت هون not accepted?" for "פעם עבדתי כאן". | Not triaged yet. |
| u25.l2 what_would_you_say #7 (1.9.49) | Suggestion: prefix a literal translation with "מילולית:". | Not triaged yet. |
| u25.l1 warm-up translate_select (1.9.40, display) | The "short review" and "previous card" labels look the same. | Not triaged yet. |
| /words (1.9.49, display) | The filters are not clear. | Not triaged yet. |
| u24.l5 dialogue #10 (1.9.29) | The text says شو قال but the clip ends with الدكتور. | Not triaged yet. |
| u24.l2 tip_card (1.9.29) | Suggestion: new words in another colour. | Not triaged yet. |
| review type_ar (1.9.18, marked_wrong) | رح أجي for "אני אבוא" marked wrong. | Not triaged yet. |
| u23.l1 warm-up listen_select (1.9.18, audio) | ناوي أروح sounds MSA. | Not triaged yet; with A2 (أروح). |
| u22.l5 type_ar #11 (1.9.16, marked_wrong) | The learner's word order for "פעם היו כאן הרבה אנשים". | Native check N4. |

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
| I22 | ADR 0016 §5 "fun that teaches" candidates, each needing its own brief: illustrated characters in dialogues/stories/feedback, optional sound effects, celebrations at real milestones, ability achievements ("first conversation"), fluency drills on latency grades, a no-hints mastery challenge per unit, playful exercise forms (unscramble a conversation, minimal-pair listening games). | [ADR 0016](adr/0016-teacher-not-game.md) §5 |
| I12 | Learner-gendered recognition items whose ending marks the addressee were left as they are (display and audio only, the learner never says them): match pairs and distractor options with `لو سمحت/سمحتِ`, `تفضّل/ي`, `عندَك/عندِك`, `بتعمل/ي`, `بتشتغل/ي`, `تعال/ي` (u01.l1, u03.l3, u03.l5, u04.l5, u08.l1, u10.l5, u12.l1). Name a character there too if a learner reports it. | sweep of report classes 2026-10-17 |

| I14 | ADR 0017 `say_he_to_ar`: code done (schema v3, player, engine, generated reviews); **every unit converted 2026-10-18** (ADR 0019 §1: 218 exercises in u01–u24: 9–12 per unit in u01–u16 with about a third recalling earlier units, 7–8 per unit in u17–u24 from the unit-by-unit rollout (PRs 117, 128, 130, 133), about a third recalling earlier units, targets copied verbatim, coverage now a validator error). **Web e2e:** every lesson u01–u24 played correct on 1.9.24 (2026-10-19, `E2E_LESSONS`). **Still open:** Ben reads the new Hebrew prompts (several carry "(פונים לגבר)" or identical `{m|f}` halves, e.g. "מה {שלומך|שלומך}?"); a phone check of the feel. | [adr/0017](adr/0017-say-he-to-ar.md) §9, [adr/0019](adr/0019-recall-and-review-capacity.md) §1 |
| I20 | The full web e2e (`E2E_UNITS` u01–u22, 2026-10-18) passed u01–u12, then at u13.l6 found the lesson-complete screen where the speak_respond should be; every u13–u22 lesson passes when opened directly (`E2E_LESSONS`). Find what state the long run carries into u13.l6. | e2e course.web.mjs |
| I21 | Build ADR 0018 (accepted 2026-10-18). Step 1 is done (1.9.19, schema v4: mistake types and `contrast` on `ReviewEntry`, confusion pairs and contrast exercises, `remedyFor` cards in the next lesson with Units 22 and 23 linked as the pilot, the "קשות לך" words filter, "עזר לי / לא הבנתי" kept on the device); deploy the Worker before or with that release, or other devices never get the pairs (it strips the new fields). Step 2: Worker `/v1/learning-stats`, Settings opt-in after the first unit, privacy policy first, sending the card presses step 1 keeps (`card_feedback`). Step 3: weekly course-health agent with an Artifact report. Link more units' cards with `remedyFor` once the pilot is judged. | [adr/0018](adr/0018-learning-signals.md) §8 |
| I24 | ADR 0019 §5: predicted R on ADR 0018's learning statistics and a calibration line in the course-health report; with ADR 0018 steps 2–3. | [adr/0019](adr/0019-recall-and-review-capacity.md) §5 |
| I25 | Tier 2 stays furthest below its retention target in every simulated scenario (39–74% below 0.93): its target is close to tier 1's while its warm-up weight is flattened. Re-check a few weeks after 1.9.22 (ADR 0019 §2–§4) ships. | review of 2026-10-18 |
| I27 | ADR 0016 package 4 ("הקול שלך"): with the speech recognizer on, the unit's final `speak_respond` asks it to keep its audio (`recordingOptions.persist`, which on Android 13+ feeds the recognizer from the app's own microphone source). Not tried on a phone yet: check on the phone that recognition there still works as before and that the card plays the kept recording; a failure falls back to record & compare and turns keeping off for the app session. | `features/speech/useSpeechCheck.ts`, [profile.md](screens/profile.md) §3 |
| I29 | UI redesign R10 left two motion items: the tile flying to the answer line and back (`spring.settle`; needs measuring both rows, then a Reanimated or Animated layout move that never strands the touch target, see FeedbackSheet) and the check of every R7–R10 motion on a low-end Android phone (frame drops on tiles, sheets and the exercise change). Done = tile flight shipped behind reduce-motion, and Ben has played a lesson on the phone without stutter. | UI redesign R10 (plan §4.4) |
| I31 | ADR 0021 dialogue `say` lines (1.9.65): the coverage warning still fires for u01.l5, u02.l5, u25.l3, u26.l3, u26.l5, u27.l5 and the new u28–u29; the typed (speaking off) and real-microphone paths were tested only in unit tests; Ben to confirm two calls of the build: a missed `say` line re-queues the whole dialogue (ADR 0021 §3), and at most 2 `say` lines per dialogue. | [adr/0021](adr/0021-dialogue-recall-lines.md) |
| I32 | ADR 0022/0023: 263 A1–A2 words the course does not teach (152 from the first sweep, 111 more from an independent blind list), each waiting for a catch-up lesson in the released unit it belongs to (`catchUp`; * = A1). Write the lessons earliest unit first, each with ElevenLabs takes Ben picks, and turn the word's `catchUp` into `items`: **U01** السلام عليكم* وعليكم السلام* · **U02** مدينة* بلاد ساكن تعرّف · **U05** بين فوق بالنصّ بوسطة مكتبة · **U06** كم* ألف ميتين تلتمية أربعمية خمسمية ستّمية سبعمية تمنمية تسعمية ألفين مليون سعر · **U07** هدول* هداك هديك هدوليك زلمة* مرة* صاحب* جوز* مرتي* بيبي عمر إبن عمّ حفيد · **U08** أيّ كمان مرّة* حدا* كلمة سؤال سأل جملة جواب شرح · **U09** جاج سمك صحن كبّاية معلقة شوكة سكّينة فلافل كعكة حامي* عجب · **U10** تلت شنطة أواعي كندرة قميص خضرة فواكه اشترى* باع دفع أخد* جاب حمل سوبرماركت برتقان كاش ببلاش · **U11** تقريباً تلاتين أربعين دقيقة* شهر* العصر كانون مرّتين تاريخ نهار* · **U12** دايماً* أحياناً كل* جامعة* لغة موسيقى لعبة صحي قام تعلّم علّم قرا غنّى ركض محامي شرطي طبّاخ بيّاع موظّف تلميذ ملعب امتحان وظيفة كورة حضر ربح خسر · **U13** لوين* لحدّ بسرعة مطار طريق بسكليت قطار زحمة مشي ركب طيّارة أزمة ساق · **U14** تحت برّا جنينة تلفزيون ضو كتاب* ورقة قلم غرض بسّة نضيف وسخ جاهز مفتوح مسكّر حطّ سكّر غسل لقي خلّص نضّف أوضة نوم أرض ثلّاجة صابون طفى · **U15** عن فاضي · **U16** دينة وجّ حسّ ضحك بكى خاف مناخير إصبع جسم رشح قحّة إسعاف معصّب مشتاق فرحان مرتاح · **U17** انبسط تمشّى · **U18** ترك · **U19** أبداً ما حدا كلّ إشي تذكّر خسارة · **U20** يا ريت أوّل مبارح الشتا الربيع الخريف جبل فندق الطقس شتا شمس علطول غيم هوا تلج شتّى قرّر · **U21** حوالين أكتر أقلّ نفس شبّ أصفر بشع سريع بطيء مختلف قوي غني لبس اختار فرجى انتقل عمارة بنطلون فستان جاكيت كنزة جرابات طاقية نظّارات برتقاني زهري خفيف تقيل عادي مريح غريب · **U22** لحالي كلّهم بعض ختيار عادةً عاش انولد · **U23** سهل صعب مهمّ جرّب محتاج مفروض استعمل · **U24** بدال لو حتّى تالت العالم بلّش مشان لهيك رابع خامس سادس سابع تامن تاسع عاشر كمّل · **U26** ضيف ضلّ عزم · **U28** مزبوط صدّق مثلاً · **U29** إذا غيّر مش مهمّ مش مشكلة. | `content/reference/level-vocab.yaml`, [ADR 0023](adr/0023-catch-up-lessons.md) |

## 6. Known gaps and environment

| ID | Gap | Note |
|---|---|---|
| E1 | GitHub Actions is blocked by the account's billing: CI never runs; the gate is the local four-part check. | `.github/workflows/ci.yml` |
| E2 | Windows Defender real-time scanning slows builds; exclusions need admin. | memory, tools/phone-build |
| E3 | `backend/api/test/assets.test.ts` fails on Windows checkouts (CRLF in fixtures). | dev quirks |
| E4 | Validator warnings: 197 (heTranslit mismatches and unknown stems), never errors. | `node tools/validate-content/index.mjs content` |
| E5 | iOS Google sign-in still registers the placeholder `REPLACE_WITH_IOS_CLIENT_ID` URL scheme (`apps/mobile/app.json`); harmless on Android. Ben 2026-10-23: iOS comes later, not now. | Set the real iOS client id before the first iOS build (audit M14). |
