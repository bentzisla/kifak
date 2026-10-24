# Curriculum audit: Units 1–8 (Section 1), 2026-10-24

Scope: every file in `content/units/u01-*` … `u08-*` (40 lessons, 8 unit.yaml with checkpoints), lexicon `items.yaml`, `items.frames.yaml`, `items.u02.yaml` … `items.u08.yaml`, and `docs/curriculum/u01.md` … `u08.md`. Read-only: nothing edited, no `reviewStatus` touched.
Cross-checked against: CLAUDE.md hard rules, docs/04 §2–§4 and §7, `content/lint/msa-blocklist.yaml`, docs/05, `docs/open-items.md`, `docs/plans/2026-10-audit.md` (K-series), `docs/curriculum/audit/u01–u04.md`, `native-review.md` + responses, `native-teacher-2026-10-23.md`, `translit-warnings-2026-10.md`. Validator run: 0 errors, 265 warnings in all; about 70 are in u01–u08 (known classes: gender doubles in heTranslit, -ki/-ti yod, دانيالا, unknown stems in u07).

## Overall verdict

No MSA, Egyptian or Gulf form in an answer, prompt, option or dialogue line in u01–u08. MSA only appears inside `msaContrast`. Every unit keeps the settled choices (ق as א, ث as t, ذ as d, ج as ג'). The structure rules hold in all 40 lessons:
- at most 7 new items per lesson;
- at least 50% production from l2 on (the lowest is 60%);
- ADR 0019 `say_he_to_ar` coverage: l2 has 2, l3–l5 have 2–3.
The real problems are elsewhere:
- (a) Hebrew-reader pronunciation of the transliteration: ב without dagesh;
- (b) a handful of tips and culture cards that teach something false or contradict another unit or the native teacher;
- (c) tile exercises that mark an order or form wrong even though their own explanation calls it correct;
- (d) dialogue logic in u01.l5 and u02.l5;
- (e) the number + noun forms in u06, which need a native check;
- (f) importance tiers on core family and number words.

Counts: **critical 0 · high 2 · medium 9 · low 25 · nit 4** (40 findings).

---

## Findings

### CA-01 · ב without dagesh in heTranslit makes Hebrew readers say "v"
- **Severity:** high · **Confidence:** high · **Status:** NEW
- **Location:** `content/lexicon/items.u03.yaml` `w.haleeb` (חַלִיב), `items.u02.yaml` `w.talib` (טַאלִב / טַאלִבֶה), `w.mubarmij` (מְבַרְמֶג'), `w.tel_abib` (אַבִּיב, final ב), `items.u05.yaml:73` `w.areeb` (אַרִיב, and its hearAlso כְּרִיב), `items.u06.yaml` `w.sabaa` (סַבְעַה), `w.saba3ta3sh` (סַבַעְטַעְש), `items.u07.yaml:88` `w.abuuy` (אַבוּי), `w.kbeer` (כְּבִיר / כְּבִירֶה), `items.u08.yaml:91` `c.shu_bta3mal` (בְתִעְמַל / בְתִעְמְלִי). All their uses in u02–u08 lessons repeat these spellings: about 130 occurrences, e.g. u03/l4.yaml:110, u05/l1.yaml:89, u07/l1.yaml:73,122, u08/l1.yaml:95–102.
- **Evidence:** §4 maps ب → **בּ**, and the course writes בּ everywhere else (בַּטַּאל, אַבּוּ סַמִיר, מַרְחַבַּא, אִלְבַּנְכּ). These words lose the dagesh. Some pairs show the clash directly: أبو is אַבּוּ but أبوي is אַבוּי; بدّي is בִּדִּי but بتعمل is בְתִעְמַל. With niqqud a Hebrew reader says *ḥalīv*, *ṭāliv*, *ʔarīv*, *kvīr*, *savʕa*, *ʔavūy*, *vtiʕmal*, *tel aviv* (that one is right only by accident). The Hebrew cognates make it worse: חלב is *ḥalav* and כביר is *kabir*.
- **Why it matters:** Section 1 is tier T3, where the transliteration is always shown. Arabic has no /v/, so learners build a wrong pronunciation of core words that the audio has to undo. Speech recognition will mark *ḥalīv* wrong.
- **Fix:** put a dagesh on every ב that stands for ب: חַלִיבּ; טַאלִבּ / טַאלְבֶּה (or טַאלִבֶּה); אַרִיבּ; סַבְּעַה; סַבַּעְטַעְש; אַבּוּי; כְּבִּיר / כְּבִּירֶה; בְּתִעְמַל / בְּתִעְמְלִי; מְבַּרְמֶג'; אַבִּיבּ.
  - Add a validator rule: ב without dagesh in heTranslit (ADR-free, a pure §4 rule).
  - Note: heTranslit is part of the ElevenLabs clip key (CLAUDE.md), so this needs a key-preserving path or new takes. Plan it with Ben's no-Azure rule.

### CA-02 · Tile exercises reject the alternative their own explanation calls correct
- **Severity:** high · **Confidence:** high · **Status:** NEW (the same class as T-new-1, but these are order alternatives, not distractors)
- **Locations and evidence:**
  - `u03-i-want/l2.yaml:93-102`: tile "אני רוצה רק קפה", answer `بدّي قهوة بس`. The explainHe on line 95 says *«بدّي قهوة بس וגם بدّي بس قهوة»*, but there is no `alsoAccept`, and the tiles let the learner build `بدّي بس قهوة`.
  - `u04-there-is/l4.yaml:133-142`: the same, with `ما في حليب. بدّي قهوة بس` and the same explainHe.
  - `u08-everyday-questions/l3.yaml:162-171`: `بدّي قهوة هلّق`. `هلّق بدّي قهوة` is equally natural and can be built from the tiles.
  - `u03-i-want/l1.yaml:84-88`: distractor `أنا` in the tile for `بدّي قهوة`. `أنا بدّي قهوة` is correct, emphatic Palestinian, yet it is marked wrong; the explainHe only says أنا is "not needed".
- **Why it matters:** a correct answer is graded wrong, and in two cases the feedback sheet then explains that the rejected answer is correct.
- **Fix:**
  - Add `alsoAccept` for `بدّي بس قهوة` (u03.l2), `ما في حليب. بدّي بس قهوة` (u04.l4) and `هلّق بدّي قهوة` (u08.l3).
  - In u03.l1, replace the distractor `أنا` with `حليب` (or add `alsoAccept: أنا بدّي قهوة`).
  - Sweep all tile_build exercises for movable adverbs (بس, هلّق, كمان).

### CA-03 · A culture card says يسلمو is the reply to "thanks" between friends
- **Severity:** medium · **Confidence:** high · **Status:** NEW
- **Location:** `content/units/u03-i-want/unit.yaml:56` (and `docs/curriculum/u03.md` §8)
- **Evidence:** *«בתשובה ל"תודה" אומרים العفو; ובין חברים — يسلمو.»* u01 teaches يسلمو as **thanks**, answered with الله يسلمك (u01.l5 tip and the speak_respond on line 147). The same card opens with *«מי שמגיש לך קפה אומר تفضّل; מי שמזמין אותך להיכנס או לשבת אומר תפצ'ל»*, which reads as if two different words were being contrasted.
- **Why it matters:** it contradicts u01. A learner who answers شكرا with يسلمو thanks the person back instead of saying "you're welcome".
- **Fix:** *«…בתשובה ל"תודה" אומרים العفو, ובין חברים גם هلا (Ben's teacher). ل-يسلمو ("תודה") עונים الله يسلمك.»* For the first sentence: *«تفضّل אומרים גם כשמגישים קפה ("הנה") וגם כשמזמינים להיכנס או לשבת ("בבקשה, תיכנס").»*

### CA-04 · u06.l1 tip about ث is self-contradictory
- **Severity:** medium · **Confidence:** high · **Status:** NEW (K4 covered similar garbled ث/ظ tips in u09–u11, not this one)
- **Location:** `content/units/u06-numbers-money/l1.yaml:33`
- **Evidence:** *«בספרים המילה ثلاثة נקראת "תלאתה". בדיבור יומיומי האות ث נהגית כמו ת…: תַלַאתֶה»*. Both halves say ת. The book reading is *θalāθa* (ث like English th).
- **Fix:** *«בספרים ובחדשות ثلاثة נקראת עם ث כמו th באנגלית (θalāθa). בדיבור ث נהגית כמו ת והסיומת כמו ֶה: תַלַאתֶה.»* (`msaContrast` of `w.tmaane` already does this correctly.)

### CA-05 · Place words are said never to inflect
- **Severity:** medium · **Confidence:** medium-high · **Status:** KNOWN (TODO u05 q2 / K22) for the agreement doubt; the false general statement is NEW
- **Location:** `content/units/u05-where/unit.yaml:48`; `content/lexicon/items.u05.yaml:318` (`g.place_words`); `docs/curriculum/u05.md` §5
- **Evidence:** *«אין כאן הטיות: אותה מילה לגבר, לאישה ולכל מקום»* and *«מילות מקום: לא משתנות בין זכר לנקבה»*. قريب and بعيد are adjectives (قريبة, بعيدة). u06 then teaches غالي / غالية and u07 teaches *«תואר מסכים עם מי שמדברים עליו»*. The u05 dialogue and checkpoint say `قريب!` about الصيدلية (f), as does u13's `المحطّة مش بعيد` (K22).
- **Fix:** limit the rule to هون / هناك. For قريب / بعيد, say they agree with a feminine noun (الصيدلية قريبة), or that `قريب` is also used adverbially ("nearby") if the native check confirms. Needs native check.

### CA-06 · Number + counted noun forms (3–10 and 11–19)
- **Severity:** medium · **Confidence:** medium · **Status:** KNOWN for 3–10 (spec u06 §11 q5; native response 2: «ثلاثة شيكل → تلات شيكל … اربع شيكل»); NEW for the teens
- **Location:** u06 throughout, e.g. `u06/unit.yaml:83,93` (`القهوة خمسة شيكل`, `العصير سبعطعش شيكل`), `u06/l2.yaml:90`, `l3.yaml:211` (`احدعش شيكل`), `l4.yaml:52,67,76,100`, `l5.yaml:176,211,288`. The spec contradicts itself: `docs/curriculum/u06.md:55` says *«הצורות 11–19 נגמרות ב-…אשר»* while the content and §11 q3 use -طعش.
- **Evidence:** in Levantine, including Palestinian, a counted noun after 3–10 normally takes the short form (*tlat / ʔarbaʕ / xams / sabaʕ šēkel*), and 11–19 take *-ar* before a noun (*sabaʕṭaʕšar šēkel*, *ḥdaʕšar šēkel*). The course drills the citation forms (`خمسة شيكل`, `سبعطعش شيكل`) in about 25 production exercises. `w.talaate` has a hearAlso note that admits *«צורה סמוכה לפני שם: تلات شيكل»*.
- **Fix:** needs native check before any change. If confirmed:
  - teach `خمس شيكل`, `سبع شيكل`, `سبعطعشر شيكل` as the productive forms, keep the long forms in `acceptedVariants`, and add a one-line tip;
  - fix the u06 spec line;
  - all affected lines need new ElevenLabs takes.

### CA-07 · ما شاء الله glossed "ברוך השם", the same as الحمد لله
- **Severity:** medium · **Confidence:** high · **Status:** NEW
- **Location:** `content/lexicon/items.u07.yaml:308-316` (`c.mashallah` he: «ברוך השם», «איזה יופי»); `items.yaml` `c.alhamdulillah` he: «ברוך השם»
- **Evidence:** the scan's duplicate-gloss check gives «ברוך השם => c.alhamdulillah, c.mashallah». ما شاء الله expresses admiration and wards off the evil eye (the u07 culture card says exactly that); it never answers "how are you".
- **Why it matters:** generated `say_he_to_ar` (`practice/generate.ts` `alsoAccepted`) accepts every learned item that shares the Hebrew prompt. "ברוך השם" therefore accepts ما شاء الله for الحمد لله and the reverse, which teaches a false equivalence. The match_pairs and intro cards show the same gloss.
- **Fix:** `c.mashallah` he: `["איזה יופי (בלי עין הרע)", "כן ירבו"]`. Drop «ברוך השם».

### CA-08 · u01.l5 dialogue: the learner greets and asks "how are you" twice, then thanks for nothing
- **Severity:** medium · **Confidence:** high · **Status:** NEW
- **Location:** `content/units/u01-greetings/l5.yaml:170-255` (lines 193–228 especially); same in `docs/curriculum/u01.md` §10
- **Evidence:** the order of turns is:
  1. Abu Samir: `أهلا وسهلا! كيفك؟`
  2. User: `أهلا فيك. منيح، الحمد لله. وإنتَ؟`
  3. Abu Samir: `مش بطّال، الحمد لله.`
  4. User: **`أهلين! كيفَك يا أبو سمير؟`**, a fresh "hi!" and the same question he has just answered.
  5. Abu Samir: `تمام، كلّه تمام.`
  6. User: `يسلمو. مع السلامة!`, although nothing was served.
- **Fix:** U01 vocabulary only.
  - Delete turns 4–5, or replace turn 4 with a learner line that does not re-greet: `كلّه تمام، الحمد لله` (tile_build) after Abu Samir asks a second `كيفك؟` / `كلّه تمام؟` (the culture card says repeated "how are you" is normal; re-greeting is not).
  - Give the closing `يسلمو` a reason with a scene note ("Abu Samir serves your coffee") or a narrator line.
  - Update `docs/curriculum/u01.md` §10 to match.

### CA-09 · u02.l5 dialogue ending breaks the pair the unit teaches
- **Severity:** medium · **Confidence:** high · **Status:** NEW
- **Location:** `content/units/u02-introductions/l5.yaml:275-299`; `docs/curriculum/u02.md` §10
- **Evidence:** the learner already said `تشرّفنا` in line 2 (answered `الشرف إلنا`). At the end the learner says **`تشرّفنا يا سميرة!`** again, and Samira answers **`الله يسلمَك!`**, which is the reply to thanks or a goodbye, not to تشرّفنا. The unit drills تشرّفنا → الشرف إلنا five times.
- **Fix:** make the last learner line a goodbye: `مع السلامة يا سميرة!` (select; options `مع السلامة يا سميرة!` / `تشرّفنا يا سميرة!` / `أنا اسمي سميرة!`), followed by Samira's `الله يسلمَك / يسلمِك!`. Or keep تشرّفنا and change her reply to `الشرف إلنا!`. Also delete the stale TODO on line 1 (`أنا أبو سمير` is not in the dialogue).

### CA-10 · من فضلك is called MSA ("sounds like a sign"), but the native teacher uses it
- **Severity:** medium · **Confidence:** medium · **Status:** NEW
- **Location:** `content/lexicon/items.u03.yaml:383-401` (`c.law_samaht` msaContrast `من فضلك`, note «נשמע רשמי/כתוב (שלטים, מסעדה יוקרתית)»); `u03-i-want/l3.yaml:44` («בשיחה היא נשמעת כמו שלט»); `docs/curriculum/u03.md` §6
- **Evidence:** `native-teacher-2026-10-23.md` lists *«please: من فضلك, بتعمل معروف, أغلبك»* among spoken courtesy forms.
- **Fix:** needs native check. Likely outcome: move من فضلك from `msaContrast` to `hearAlso` ("גם נשמע, קצת יותר מנומס/רשמי") and soften the l3 tip line.

### CA-11 · Importance tiers on core words are inverted
- **Severity:** medium · **Confidence:** high · **Status:** NEW
- **Location:** `items.u07.yaml:105` `w.immi` 5, `:183` `w.bint` 5, `:198` `w.eele` 5, `:390` `w.mitjawwiz` 5, `w.axuuk` 4; `items.u06.yaml:20` `w.itnen` 4, `:61` `w.arbaa` 4, `:163` `w.tmaane` 4, `:183` `w.tisaa` 4
- **Evidence:** ADR 0008 §2 uses 1 for everyday core and 5 for rare. إمّي ("my mother") and بنت ("girl / daughter") are tier 5, the same as the "rare" tier, while أخوي is 1. "Two" is 4 and "five" is 1.
- **Why it matters:** tiers weight scheduling and retention targets, so these core words are under-reviewed.
- **Fix:** re-run `tools/importance` with a floor for core family words and 1–10. Suggested tiers: إمّي, بنت, ولاد 1–2; عيلة, متجوّز 3; اثنين, أربعة, ثمانية, تسعة 2. A native reviewer confirms the tier-1 list (ADR 0008).

### CA-12 · `byGender` mixes speaker, addressee and noun agreement
- **Severity:** low · **Confidence:** high · **Status:** KNOWN for the prompt wording (I14: «מה {שלומך|שלומך}?», identical halves); NEW for the adjectives and the display
- **Location:** `items.u07.yaml:412-459` (`w.kbeer`, `w.zghir`), `:390` (`w.mitjawwiz`); `u01/l4.yaml` say_he_to_ar «מה {שלומך|שלומך}?», `u01/l5.yaml` «אהלן גם {לך|לך}», `u02/l5.yaml` «מה {שלומך|שלומך}?», `u07/l2.yaml` «מה {שמך|שמך}?»; `items.u08.yaml:91` `c.shu_bta3mal` he[0] «מה אתה עושה?»
- **Evidence:** `byGender` resolves by the learner's gender. That is right for منيح and طالب (the speaker). It is wrong for كبير / زغير (the gender comes from the noun described). For كيفك, أهلا فيك and اسمك (the addressee) it is arbitrary when the learner speaks. IntroCard shows the learner-gender form big (`resolveGender(item.text, gender)`), so a woman meets كبيرة as "גדול". Authored say_he_to_ar reveals كيفِك as "the" answer to a woman although no addressee is given.
  - Grading is mostly unaffected: these pairs differ only in harakat, which STT and typing ignore, and generated reviews accept both forms.
  - c.shu_bta3mal's he[0] is masculine while a woman's target is بتعملي.
- **Fix:**
  - Drop `byGender` on `w.kbeer`, `w.zghir`, `w.mitjawwiz`; write them as "A / B" forms with their own Hebrew (`askedForm` already supports this): كبير «גדול» / كبيرة «גדולה».
  - Give the addressee prompts a named addressee («{שאל|שאלי} את כרים: מה שלומך?»), as u01.l2 already does.
  - `c.shu_bta3mal` he: «מה {אתה|את} עושה?».

### CA-13 · Masculine-only Hebrew address (ADR 0005)
- **Severity:** low · **Confidence:** high · **Status:** NEW (K7 fixed other instances)
- **Location:** `u05-where/unit.yaml:10` goalHe «…ולהגיד איפה **אתה** נמצא»; `u04-there-is/l5.yaml:81` situationHe «**אתה** עדיין רוצה לשבת»
- **Fix:** «איפה {אתה נמצא|את נמצאת}», «{אתה|את} עדיין {רוצה|רוצה} לשבת».

### CA-14 · u06.l5 tip refers to a scene that does not exist
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Location:** `content/units/u06-numbers-money/l5.yaml:146-151`
- **Evidence:** *«אבו סמיר … אומר לג'ודי تفضّلي»*. Judy appears nowhere else in u06, and the dialogue's تفضّل / تفضّلي is addressed to the learner.
- **Fix:** rewrite as *«אבו סמיר אומר لك تفضّل או تفضّلي — לפי מי שהוא מדבר איתו, לא לפי מי שמדבר»*. Or move the tip to u03.l3, where تفضّلي is introduced.

### CA-15 · Hebrew error: «{תיפגש|תיפגשי} את»
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Location:** `u03-i-want/l1.yaml:31`, `u03-i-want/l3.yaml:44`, `u04-there-is/l2.yaml:42`
- **Evidence:** «בספרים {תיפגש|תיפגשי} את أريد». נפגש is reflexive and takes עם; the meaning wanted is "you will come across".
- **Fix:** «בספרים {תפגוש|תפגשי} את …» or «{תיתקל|תיתקלי} ב…».

### CA-16 · Mixed Hebrew/Arabic letters in learner-visible text
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Locations:**
  - `u08-everyday-questions/l2.yaml:49` explainHe «ليش **לأ**؟»: Hebrew ל plus Arabic أ.
  - `items.u08.yaml:355` `c.ma_fhimt` msaContrast note «**לم** + יחסה אסור בדיבור». The term is also wrong: لم takes the jussive, not a case ending.
  - `items.u04.yaml:325` hearAlso region «יחד עם **تلفון**».
  - `u02-introductions/unit.yaml:115` rubric «שאלה חוזרת **וإنتِ**».
- **Fix:** respectively «{ar:ليش لأ؟}», «{ar:لم} + עתיד מקוצר — ספרותי; בדיבור {ar:ما فهمت}», «יחד עם {ar:تلفون}», «שאלה חוזרת: {ar:وإنتِ؟}». Add a validator rule against tokens that mix the two scripts.

### CA-17 · One `inta` transliteration missed by the inte sweep
- **Severity:** low · **Confidence:** high · **Status:** NEW (validator warns)
- **Location:** `content/units/u02-introductions/l5.yaml:135` (`alsoAccept` heTranslit `מִן וֵין אִנְתַ?`)
- **Fix:** `מִן וֵין אִנְתֶה?` (1.9.60 convention).

### CA-18 · MSA case ending in arVocalized
- **Severity:** low · **Confidence:** high · **Status:** NEW (the 2026-10-01 u01 audit removed this from the lexicon only)
- **Location:** `u01-greetings/l2.yaml:81` (type_translit prompt), `u03-i-want/l2.yaml:75` (wwys option): `الحَمْدُ لِله`
- **Fix:** `الحَمْد لِله`, as in `c.alhamdulillah`.

### CA-19 · `c.allah_ysalmak`: vocalization and transliteration disagree
- **Severity:** low · **Confidence:** medium · **Status:** NEW
- **Location:** `content/lexicon/items.yaml:705-718`
- **Evidence:** arVocalized `يِسْلَمَك / يِسْلَمِك` (yislamak) against heTranslit `יְסַלְמַכּ / יְסַלְמִכּ` (ysalmak). The common spoken form is probably *ysallmak* (يسلّمك).
- **Fix:** needs native check. Then make the two fields agree, e.g. `الله يْسَلّمَك` and `אַלְלַה יְסַלְּמַכּ`.

### CA-20 · speak_respond expected answers contradict the prompt
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Locations:**
  - `u04/l3.yaml:261-270`: «{ענה|עני} כאילו יש שולחן», but `لأ، ما في` is accepted.
  - `u04/l5.yaml:148-157`: "answer as if there is wifi", but `لأ، ما في واي فاي` is accepted.
  - `u05/l3.yaml:206-215`: «ישר ואז ימינה», but `…شمال` is accepted.
  - `u05/l5.yaml:281-290`: «ישר, ואז שמאלה», but `هناك` is accepted.
- **Fix:** either drop the instruction ("{ענה|עני}") or trim `expected` to the instructed answer.

### CA-21 · "What are you doing?" answered with "I want coffee"
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Location:** `u08-everyday-questions/l5.yaml:268-282`
- **Evidence:** questionAudio `شو بتعمل؟` with expected only `بدّي قهوة`. In the dialogue the question is `شو بتعملي هون؟`, which makes sense of the answer; on its own it does not.
- **Fix:** questionAudio `شو بتعمل هون؟ / شو بتعملي هون؟`, expected `أنا هون لأنّو بدّي قهوة` / `بدّي قهوة`.

### CA-22 · u08 checkpoint questions are contrived
- **Severity:** low · **Confidence:** medium · **Status:** KNOWN (u08/unit.yaml TODO line 2, word order); the logic point is NEW
- **Location:** `u08-everyday-questions/unit.yaml:103-144`
- **Evidence:**
  - Samira: «بدّي قهوة», then the learner asks `مع مين بدِّك قهوة؟` and `إيمتى بدِّك قهوة؟` while sitting in a café.
  - `ليش هلّق؟ — لأنّو ما عندي وقت` ("why now? because I have no time") is close to a non sequitur.
  - `كيف كريم؟` may be less natural than `كيفو كريم؟` / `شو أخبار كريم؟` (needs native check).
- **Fix:** a scene that motivates each question word, e.g. `مين هاي؟` (Judy at the next table), `إيمتى بتروحي؟` (too early), or keep the frames but say "she wants a coffee **later** with Karim" so مع مين / إيمتى are natural: `بدّي قهوة مع كريم بعدين`.

### CA-23 · A café owner asks the customer "do you have money?"
- **Severity:** low · **Confidence:** medium · **Status:** NEW
- **Location:** `u06/unit.yaml:105-115` (checkpoint), `u06/l5.yaml:230-246`
- **Evidence:** `عندَك فلوس؟` from Abu Samir to a customer is socially awkward (it implies the customer can't pay).
- **Fix:** let the learner volunteer the amount while paying (`تفضّل، عندي عشرين شيكل`, U03 + U06 items). Or have Abu Samir ask `عندَك فكّة؟` (U04), which is natural at a till.

### CA-24 · Pointing phrases with nothing to point at
- **Severity:** low · **Confidence:** medium · **Status:** NEW
- **Location:** `u07-family/unit.yaml:95` (checkpoint user line `لأ، ما عندي ولاد. هاد أخوي وهاي أختي.`)
- **Evidence:** Abu Samir shows a photo; the learner has none, yet says "this is my brother and this is my sister".
- **Fix:** promptHe «… {הראה|הראי} לו תמונה של האחים שלך», or `عندي أخ وأخت` (needs the bare أخ / أخت items; spec u07 §11 q5).

### CA-25 · ة after ر is inconsistent
- **Severity:** low · **Confidence:** high · **Status:** KNOWN (K28)
- **Location:** `items.u07.yaml:416-440` (`كبيرة` כְּבִירֶה, `زغيرة` זְע'ִירֶה) against `عشرة` עַשְׁרַה, `سميرة` סַמִירַה, `الناصرة` אִנַּאצְרַה
- **Evidence:** the teacher's rule is "-a after خ ح ع ض ظ ق أ ص ط, usually ر".
- **Fix:** one decision under K28, then sweep u07.

### CA-26 · u01.l3 tip: everyday "evening" is عشيّة, صباح is "literary"
- **Severity:** low · **Confidence:** medium · **Status:** KNOWN (K8, still open)
- **Location:** `u01-greetings/l3.yaml:29-31`
- **Evidence:** new evidence for K8: Ben's native teacher uses المسا and الصبح as the everyday time words (*«No ب before time words (الصبح, الظهر, المسا)»*, teacher notes). The tip also writes עַשִׁיֶּה with a shin dot and אִצֻּבֶּח (vowel against the lexicon).
- **Fix:** rewrite: «בברכה {ar:صباح الخير}; במשפט רגיל "בבוקר" = {ar:الصبح} (אִצֻּבְּח), "בערב" = {ar:المسا} (אִלְמַסַא)». Drop the عشيّة claim or move it to hearAlso.

### CA-27 · جوّال is still the productive word for "mobile"
- **Severity:** low · **Confidence:** high · **Status:** KNOWN (K12; native consensus «בארץ تلفون ו-موبايل»)
- **Location:** `u04/l4.yaml:82-87` (type_ar «לסמירה יש נייד» accepts only `سميرة عندها جوّال`), `u04/l4.yaml:153-157` (speak `عندها جوّال`), `u04/l5.yaml:126-142` (speak_respond expects `عندي جوّال`); `items.u04.yaml:314` (no `acceptedVariants`)
- **Fix:** at least add `موبايل` and `تلفون` to `w.jawwal.acceptedVariants` and to the type_ar answers. Better, per K12: make موبايل the taught word.

### CA-28 · "אח / אחות" is ambiguous in a tile prompt
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Location:** `u02-introductions/l4.yaml:155` («וגם אני {אח|אחות}»)
- **Evidence:** reads as "I'm a brother/sister too". The fill_gap on line 59 already disambiguates with «(בבית חולים)».
- **Fix:** «וגם אני {אח|אחות} (סיעוד)».

### CA-29 · Shin dot and sun-letter notation are inconsistent
- **Severity:** low · **Confidence:** high · **Status:** NEW (partly in the validator warnings)
- **Location:**
  - shin dot `ׁ`: `תְשַׁרַּפְנַא` and `אִשַּׁרַף` (u02 ×25, u03/l5:117), `עַשְׁרַה` / `עִשְׁרִין` (u06), `אִשַּׁאי?` (u06/l2:97), `עַשִׁיֶּה` (u01/l3:31), `עַשַּׁאן` (items.u08);
  - sun letter written as shva + doubled letter `אִשְׁשַארִע` (u05/l4:90,95; items.u05:119,125).
- **Evidence:** everywhere else the course writes ש without a dot and marks assimilation with a dagesh (`אִסּוּא`, `אִצַּיְדַלִיֶּה`, `אִנַּאצְרַה`).
- **Fix:** drop the shin dots; write `אִשַּארִע`.

### CA-30 · u08 culture card transliterates with qamats
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Location:** `u08-everyday-questions/unit.yaml:61` (`מָאזָא, לִמָאזָא, מָתָא`)
- **Fix:** follow §4: `מַאדַא, לִמַאדַא, מַתַא` (or wrap them as `{ar:ماذا}` etc.).

### CA-31 · u05 tip: "يسار is never said"
- **Severity:** low · **Confidence:** medium · **Status:** NEW (the bare يمين / شمال without ع is KNOWN TODO u05 q4)
- **Location:** `u05-where/l3.yaml:146-148`; `items.u05.yaml` `w.shmaal` msaContrast
- **Evidence:** *«בדיבור לא אומרים يسار — זו צורה ספרותית»*. ع اليسار is heard in Palestinian cities alongside ع الشمال.
- **Fix:** needs native check. Soften to «בדיבור אומרים בדרך כלל شمال (يسار נשמע פחות)», and teach `ع اليمين / ع الشمال` per the TODO.

### CA-32 · native-review questionnaire misstates the taught word for "there"
- **Severity:** low · **Confidence:** high · **Status:** NEW (doc)
- **Location:** `docs/curriculum/audit/native-review.md:110-112` («מלמדים: هونיק», which also has mixed Hebrew letters)
- **Evidence:** the course teaches `هناك` (`items.u05.yaml:50`), with هونيك as hearAlso. Reviewers were asked about the wrong form.
- **Fix:** correct the line before the next round of native review.

### CA-33 · Unit specs have drifted from the content
- **Severity:** low · **Confidence:** high · **Status:** NEW
- **Location:** `docs/curriculum/u01.md` … `u08.md`
- **Evidence:**
  - slash-gender «תוכל/י», «את/ה» in §1 everywhere;
  - inta transliterations `אִנְתַ` (u01–u03, u07, u08 tables), against אִנְתֶה since 1.9.60;
  - u02 `מְמַרֵּצ'ֶה` (content: -ַה);
  - u04 culture «(ולא "טואלט")» (content changed after K16);
  - u06 «11–19 … ‑אשר» (see CA-06);
  - u03 §8 يسلمو (CA-03);
  - u07 culture «متجوّز؟ שאלות פתיחה».
- **Fix:** a one-pass refresh, or a banner «the YAML is authoritative; this spec is historical».

### CA-34 · Feminine profession forms: inconsistent vowel elision
- **Severity:** low · **Confidence:** medium · **Status:** KNOWN (u02 audit doubt «ṭālbe / mmarrḍa»)
- **Location:** `items.u02.yaml` `w.muhandis` (מְהַנְדְסֶה) and `w.mubarmij` (מְבַרְמְג'ֶה), both elided, against `w.talib` (טַאלִבֶה) and `w.muallim` (מְעַלֵּמֶה), not elided
- **Fix:** with the native check, use ṭālbe טַאלְבֶּה and mʕallme מְעַלְּמֶה (also covers CA-01's ב).

### CA-35 · u07.l4 tip on the -o / -h suffix
- **Severity:** low · **Confidence:** medium · **Status:** KNOWN (u07 spec Q4 / file TODO)
- **Location:** `u07-family/l4.yaml:30-37`
- **Evidence:** *«אחרי תנועה … נשמעת כמו "ה": أخوه (אַח'וּה)»*. In speech it is *axū* (stressed long ū, with h barely audible), and final ה is silent to a Hebrew reader anyway. The spelling also mixes ـو (اسمو، أختو) with ـه (أخوه).
- **Fix:** «אחרי תנועה הסיומת כמעט לא נשמעת: أخوه = אַח'וּ (הדגש על הוּ)». Decide one spelling convention.

### CA-36 · u04.l4 fill_gap distractor is natural Arabic
- **Severity:** low · **Confidence:** medium · **Status:** NEW
- **Location:** `u04-there-is/l4.yaml:49-60`
- **Evidence:** options `في` / `عندي` / `عندك` for «יש ויי-פיי?». `عندك واي فاي؟` (to the owner) is a perfectly normal question, yet the explanation says wifi is "not owned by a person".
- **Fix:** drop `عندك` from the options (keep في / عندي), or rephrase meaningHe to «יש ויי-פיי במקום?».

### CA-37 · Arabic tatweel inside heTranslit
- **Severity:** nit · **Confidence:** high · **Status:** NEW
- **Location:** `items.u07.yaml:328` (`g.poss_suffix` heTranslit `ـִי · ـַכּ / ـִכּ · ـוֹ · ـְהַא`)
- **Fix:** use a Hebrew hyphen: `-ִי · -ַכּ / -ִכּ · -וֹ · -הַא`. Arabic script in heTranslit is the translit-warnings issue #1 class.

### CA-38 · Misspelling accepted silently
- **Severity:** nit · **Confidence:** high · **Status:** NEW
- **Location:** `u07-family/l4.yaml:71-80` (type_ar answers include `أخوو` / `אחוו`)
- **Fix:** keep it accepted if wanted, but as an "almost" or with a spelling note; the validator flags it as an unknown stem.

### CA-39 · Awkward Hebrew paraphrase
- **Severity:** nit · **Confidence:** high · **Status:** NEW
- **Location:** `u02-introductions/l1.yaml:154` («בערך כמו "בכיף, ודאי שגם לי נעים"»)
- **Fix:** «בערך כמו "גם לי נעים מאוד" (מילולית: "הכבוד הוא שלנו")».

### CA-40 · Stale and misleading TODO comments
- **Severity:** nit · **Confidence:** high · **Status:** NEW
- **Location:** `u02-introductions/l5.yaml:1` (mentions `أنا أبو سمير`, which is not in the dialogue); `items.u02.yaml` comment `תشرّفنا` (mixed script)
- **Fix:** delete or correct them.

---

## Improvement ideas for u01–u08 (not defects)

1. **u08 rescue phrases.** The unit's promise is «להציל שיחה כשלא הבנת», but it lacks the two phrases learners need most: `كمان مرّة` ("again") and `شوي شوي` / `ممكن تحكي شوي شوي؟` ("slowly"). Both are on the teacher's classroom list. Add them as items in l4/l5.
2. **u01 farewells and replies.** Add `باي` / `يلّا باي` as hearAlso or a light item (the teacher: «باي is very common»; the spec already lists يلّا باي in u01 §6), and `مرحبتين` as the reply to مرحبا.
3. **u02 introductions.** `وين ساكن؟ / وين ساكنة؟` → `ساكن في …` and `قدّيش عمرك؟` are the next questions in every real introduction (teacher list). They are good candidates for u02 or as early u12 items.
4. **u03 ordering.** `ممكن …؟` ("can I have …?") is the single most useful café frame after بدّي (it also returns in u23/u29). Consider a hearAlso or a light item in u03.l5.
5. **u05 directions.** Teach `ع اليمين / ع الشمال` (TODO q4) plus `جنب` ("next to") and `قبال` ("opposite"). These fit the culture card on landmarks («ליד הצומת»).
6. **u06 dual.** `شيكلين` is in the grammar tip and hearAlso but is never practiced, although the native consensus was «לשני שקלים אומרים شيكلين». Add one tile and one listen exercise.
7. **u07 plural demonstrative.** «אלה ילדים» was decided as `هدول ولاد` (native-review.md), yet هدول is never taught. «هدول ولادي» is the natural photo line for this unit. Add `w.hadol` to u07.l3.
8. **u07 reply to ما شاء الله.** The culture card mentions الله يخلّيك but it is never practiced. Add a speak_respond: Abu Samir says `ما شاء الله!` about the learner's child → `الله يخلّيك` (teaches the full exchange, ADR 0016 "usable correction").
9. **u04 negatives.** Once D11 is decided, add `فش` / `مفش` as hearAlso on `c.ma_fi` (the teacher writes them) so learners recognize the most frequent street form.
10. **ADR 0021 coverage.** u01.l5 and u02.l5 still have no dialogue `say` line (validator warning, open item I31). Natural candidates: u01.l5 `يسلمو. مع السلامة!`, and u02.l5 `أنا من تل أبيب. وإنتِ؟` (currently a tile line).
11. **Validator rules suggested by this audit:**
    - ב without dagesh in heTranslit (CA-01);
    - tokens that mix Hebrew and Arabic letters in any learner-visible field (CA-16);
    - a tile answer containing بس / هلّق / كمان that has no `alsoAccept` for the moved order (CA-02);
    - two lexicon items with an identical `he[0]` (CA-07).
