# Native-speaker backlog

Everything in the project that waits on a native speaker of Palestinian Arabic: what it is, where it is, and why only a native can settle it. Started 2026-10-28.

**Status: deferred.** Ben, 2026-10-28: a native reviewer will not be available soon, so the work goes on without one and comes back to this list later ([ADR 0024](adr/0024-work-without-a-native-reviewer.md)). Until then:

- Content merges as `reviewStatus: draft` after the validator, the review checklist and Ben's listening; nothing is `native_approved` (CLAUDE.md rule 5).
- A taught form is never replaced on a model's opinion. An attested alternative may be *accepted* (`alsoAccept`, `acceptedVariants`, `hearAlso`); the question stays here.
- Fixes reuse Arabic the course already teaches. New Arabic (catch-up lessons, missing verb forms) is written as before, with `# TODO(native)` on every doubt.
- A model's opinion on Arabic is never called native review.

**Rules for every session and agent:** a native question you leave open goes here, as a row in §4 or §5 or as a `# TODO(native)` comment in the content (§7 counts them). When a native answers, apply the answer (an ElevenLabs take Ben picks wherever a clip key changes) and delete the row in the same PR. [open-items.md](open-items.md) keeps everything else that is open.

## 1. Ready to send

| Sheet | What | State |
|---|---|---|
| [teacher-questions-2026-10-24.md](curriculum/audit/teacher-questions-2026-10-24.md) | 36 short questions in Hebrew, one per line, each linked to a row below (K8–K36, N1–N6, D8). | Written 2026-10-24; no answers recorded in the repo. The first thing to send when a native is available. |
| [native-review-template.md](curriculum/audit/native-review-template.md) | The form used for the earlier review rounds. | The 2026-10-25 scan found its binary, text-only questions weak (SRC-10); prefer the short sheet above, and audio (§2, P4). |

## 2. Process and authority

These need a person, not an answer to one question. From the full scan's [curriculum-sources report](audit/2026-10-25-full-scan/reports/curriculum-sources.md) and decision D3.

