# Open items

The one place for everything that is **not fixed or not decided yet**: owner decisions, audio waiting for Ben's ear, learner reports left open, proposed improvements and known gaps. Started 2026-10-17.

**Rules for every session and agent:** when you leave something unfixed or undecided (a skipped finding, a report you did not handle, a follow-up you noticed), add a row here in the same PR; a question only a native speaker can answer goes to [native-review-backlog.md](native-review-backlog.md) instead. When you fix or decide one, delete its row in the PR that does it (git history keeps the record). One row per item, newest last in its section; say where it is and what would close it. Details stay in the linked source; this file is the index.

## 1. Owner decisions

| ID | Question | Options / recommendation | Source |
|---|---|---|---|
| D9 | "What's new" reads like a developer log: 92 versions between 2026-10-10 and 10-22 (up to 12 a day), items about UI internals ("לכפתור יש מסגרת וחץ"), a pop-up after every update on Learn (`features/learn/WhatsNew.tsx`), every version expanded at the bottom of Settings. Ben keeps it as it is while the app is in development (2026-10-22). | Before a public release: a pop-up only for changes a learner feels (a new unit, a new feature), one learner-language sentence each; Settings shows the last five versions collapsed; button "סגירה" (recommended). Or "What's new" for content only, batched per week, the full log moved to docs. | [vibe-coded audit](https://claude.ai/artifact/G1hMtYowTdNEKzyXCxCT8X) finding 3 |
| D12 | Formulas the learner says to someone else (the K1 class of the 2026-10-25 audit, CC-2002 follow-up): `byGender` picks the form by the learner's gender, but in يعطيك العافية, سلامتك, الله يخلّيك, الله يشفيك, على قلبك, يسلمو إيديك, كيفك, عقبال عندك … the ending follows the listener. A woman's intro card and reviews teach her the -ik form for everyone. Grading is not hurt (a review accepts both forms, and they differ mostly in harakat). The four items whose Hebrew also named the speaker (بوعدك, ما بسمعك, أنا معك, البقيّة بحياتك) are already "A / B" with "(לגבר) / (לאישה)" (wave 1, D1); lesson prompts such as «מה {שלומך\|שלומך}?» (u01.l4, u01.l5, u02.l5, u07.l2; CA-12) still name no listener. | Recommendation: rewrite the remaining formulas the same way ("A / B", Hebrew "… (לגבר) / … (לאישה)"; no clip key changes, the learner hears the masculine clip) and give the lesson prompts a named listener; or keep the learner-gender convention. | docs/audit/2026-10-25-full-scan (CA-12, CC-2002) |
| D13 | Privacy policy contact (Ben): `docs/privacy-policy.md` is a draft (Hebrew and English, 2026-10-26) with a `[[CONTACT]]` placeholder and **[CHECK]** lines (minimum age, backup retention on the plan in use, Android backup). It is not published or linked, and `privacyPolicyUrl` stays empty, until Ben decides who and how learners contact. | Decide the contact (an email address of the project, not a personal one, recommended) and the **[CHECK]** lines; then serve the page from the Worker (`/privacy`), set `privacyPolicyUrl` and add a Settings link (audit SEC-02, DOC-05, UX-06). | [privacy-policy.md](privacy-policy.md) |

## 2. Native-speaker checks

Deferred (Ben, 2026-10-28, [ADR 0024](adr/0024-work-without-a-native-reviewer.md)): every question that needs a native speaker, including the former rows K8–K36, N1–N7 and the decisions D8, D10, D11 (same ids), is in [native-review-backlog.md](native-review-backlog.md). Add new native questions there, not here.

## 3. Audio waiting for Ben's ear

| ID | What | Where / how to close |
|---|---|---|
| A2 | u21.l4 `أروح` (in رح أروح) is read as "arwaah". | ElevenLabs retake with a respelling row. |
| A3 | Lines deliberately left on Azure in the ElevenLabs units (u17 3, u18 1, u21 1, u22 2, u23 8 (`شو بدّك` m is a doubt, plan §14), plus `طبخت غدا وأكلت.` from the Karim batch) and units not started (u20, u24 and Sections 1–2). | [ElevenLabs plan](plans/2026-10-elevenlabs-tts.md) §12, ADR 0015 |
| A5 | New story-answer lines (1.9.44, u09–u24 `l6` `speak_respond`, played by "הצגת תשובה") have Azure clips only; u20 and u24 lines join A3, u17–u19 and u21–u23 need ElevenLabs takes. | `tools/tts-eleven/lines.mjs` for those units |
| A4 | Section 4 (ADR 0015 §5a, ElevenLabs only): u25-u29 are released (1.9.40, 1.9.61-1.9.64); u30-u32 are written and reviewed on the `section4` branch with first takes ready (`tts-samples/section4/u30-mark.html` … `u32-mark.html`, character voices of ADR 0015 §1a); each unit ships after Ben hears it (the gate test blocks a unit with a missing or unapplied clip). | [ElevenLabs plan](plans/2026-10-elevenlabs-tts.md) §15 |
| A6 | u04.l2 `speak_respond` question عندِك وقت؟ (a friend asks a woman learner) should be voiced by a man (`speaker: m`, ADR 0015 §1b); three rounds of male ElevenLabs takes were rejected (2026-10-24: none sounded like a question), so it keeps the female voice. | `content/units/u04-there-is/l2.yaml` TODO(audio), key `5be0d0acf50e11d2` |

## 4. Learner reports left open

Pulled with the `triage-reports` skill; a report is marked handled only after its fix ships (or Ben says so).

| Report | Problem | Status |
|---|---|---|
| u21.l4 match_pairs (×2) | أروح read as "arwaah". | A2. |
| u17.l5 dialogue | "More than two speakers in the story." | Not reproduced in current content; watch. |
| u02.l2 speak (web) | Note about the dagesh in الناصرة (אִנַּאצְרַה). | The transliteration is right; unclear what was wrong; watch. |
| review speak_respond (1.9.58, unclear) | No note; Abu Samir is ill, "(מדברים עם גבר)" on a named man. | Fixed in 1.9.66 (the note is dropped where the prompt names the addressee, 43 prompts). Mark handled once on phones. |
| u25.l5 tile_build #5 (×2, 1.9.55, unclear) | "בבקשה … בחום" did not point to الله يخلّيك. | Fixed in 1.9.66: every prompt says what it means ("מילולית: שאלוהים ישמור אותך"), lexicon `he[0]` too. Mark handled once on phones. |
| u23.l1 warm-up listen_select (1.9.18, audio) | ناوي أروح sounds MSA. | Not triaged yet; with A2 (أروح). |
| u22.l5 type_ar #11 (1.9.16, marked_wrong) | The learner's word order for "פעם היו כאן הרבה אנשים". | Native check N4. |

## 5. Proposed improvements (not started)

| ID | Proposal | Source |
|---|---|---|
| I4 | App icon and splash are still the Expo template. | docs/03 pass |
| I22 | ADR 0016 §5 "fun that teaches" candidates, each needing its own brief: illustrated characters in dialogues/stories/feedback, optional sound effects, celebrations at real milestones, ability achievements ("first conversation"), fluency drills on latency grades, a no-hints mastery challenge per unit, playful exercise forms (unscramble a conversation, minimal-pair listening games). | [ADR 0016](adr/0016-teacher-not-game.md) §5 |

| I21 | Build ADR 0018 (accepted 2026-10-18). Step 1 is done (1.9.19, schema v4: mistake types and `contrast` on `ReviewEntry`, confusion pairs and contrast exercises, `remedyFor` cards in the next lesson with Units 22 and 23 linked as the pilot, the "קשות לך" words filter, "עזר לי / לא הבנתי" kept on the device); deploy the Worker before or with that release, or other devices never get the pairs (it strips the new fields). Step 2: Worker `/v1/learning-stats`, Settings opt-in after the first unit, privacy policy first, sending the card presses step 1 keeps (`card_feedback`). Step 3: weekly course-health agent with an Artifact report. Link more units' cards with `remedyFor` once the pilot is judged. Ben 2026-10-23: steps 2–3 wait until the app has learners besides him. | [adr/0018](adr/0018-learning-signals.md) §8 |
| I24 | ADR 0019 §5: predicted R on ADR 0018's learning statistics and a calibration line in the course-health report; with ADR 0018 steps 2–3. | [adr/0019](adr/0019-recall-and-review-capacity.md) §5 |
| I25 | Tier 2 stays furthest below its retention target in every simulated scenario (39–74% below 0.93): its target is close to tier 1's while its warm-up weight is flattened. Re-check a few weeks after 1.9.22 (ADR 0019 §2–§4) ships. | review of 2026-10-18 |
| I29 | UI redesign R10: the tile flying to the answer line and back (`spring.settle`; needs measuring both rows, then a Reanimated or Animated layout move that never strands the touch target, see FeedbackSheet), behind reduce-motion. Ben played lessons on the phone without stutter (2026-10-24). | UI redesign R10 (plan §4.4) |
| I32 | New words in another colour: in tip cards and explanations, Arabic the learner has not met yet is marked (learner suggestion, u24.l2, 1.9.29; Ben approved adding it 2026-10-23). | report u24.l2 |
| I34 | Phone check of the 1.9.70 microphone (1.9.68 did not stop on its own on Ben's phone): the start/end sounds and vibrations; continuous listening on Ben's recognizer (a pause mid-sentence does not cut, falls back to single utterances by itself if the service refuses); no cue sound in the recording or in the kept recording of a unit's final `speak_respond`; the level-based auto-stop of record & compare; mic closes within about 3–4 s after speech in a noisy room. | `features/audio/listenWindow.ts`, `features/speech/useSpeechCheck.ts` |
| I35 | ADR 0022/0023: the catch-up lessons of u01–u10 shipped in 1.9.74 (audio Ben approved); the rest are written on branch `claude/catchup-lessons` and ship as Ben approves their audio. The original 263 A1–A2 words (266 since the level-list check of 2026-10-28) the course did not teach (152 from the first sweep, 111 more from an independent blind list), each waiting for a catch-up lesson in the released unit it belongs to (`catchUp`; * = A1). Write the lessons earliest unit first, each with ElevenLabs takes Ben picks, and turn the word's `catchUp` into `items`: **U01** السلام عليكم* وعليكم السلام* · **U02** مدينة* بلاد ساكن تعرّف · **U05** بين فوق بالنصّ بوسطة مكتبة · **U06** كم* ألف ميتين تلتمية أربعمية خمسمية ستّمية سبعمية تمنمية تسعمية ألفين مليون سعر · **U07** هدول* هداك هديك هدوليك زلمة* مرة* صاحب* جوز* مرتي* بيبي عمر إبن عمّ حفيد · **U08** أيّ كمان مرّة* حدا* كلمة سؤال سأل جملة جواب شرح طيّب* ("OK", 2026-10-28) · **U09** جاج سمك صحن كبّاية معلقة شوكة سكّينة فلافل كعكة حامي* عجب · **U10** تلت شنطة أواعي كندرة قميص خضرة فواكه اشترى* باع دفع أخد* جاب حمل سوبرماركت برتقان كاش ببلاش · **U11** تقريباً تلاتين أربعين دقيقة* شهر* العصر كانون مرّتين تاريخ نهار* · **U12** دايماً* أحياناً كل* جامعة* لغة موسيقى لعبة صحي قام تعلّم علّم قرا غنّى ركض محامي شرطي طبّاخ بيّاع موظّف تلميذ ملعب امتحان وظيفة كورة حضر ربح خسر · **U13** لوين* لحدّ بسرعة مطار طريق بسكليت قطار زحمة مشي ركب طيّارة أزمة ساق · **U14** تحت برّا جنينة تلفزيون ضو كتاب* ورقة قلم غرض بسّة نضيف وسخ جاهز مفتوح مسكّر حطّ سكّر غسل لقي خلّص نضّف أوضة نوم أرض ثلّاجة صابون طفى · **U15** عن فاضي · **U16** دينة وجّ حسّ ضحك بكى خاف مناخير إصبع جسم رشح قحّة إسعاف معصّب مشتاق فرحان مرتاح · **U17** انبسط تمشّى · **U18** ترك · **U19** أبداً ما حدا كلّ إشي تذكّر خسارة · **U20** بارد (2026-10-28) يا ريت أوّل مبارح الشتا الربيع الخريف جبل فندق الطقس شتا شمس علطول غيم هوا تلج شتّى قرّر · **U21** حوالين أكتر أقلّ نفس شبّ أصفر بشع سريع بطيء مختلف قوي غني لبس اختار فرجى انتقل عمارة بنطلون فستان جاكيت كنزة جرابات طاقية نظّارات برتقاني زهري خفيف تقيل عادي مريح غريب · **U22** لحالي كلّهم بعض ختيار عادةً عاش انولد · **U23** سهل صعب مهمّ جرّب محتاج مفروض استعمل · **U24** بدال لو حتّى تالت العالم بلّش مشان لهيك رابع خامس سادس سابع تامن تاسع عاشر كمّل · **U25** برافو (2026-10-28) · **U26** ضيف ضلّ عزم · **U28** مزبوط صدّق مثلاً · **U29** إذا غيّر مش مهمّ مش مشكلة. | `content/reference/level-vocab.yaml`, [ADR 0023](adr/0023-catch-up-lessons.md) |
| I36 | Resume an interrupted lesson (audit PLY-09, second half): the exit guard (2026-10-26) asks before a back, a swipe or a reload throws a lesson away, but a lesson that is lost anyway (the app killed, a crash) starts over. Keep a `SessionState` snapshot per lesson for 24 h and offer "להמשיך את השיעור?" on Learn. | docs/audit/2026-10-25-full-scan/reports/app-player.md PLY-09 |
| I37 | Server half of audit DATA-04: a session past `MAX_SESSIONS_PER_DAY` is rejected for good, so its completed step and cards never reach the account. The app now tells the learner (the account screen's sync card), but the Worker could accept a completion-bearing session past the cap with its XP clamped to 0 instead. | `backend/api/src/sync/plan.ts`; audit DATA-04 |
| I38 | A failed save of a lesson result is now said on Lesson Complete with a retry (audit PLY-10), but not reported through `/v1/client-errors`: the report's `kind` enum (`packages/sync-protocol`) has no fitting value, and a new one needs the Worker deployed first. | audit PLY-10 |

## 6. Known gaps and environment

| ID | Gap | Note |
|---|---|---|
| E1 | GitHub Actions is blocked by the account's billing: CI never runs; the gate is the local four-part check. | `.github/workflows/ci.yml` |
| E2 | Windows Defender real-time scanning slows builds; exclusions need admin. | memory, tools/phone-build |
| E4 | Validator warnings: 289 (heTranslit mismatches, unknown stems, coverage notes), never errors. | `node tools/validate-content/index.mjs content` |
| E5 | iOS Google sign-in still registers the placeholder `REPLACE_WITH_IOS_CLIENT_ID` URL scheme (`apps/mobile/app.json`); harmless on Android. Ben 2026-10-23: iOS comes later, not now. | Set the real iOS client id before the first iOS build (audit M14). |