| ID | What | Why a native | Source |
|---|---|---|---|
| P1 | Approve items: 0 of the lexicon's items are `native_approved`; docs/04 §7 required it before merge (suspended by ADR 0024). Proposed order: the about 250 items the course uses most, every `g.*` item and the fixed reply pairs first. | Only a human native reviewer may set `native_approved` (rule 5). | SRC-01, SRC-11 |
| P2 | (Open item D14 for Ben's labels.) The six earlier "native review" answer files (`docs/curriculum/audit/native-review-responses/` and its `native-review-u12-u20/` folder) are partly AI output (one says "I am not a native speaker"). Decisions that rest only on them (for u01–u20: بدّي, دغري, يسلمو, the ض and ق policies…) are unconfirmed. | Ben labels each file (human / AI / unknown); a native re-answers the decisions that rest only on AI files. | SRC-02 |
| P3 | A second native reviewer from another region (Jerusalem, the West Bank or the Triangle) to see which of the teacher's forms are Galilean only: هنّي, the ة rule, -طعش teens, توكل (D10), the ش negation (D11). | One speaker's region decides global forms today. | D3, SRC-03, SRC-14 |
| P4 | Audio-first review page: the reviewer hears each clip, sees the Arabic and the Hebrew, and answers natural / not natural / regional, in batches of about 25–50 ranked by importance and exposure. Not built: it is only worth building once a reviewer exists. | It is a tool for the reviewer. | Top-30 #16, SRC-10 |
| P5 | Do the ElevenLabs voices (Hadi N, Salma and the u27+ character voices) sound Palestinian? Do the respelling rules (ق as أ, final -e ة) sound right? Ideally the reviewer records the 150 most frequent items as a reference. | Ben and a model's second ear are the only checks so far; neither is native. | SRC-07, SRC-16 |
| P6 | Cultural and religious content: السلام عليكم for a Jewish learner, the mourning customs of u27 (three days, قهوة سادة), Ramadan phrases "to anyone who fasts", عيد الفصح and العيد الكبير, ما شاء الله across communities. Ideally Muslim, Christian and Druze speakers. | Community practice, not language. | SRC-13, CC-2102 |
| P7 | A one-time pass over the about 180 tip cards (grammar and usage claims), in six sets by unit. A sample of 15 found no wrong grammar but some overclaims. The cards rewritten with Ben on 2026-11-28 add claims and transliterations the course has nowhere else: رح is short for رايح (u19.l3); the ش of the negation is short for إشي, and بحكيش / فش / مكنش read בַּחְכִּיש / פִש / מַכַּנְש (u19.l3); بحكيلك reads בַּחְכִּילַכּ (u15.l4); -ku comes from -kum, and بيتكم / بيتهم read בֵּיתְכֻּם / בֵּיתְהֻם (u14.l7). The 2026-11-29 set adds: things in the plural (not people) often take a verb or adjective like "she", with البيوت حلوة read אִלְבְּיוּת חִלְוֶה, before u46 teaches it (u16.l10); and the short i is usually written with חיריק, with צירי only in words where it is almost always e, like طيّب (u00.l3). The round-8 set (2026-11-29) adds: final ة is heard a after ع ح خ غ, after ق and after ص ض ط ظ, usually after ر, and e elsewhere (u00.l3; checked only against the course's own transliterations); ظ is often heard as ض, which is why "back" is written ضهر while "noon" stays الظهر, and the two differ by the vowel, צַ'הַר against אִטּ'ֻהְר (u16.l1; see SRC-05); speech has no infinitive, and the verb after بدّي drops its ب (u16.l5); the "she" form of صار, راح and فات has the ا and a final ت, the "I" form only the ت (u18.l5). | Claims about what people say. | SRC-15 |
| P8 | The level word list `content/reference/level-vocab.yaml` (ADR 0022) is model-written: are the levels right, which basic words are missing, are the forms the teacher's? The catch-up lessons go ahead on the draft (Ben, 2026-10-24). The B1 part (2026-11-26, 308 words planned for u34–u42) is model-written too: each planned form is checked again when its unit is written. | See K36 in §4. | K36, SRC-06 |
| P9 | The importance tier-1 list (the words reviews favour most). Tiers now come from the level word lists first (PR 212, CX-01); a native confirms tier 1 later. | ADR 0008 asks for a native check of tier 1. | ADR 0008, CX-01, CA-11 |
| P10 | Stress of مسا (مسا الخير, المسا): ma-SĀ with a long final ā, or MA-sa? Ben hears the ElevenLabs takes as MA-sa and asked for ma-SĀ (2026-11-03); the clips of PR 236 were respelled toward ma-SĀ. Same question for العفو (il-ʕAfu or il-ʕaFU). | `c.masa_elkheer`, `c.masa_ennoor`, `c.el_afu`; u04, u05, u12 | Keep |

## 3. Owner decisions waiting on a native

Moved from open-items §1 on 2026-10-28 (same ids).

| ID | Question | Options / recommendation | Source |
|---|---|---|---|
| D8 | UI redesign character art (R9): nine characters are in the app since 1.9.51, all with five states (idle, happy, empathetic, talking, celebrate) since 1.9.57, from Ben's Gemini images cut out with `tools/char-art`. Still open: a native speaker's check of cultural fit (Umm Samir's and Dr. Nadia's head covering left out until then). | Close when a native speaker has looked at the cast: Ben shows it to his teacher (decided 2026-10-23). | [plans/2026-10-ui-redesign.md](plans/2026-10-ui-redesign.md) §5.1 |
| D10 | "To eat" in the 2nd person: the teacher wrote بدّك توكُل (tōkol); the course teaches تاكل / تاكلي (and آكل for "I"), in about 100 lines of u09, u16, u19, u20 and u23-u26. Ben is checking with her (2026-10-23). | If she confirms توكل: change it (and probably the 1st person to اوكل; ask her), keep تاكل as hear-also, and make ElevenLabs takes for every changed line. | [teacher notes](curriculum/audit/native-teacher-2026-10-23.md) |
| D11 | Other places where the teacher writes differently from the course, still undecided (the ش negation and فش / مفش were decided by Ben on 2026-11-03: accepted in every answer, shown beside ما from u30, [second pass](curriculum/audit/native-teacher-2026-11-03.md) G4): دار ("apartment, home") next to شقة / بيت; محلّ ("place") next to مكان; spelling كثير vs كتير and إسم vs اسم (spelling only, no audio change); أدّيش vs قدّيش (the course writes ق by rule). | Recommendation: add دار and محلّ as hear-also; change the spelling to كثير and إسم; keep قدّيش. | [teacher notes](curriculum/audit/native-teacher-2026-10-23.md) |
| D16 | From the teacher's second pass (2026-11-03): ـكو (-kō) and ـهن (-hon) as the taught plural endings (u14.l7; ـكم / ـهم accepted); أشهر (אַשְהֻר) for "months" and ثلاث أسابيع (u11.l9); المغرب as "in the evening" (u11.l9), said אִלְמַע'ְרִבּ (il-maġrib, as the ElevenLabs take says it; Ben asked whether אִלְמִע'ְרִבּ was meant). | Taught from her notes; a second speaker should say whether ـكم / ـهم is the more common form outside the Galilee. | [second pass](curriculum/audit/native-teacher-2026-11-03.md) |
| D17 | The "why" notes the feedback sheet shows when a typed answer uses an accepted spoken variant (`apps/mobile/src/features/lesson/dialectNotes.ts`) and the u14.l7 tip card: the م of ـكم is swallowed in much Palestinian speech, leaving ـكو; ـهن is said for ـهم; رح is short for راح ("went") and marks the future; the ش of negation; اللي فات / الماضي / هداك; كيفك as short for كيف حالك. Written 2026-11-06 from Ben's Gemini answer and the teacher's notes. | Keep as drafts; a native says whether each explanation is right and how widely each form is heard. | [second pass](curriculum/audit/native-teacher-2026-11-03.md) |

## 4. Item checks

Moved from open-items §2 on 2026-10-28 (same ids; the K rows began in [plans/2026-10-audit.md](plans/2026-10-audit.md) WP10). Each needs a native ear to say which form is natural.

| ID | What to check | Where |
|---|---|---|
| K8 | Everyday "evening": عشيّة vs المسا; the u01 tip says مسا survives only in the greeting. | u01/l3 tip; audit K8 |
| K11 | Gloss of ماشي الحال ("so-so" vs "סבבה"). | `content/lexicon/items.yaml` `c.mashi_elhal` |
| K12 | جوّال vs موبايل / خلوي as the main word for a mobile phone. | u04, `w.jawwal` |
| K13 | `في` = "in" is used but never taught; is `بـ` the heard form? | u09–u12 |
| K17 | الاثنين spelling (التنين / الاتنين?): the teacher writes الأثنين ([notebook match](curriculum/audit/native-teacher-notebook-2026-11-28.md) T6), so only the sound is open; hard g in إنجليزي. | items.u11 `w.elitnen`, items.u12 `w.inglizi` |
| K19 | `arVocalized` (full niqqud, docs/04 §3.3) is missing on u02–u12 items; u12 conjugation has no plurals though §5 says "full". | lexicon u02–u12; docs/04 |
| K22 | المحطّة مش بعيد vs مش بعيدة. | u13 l3, l5, l6 |
| R1 | Reading track (ADR 0025): the dialect page says ق is g among the Negev Bedouin (قلب = galb). docs/04 §2 lists ʔ, k and q only; the page ships without the g example until a native confirms it. The reading cards' mouth descriptions (ح as breath "on glasses", ع as a voiced ح, the emphatics darkening the vowel, kasra between i and e, damma between u and o) are written for Hebrew speakers and need a native ear on the model clips. | ADR 0025 §7; the reading units' tip cards |
| N7 | Answers accepted by the 2026-10-25 audit (wave 1, D2) without a native ear: a fronted يا-vocative or a time adverb moved to the other end in 31 tile answers (`هلّق بدّي قهوة`, `يا سميرة، مع مين؟`, `بكرا رح أجي` …); بـ for في (`بشتغل بشركة بحيفا`); تلفون / موبايل for جوّال; حرارة for سخونة; بحكي معك بعدين; هلأ / اسمه spellings; `قريب!` of a feminine place in u05 (the tip now says قريبة / بعيدة are said too; the dialogue keeps قريب!). Check that each is natural; remove an `alsoAccept` that is not. | u02–u29 `alsoAccept`; u05 unit TODO; `w.jawwal`, `w.sukhune`, `c.bahkiik_baadeen` |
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
| N8 | u01.l8 (ADR 0028 §6, 1.10.44): بتعلّم عربيّ and بحكي عربيّ شوي said to a stranger as an opener after مرحبا, without أنا: natural? And is there a more usual way to tell someone you are learning Arabic and want to practise with them? Same for بدّي أحكي عربيّ. ممكن؟ (u02.l8, 1.10.45), built from taught parts: natural as a request to a stranger, or rather ممكن نحكي عربي؟ And the six chunks of u08.l9 (why I am learning; also Samira's ليش بتحكي معي عربيّ؟ there, Ben 2026-11-22), all composed by a model: بحاول أحكي عربيّ, مع الناس, عشان أحكي أحسن, بدّي أكون مرتاح/مرتاحة بالعربي (or بدّي أرتاح بالعربي?), بدّي أقدر أحكي عربيّ, اللي حواليّ: are they what a speaker would say? | u01/l8, u02/l8, u08/l9, `c.biddi_ahki_3arabi`, `c.bat3allam_3arabi`, `c.bahki_3arabi_shway` |
| N9 | "מאיפה אתה במקור?" typed or said as من وين إنتَ بالأصل؟ (a learner's answer, reported twice, 2026-11). Accepted since 1.10.46 (`acceptedVariants` of c.min_ween_aslak); the taught form stays the teacher's من وين أصلَك؟. Is the longer form natural in our dialect? | u02/l7, `c.min_ween_aslak` |
| N10 | "צריך לבוא חצי שעה לפני התור" typed as `لازم تيجي نص ساعة قبل الموعد` (report 2026-11-20, u32.l4; the learner wrote نص الساعة, with the article). Taught: `قبل الموعد بنص ساعة` (u23.l5, its `TODO(native)` 18 in u23/unit.yaml). Is `نص ساعة قبل الموعد` natural too? If so, add it to `alsoAccept` in u23.l5 and u32.l4. | u32/l4, exercise 15; `c.abl_elmaw3ed_bnuss_sa3a` |
| N11 | The teacher's "when" is وينتا (لحدّ وينتا); the course teaches إيمتى. Since 1.10.71 وينتا is accepted in every answer and shown as hear-also (Ben, 2026-11-28, DL-33). Open: which is heard more outside the Galilee, and is the hear-also's region ("בגליל") right? | `w.emta`, u08; [notebook match](curriculum/audit/native-teacher-notebook-2026-11-28.md) T1 |
| N12 | From the teacher's notebook: ممتاز marked "no inflection" as an answer to "how are you" (is ممتازة said of a woman or a feminine noun?); "finger" vocalized أُصْبَع against the course's إصبع (אִצְבַּע); مشوار used for a three-week trip abroad against the gloss "errand, short ride". Ben, 2026-11-28: the course stays as it is until she is asked. | `w.mumtaaz`, `w.isba3`, `w.mishwaar`; [notebook match](curriculum/audit/native-teacher-notebook-2026-11-28.md) T2–T4 |
| N15 | From the Oxford 3000 check (2026-12-03): forms a model chose for new rows of the level list, words no unit teaches yet; until this is answered, the lesson that teaches each one teaches the row's form. All ten are extension words since the sort of 2026-12-05 (ADR 0035), so each waits for its extension lesson. (1) Corner: زاوية or قرنة? (2) A mall: مول, or كنيون as Arabic speakers in Israel say? (3) Female: أنثى, or نتاية in speech? (4) A conversation: محادثة, حديث or حكي? (5) A bowl: زبديّة or جاط? (6) Diet: ريجيم, or the teacher's دييتا (N14, PR #357)? (7) A truck: شاحنة or تراك? (8) A hole: خزق, جورة or خرم? (9) Grey: رمادي or سكني? (10) A tie: كرافيت or كرافة? | `content/reference/level-vocab.yaml` (the rows marked `TODO(native)`); [Oxford check](curriculum/audit/oxford-3000-a1-a2-2026-12-03.md) |
| N16 | From the Oxford 3000 check of B1 (2026-12-04): forms a model chose for new rows of the level list, words no unit teaches yet; until this is answered, the lesson that teaches each one teaches the row's form. Since the sort of 2026-12-05 (ADR 0035) only (3) is a core word, which the catch-up lesson u10.l10 teaches as بيستاهل; the rest are extension words. (1) A label on clothes or a product: إتيكيت, ملصق or ستيكر? (2) I can't afford it: ما بقدر عليه, or ما معي حقّو? (3) Worth it: بيستاهل, or حرزان (مش حرزانة)? (4) A highway: شارع سريع or أوتوستراد? (5) A curtain: برداية or ستارة? (6) A mess: فوضى or كركبة? (7) To fold laundry: طبّق or طوى? (8) A fence: سياج or سور? (9) Sticky tape: لزّيق or سلوتيب? (10) A heater, heating: صوبة or تدفئة? (11) A cable: كابل or شريط? (12) Old-fashioned: موضة قديمة or دقّة قديمة? (13) Fairly, to some extent: لحدّ ما, or نوعا ما with its Standard ending? (14) Access to a computer or a file: صلاحيّة or دخول? (15) Water flows: بتجري or بتسيل? (16) Disappointed: خاب أملي or انخذلت? (17) Resources, means: إمكانيّات or موارد? (18) To quote: قال بالحرف الواحد, or نقل عن? (19) To survive: نجا or نجي? | `content/reference/level-vocab.yaml` (the B1 rows marked `TODO(native)`); [Oxford B1 check](curriculum/audit/oxford-3000-b1-2026-12-04.md) |
| N17 | "Take the pot off the fire": the course says `شيلي الطنجرة عن النار`; Ben asked (report 2026-12-02) whether it should be `على النار`, since عن is "about". Is عن natural here ("off"), or is it من النار / على النار? | `content/units/u34-instructions/l6.yaml`, exercise 11 |
| K35 | u25 (Section 4, first unit): 16 open questions in `docs/curriculum/u25.md` §11 (e.g. `يعطيكِ` vs `يعطيكي`, `على السلامة` as ʕas-salāme, `ينعم` yinʕim/yinʕam, the reply to `سفرة دايمة`, `تكرم`, `دوام` vs `شيفت`), plus the new character `dr_nadia` (T1, provisional). | `docs/curriculum/u25.md`, `content/units/u25-greetings-courtesy/` |
| K36 | The A1–A2 level word list (ADR 0022, drafted 2026-10-24): are the levels right, which basic words are missing from it, and are the taught forms the teacher's (e.g. صاحب vs رفيق, أواعي, كندرة, بسّة, ضو, جنينة, تعرّف على)? Then draft B1's list before U33 is written. Ben 2026-10-24: no teacher review for now; the catch-up lessons go ahead on the draft. | `content/reference/level-vocab.yaml` |
| N14 | From the teacher's notes (third pass, 2026-12-02): (1) "diet": she left the word in Hebrew, in quotes (ال "دييتا"); which word does she say? U52 (fitness and weight) talks about weight and training without it until she answers. (2) "I couldn't": she writes ما قدِريت (2026-11-11); the course teaches بقدر / ما بقدر (u23) and no past yet. Is قدريت what most speakers say, or the Galilee's beside ما قدرت? The catch-up lesson of u23 that teaches it accepts both. (3) Her sentences have صَديقة "a friend (f)", عيد ميلاد صديقنا and انا وزوجي; the course teaches صاحب / صاحبة and جوز and shows صديق, صديقة and زوج as the written forms (`msaContrast`). Does she say them in everyday speech? (4) "A song": she writes الغُنّاي; the course teaches the plural أغاني (u12, her غناني as hear-also) and, since the catch-up lesson u12.l13, the singular أغنية, with her غنّاي as hear-also and an accepted answer: أغنية, غنّية or غنّاي? | [third pass](curriculum/audit/native-teacher-2026-12-02.md) T8, T9, T13, §5 |
| N18 | From the catch-up lessons for the teacher's words (third pass §5, 2026-12-02) and for the core rows of the level list that waited for u07-u12 (ADR 0035): (1) نادي على, the order of her نادى على "called (someone)": one form, נַאדִי, for a man and a woman? (2) الثنين "both": said it-tnēn (אִתְּנֵין)? (3) لمين "whose": limīn or lamīn (written לְמִין)? (4) بدّي أحسّن "I want to improve": the everyday verb, or بدّي أقوّي? (5) مرّات كتير "often", while مرّات alone is "sometimes" (hear-also of أحيانا): right? (6) دورة "a course": dōra (דוֹרַה) or dawra? (7) عتمة "darkness": ʕatme (עַתְמֶה) in the Galilee? Her words of §5 that are extension words since the sort of 2026-12-05 (تحلاية, مشتريات, على بين, شو بتعمل بحياتك, …) take their questions to the extension lessons that teach them. Each lesson's `TODO(native)` lists its sentences to check (أهلي as "my parents", كيف الأهل؟, مستواك منيح, غالي شوي، بس بيستاهل, كيفَك آخر فترة؟, الدورة تجربة حلوة كتير, على طريقة ستّي …). | u07/l10, u08/l10, u10/l10, u11/l10, u12/l13, u34/l14 |

## 5. Full-scan findings that need a native ear

From [docs/audit/2026-10-25-full-scan](audit/2026-10-25-full-scan/README.md) (§4.3 "Needs a native check" and the curriculum reports). Findings already covered by a row above are not repeated (CA-25 is K28, SRC-12 is K13, CB-21 and QA-03/04 are N7, the u25 questions are K35). "Without a native" says what can be done meanwhile under ADR 0024 (§12.1 of the full scan's README plans it).

| ID | What to check | Where | Without a native |
|---|---|---|---|
| CA-05 | Is قريب also said adverbially for a feminine place ("nearby": الصيدلية قريب)? The wave-1 tip now says قريبة / بعيدة are said too. | u05 tip, `g.place_words` | Nothing more |
| CA-06 | Number + noun: short forms before a noun (تلات / خمس شيكل) and teens in -ar (سبعطعشر شيكل), where the course drills citation forms (خمسة شيكل, سبعطعش شيكل). | u06 throughout | Keep; accept the short forms where typed |
| CA-19 | `c.allah_ysalmak`: arVocalized يِسْلَمَك vs heTranslit יְסַלְמַכּ; is it ysallmak (يسلّمك)? | `items.yaml` | Keep |
| CA-22 | u08 checkpoint questions: is كيف كريم؟ natural, or كيفو كريم؟ / شو أخبار كريم؟ | u08 `unit.yaml` checkpoint | Done 2026-10-28 (R1): Samira answers "why now?" with لأنّو بعدين ما عندي وقت. كيف كريم؟ is unchanged and still waits |
| CA-31 | "يسار is never said" (u05 tip): ع اليسار is heard in cities too? And ع اليمين / ع الشمال as the taught pair. | u05 l3 tip, `w.shmaal` | Tip softened (2026-10-28) |
| CA-34 | Feminine professions: elided (מְהַנְדְסֶה) or not (טַאלִבֶה, מְעַלֵּמֶה)? | `items.u02.yaml` | Keep |
| CB-14 | سلامتك: סַלַאמְתַכּ (two earlier answers) or סַלַאמִתַכּ (the course)? | `c.salamtak`, u16 l3/l5/l6 | Keep |
| CB-22 | امبارح labelled "מצרית" on `w.mbareh`: everyday Palestinian too? | `items.u11.yaml` | Keep the label until checked |
| CB-26 | وظيفة glossed only "שיעורי בית"; is أنا كمان عندي وظيفة natural after "do you work?" | u12 catch-up (`w.wazeefe`, l7) | Gloss "משרה" added (2026-10-28) |
| CB-28 | u12.l10 dialogue: "I only watch" then "I always lose" | u12 l10 | Done 2026-10-28 (R1): the learner says بس أنا ما بلعب منيح! Is it natural? |
| Dialogues | Lines that did not follow each other, rewritten 2026-10-28 (R1) from taught Arabic: u15.l5 phone call (CB-02: Karim asks what you want, sends the address and the photo; الخطّ مشغول stays in its own exercises), u12.l5 (CB-08: شو بتشتغل هون؟, بكتب برنامج على الكمبيوتر, also in the u12.l6 story), u16.l5 (CB-17: ends يسلمو! مع السلامة!), u17.l5 (CC-1704: Samira asks وقبل شوي شو عملت؟), u18.l5 (CC-1805: مين إجا معك؟, Samira says goodbye), u19.l5 (CC-1902: Samira asks ليش؟ instead of لسّا؟), u21.l5 (CC-2104: أحلى من بيتي, تعال بكرا الصبح!), u17.l6 story (CC-1705: بطبخ كمان مرّة; كتير! kept). A native read of turn-taking, and of على الكمبيوتر, still waits | those lessons | Done (Ben hears each new clip) |
| CC-1706 | كلت hear-also: כִּלְת or כַּלְת? | `items.u17.yaml` | Keep |
| CC-1905 | لسّا: gloss only "עוד לא"? hear-also لسه as לִסֶּה? | `items.u19.yaml` | Gloss "עדיין" added (2026-10-28) |
| CC-2004 | ناوي أسبح على البحر: natural, or بالبحر? | u20 l5 | Keep; accept the variant if attested |
| CC-2103 | Answer to شو لونها؟: also زرقا. / السيّارة زرقا.? | u21 l3 | Done 2026-10-28 (R1): both accepted (both forms are taught) |
| CC-2201 | fill_gap: الناس كانت is a correct agreement too? | u22 l4 | Done 2026-10-28 (R1): the distractor كانت became كنت |
| CC-2203 | كنت جوعانة كتير while still waiting to eat: صرت / أنا جوعانة? | u22 l6 | Keep |
| CC-2301 | Missing correct answers: مش مسموح أدخل هلّق, مسموح آكل هون, ممنوع تدخّن هون and their word orders. | u23 l3, l4 | ممكن آكل هون؟ accepted in u23.l4 (2026-10-28, taught words); the rest wait |
| CC-2401 | شو عملت جودي؟ transliterated "I/you did" (עְמִלְת); she did is עִמְלַת. The clip probably says ʕmilt too. | u24 l6 | Fix heTranslit; new take for Ben |
| CC-2402 | Closing answer about Judy in the first person: جودي راحت … وبعدين أكلت (she ate, אַכְלַת)? | u24 l6 | Done 2026-10-28 (R1): the prompt now asks what Judy says, so the first person fits |
| CC-2406 | عشان: עַשַּׁאן or עַשַאן? | `items.u24.yaml` | Keep |
| CD-02 | توفّى or the spoken اتوفّى? | `c.itwaffa`, u27 | Keep |
| CD-11 | About 80 open questions in u26–u29 (بعتذر z/d, إذا iza/ida, عرس ʕurs/ʕirs, the coffee and sugar terms…), in their `unit.yaml` TODOs and spec §11. | u26–u29 | Counted in §6–§7 |
| CD-12 | The 3rd-person suffix: ـو or ـه in writing (منوّر بأهلو / بأهله, عندو / عنده)? The sound is the same. | u25–u29 | Keep both until decided |
| CD-14 | صحّتين over coffee (u29.l6) vs u25's rule (صحّة for a drink): which is natural? | u29 l6 | Keep |
| CD-15 | Feminine kasra placement: يعطيكِ / قلبكِ vs بيتِك / حالِك. | u25–u29 | Keep (with K35 q20) |
| CD-18 | سفرة دايمة after an order in Abu Samir's café (it is a host's formula at home). | u25 l5 | Done 2026-10-28 (R1): the learner ends with لأ، شكرا. الله يخلّيك! (سفرة دايمة stays in l2–l3) |
| CD-27 | اتجوّز (Cairene-looking) or تجوّز? | `c.itjawwaz`, u27, u28 | Keep |
| CX-02 | Arabic for the missing core verb forms: ما بفهم, بشوفك بكرا, شو بتعمل؟ بعمل…, بياكل, بنام بكّير, باجي بكرا. | new catch-up lessons | Listed as catch-up words (PR 212); written as draft (ADR 0024 §4) |
| CX-03 | 24 story and dialogue lines in u13–u29 rewritten 2026-10-28 to bring back catch-up words, from taught Arabic only: هو دايما متأخّر, بعد دقيقة, بشوف المحطّة, عشرين شيكل كاش (u13.l6); مع صاحبي, في حدا؟ (u15.l6); اليوم عندكِ امتحان, بنام هون (u16.l6); طبخت جاج, وباكل معكِ (u17.l6); بدّي أشتري خبز, باخد قهوة (u19.l6); كلّ النهار (u20.l6); ومن الجامعة (u21.l5); باجي معكِ (u21.l6); ومرتي كمان (u22.l5); وجوزي كمان, بعمل موعد (u23.l6); كنت في عكّا شهر, لسّا حامي (u25.l6); فواكه وكعكة (u26.l6); وموسيقى (u27.l4); شنطة جديدة (u27.l6); بشرب قهوة (u29.l6). Second pass, same day: تمام! أهلا وسهلا! (u02.l5), قريب من البيت (u09.l6), بطاطا؟ ليش؟ and تفضّل، صحّتين! (u10.l6), آه، أعطيني قهوة! (u11.l6), قبل الساعة تسعة (u13.l6), اجتماع اليوم (u14.l6), ما باكل! and وأنا بروح على الشغل (u16.l6), أنا باجي كمان (u16.l5), كريم اشتغل بالليل، وهو تعبان (u19.l6), أبو سمير قال: … (u21.l6), تعال! لسّا ما أكلت. (u22.l6, which also answers CC-2203), وناس كتير (u25.l6). Third pass 2026-10-31: 86 more lines in u02–u29 bring back 92 tier 1–2 items, listed in [cx03-recycling.md](curriculum/cx03-recycling.md). Natural as said? Fourth pass 2026-11-06, batch 1: 76 more lines bring back the 114 tier-3 items of u01–u13; batch 2, 2026-11-07: 87 lines in u16–u28 bring back the 111 of u14–u25 ([cx03-recycling.md](curriculum/cx03-recycling.md)). | those lessons | Keep (draft) |
| SRC-05 | الظهر as אִטּ'ֻהְר (iẓ-ẓuhr) or iḍ-ḍuhr? Also لحظة, نظّارات. | `w.elduhr`, u11, u16 tips | Keep |
| SRC-08 | Lexical doubts: دان for "ear" (the level list now names دان, what `w.udn` teaches), هناك vs هونيك, مضطرّ vs مجبور, معلش vs معليش, شوب glossed "חם" (a noun), -طعش teens vs -تاشر, جوّال (K12), العيد الكبير for two different feasts. | `w.udn`, `w.hunak`, `w.mudtarr`, `c.ma3lesh`, `w.shob`, teens, `c.3eed_elfis7` | Fix glosses only (شوب); keep forms |

## 6. Open questions in the unit specs

Every unit spec has a "§11 Open questions for native reviewer" section, written when the unit was designed. Some were answered by the teacher's notes since; none was closed in the spec. Counts of list lines (2026-10-28):

| Units | Questions |
|---|---|
| u01–u08 | 63 (4, 7, 9, 8, 8, 9, 9, 9) |
| u09–u16 | 211 (27, 24, 24, 25, 25, 28, 28, 30) |
| u17–u24 | 183 (22, 20, 19, 24, 27, 25, 25, 21) |
| u25–u29 | 100 (17, 20, 17, 24, 22; u25's are also K35) |

They are in `docs/curriculum/uNN.md` §11. Close a question in the spec when its answer is applied.

## 7. `# TODO(native)` comments in the content

1,022 comments on 2026-12-14: 853 in `content/units/` and 169 in `content/lexicon/` (the catch-up lessons added most of the growth, and u36 added 21). List them with:

```bash
grep -rn "TODO(native" content
```

Per unit on 2026-10-28, before the 2026-11 catch-up lessons (unit files and lessons): u01 3 · u02 8 · u03 7 · u04 5 · u05 8 · u06 5 · u07 10 · u08 9 · u09 36 · u10 36 · u11 23 · u12 26 · u13 33 · u14 35 · u15 34 · u16 36 · u17 28 · u18 30 · u19 31 · u20 30 · u21 33 · u22 35 · u23 42 · u24 31 · u25 14 · u26 20 · u27 17 · u28 23 · u29 23. Lexicon: items.yaml 3 and items.u02–u12 89.

u34 (written 2026-11-22) keeps its questions the same way: 6 `# TODO(native)` lines at the top of its `unit.yaml` (ما تخاف or لا تخاف, the spelling of كول, قلّب and اقلب, زهرة for cauliflower, على نار هادية, and the l6 forms: اوعى, انتبه, لا تستعجل, دوق, شيل الطنجرة عن النار). u35 (written 2026-11-22, released in 1.10.93) has 14 at the top of its `unit.yaml`: the 6 of its first lessons (ياه after أعطيني, the vowel of بشوفك, قلّي and قوليلي, بعتتلي, مفاجأة, بفرجيك) and 8 from its four core lessons of 2026-11-29 (l6–l9): ورجيني or فرجيني, ذكّرني with z or d, هدتني or جابتلي هديّة, بتديّنّي or بتسلّفني, دقّيتلّو (or رنّيتلّو) and its transliteration, the first vowel of بوصّلك, كبّيتها for throwing away (or زتّيتها), and الله يسلّمك as the reply to سلّملي على. u36 (written 2026-11-24, released in 1.10.99) has 17 at the top of its `unit.yaml`: the 8 of its first lessons (إذا شتّت or إذا بتشتّي, and شتا or مطر; منضلّ or بنضلّ; ربحت باللوتو, and لوتو or يانصيب; محلّك or مكانك; كان قلتلّك or كنت قلتلّك; the two kinds of لو in the l4 tip, which are a model's analysis; the م- of منعمل and منتأخّر; the vowel of بترك), 8 from its four core lessons of 2026-11-29 (l6–l9): حظّي حلو (or معي حظّ, عندي حظّ) and the sound of its ظ, the vowels of حلم, فشلت or سقطت بالامتحان, the verb right after على شرط (or بشرط), بتمنّى تيجي with no إنّك, أخدت قرار or قرّرت, بهاي الحالة or بهالحالة, and توقّعت with ق as a glottal stop, and one for إلّا إذا (l5: or إلّا لو, غير إذا, and the past verb after it). Four of them are repeated beside their items in `content/lexicon/items.u36.yaml`.

Many duplicate a spec question (§6) or a row above, and some are already answered by the teacher's notes (for u17–u24: رحت ruḥt, نمت nimt, حكت, ما رح also used, لسّا needs ما). They have no ids and no ranking (SRC-11). When a reviewer is available, close the answered ones first and fold the rest into the review batches.

## 8. When a native is available

1. Send the teacher sheet (§1). Apply the answers, delete the rows they close.
2. Settle the global forms with a second speaker (P3, D10, D11, CD-12, CD-15, CA-06), since each costs retakes across many units.
3. Review the most used items, the `g.*` items and the reply pairs (P1), audio first (P4, P5).
4. Cultural content (P6), tips (P7), the level list (P8) and tier 1 (P9).
5. Then the remaining spec questions and `TODO(native)` comments unit by unit, earliest first, closing them in the content as they are answered.

Then supersede ADR 0024 and restore docs/04 §7's gate.
