# Curriculum audit: u09–u16 (read-only)

Scope: every lesson file and unit.yaml in `content/units/u09-*` to `u16-*`, the lexicon items those units introduce (`content/lexicon/items.u09.yaml` … `items.u16.yaml`), and a spot-check of `docs/curriculum/u09.md`–`u16.md`. I read the local checkout (main c78e4bbb, 1.9.66) and then re-checked every finding against **origin/main (1.9.80)**. origin adds catch-up lessons u09.l7–l8, u10.l7–l9, u11.l7–l8 and u12.l7–l10, plus their lexicon items, and I reviewed all of those too. In existing files origin only drops "(גבר)/(אישה)" notes from some prompts, so no finding below is fixed there. Line numbers are local main; they are identical on origin for the files that changed, because every origin change replaces one line with one line.

Validator: 0 errors. There are 41 warnings in scope: heTranslit mismatches (غرفة construct ת, دانيال, إنجليزي hard g, احدعش, hearAlso spellings) and unknown stems (Egyptian or MSA distractors).

Tags: NEW = in none of docs/open-items.md (origin), docs/plans/2026-10-audit.md, docs/curriculum/audit/* or the unit TODOs; KNOWN(id) = already tracked. Severity follows the audit plan: high = a learner is marked wrong, or the course teaches something false or incoherent.

Counts: critical 0 · high 2 · medium 8 · low 19 · nit 6 (35 findings).

---

## High

### CB-01 · Optional يوم no longer works for Tuesday and Wednesday in Arabic script (regression)
- Severity: high · Confidence: high (verified by running `optionalYomVariants`)
- Location: `packages/core/src/answer-match/optional-words.ts:17-21` (AR_WEEKDAYS). It hits `content/units/u11-time-days/l3.yaml:91` (say_he_to_ar "יום רביעי" → `الأربعا`) and every typed or spoken answer whose target holds الثلاثا/الأربعا (the u11.l5 dialogue, u11.l7 on origin, later warm-ups).
- Evidence: in 1.9.59 the lexicon moved to `الثلاثا` / `الأربعا`. AR_WEEKDAYS lists `التلات, الثلاث, الثلاثاء, التلاتاء, الأربع, الأربعاء`, and `normalizeArabic` keeps the final ء, so neither new form is in the set. `optionalYomVariants('الأربعا','ar')` → `[]` and `('الثلاثا','ar')` → `[]`, against `('الأحد','ar')` → `["يوم الأحد"]`. Hebrew-letter mode still works (`יוֹם אִלְאַרְבַּעַא`).
- Why it matters: this is exactly the learner report of 2026-10-21 ("יום רביעי": يوم الأربع was marked wrong), which the module was written to fix. It is back for the forms the course now teaches. A learner who says or types يوم الأربعا, as the tile, speak and listen_type exercises in the same lesson model, is marked wrong.
- Best fix: add `الثلاثا`, `الأربعا` (and `التلاتا`) to AR_WEEKDAYS, plus a test that builds the set from the lexicon's weekday items and their `acceptedVariants`/`hearAlso`, so the next spelling change cannot drift again. Until then, add `alsoAccept: يوم الأربعا ⟨יוֹם אִלְאַרְבַּעַא⟩` to u11.l3 ex14.
- NEW (a regression of the 2026-10-21 report fix)

### CB-02 · u15.l5 real-life dialogue does not hold together and teaches الخطّ مشغول wrongly
- Severity: high · Confidence: high
- Location: `content/units/u15-phone/l5.yaml:41-140` (dialogue). Key lines: 79 (Karim line 5), 88 (user line 6), the Karim line 7 that follows, line 9.
- Evidence, line by line. Karim (line 1) answers `أهلين! ألو؟ مين معي؟` ("Ahlen! Hello? Who is it?"). Then, in the middle of the call, he says `الخطّ مشغول. أنا مشغول. بحكيك بعدين.` ("The line is busy. I'm busy. I'll talk to you later"). The user replies `مش هلّق. ابعتلي العنوان على الواتساب.` ("Not now. Send me the address on WhatsApp."). Karim, who placed the call, then asks `شو نمرتك؟ والصورة كمان.` (no photo was ever mentioned). The user says `ببعت النمرة. وببعت الصورة.`, and Karim answers `شوف الرسالة. النمرة على الواتساب.`
- Why it matters: الخطّ مشغول means the engaged tone you get when you call and the other side is on another call. You cannot say it inside a live conversation. "مش هلّق" is not an answer to "I'll talk to you later". The caller asking for the number of the person he dialled makes no sense. This is the unit's capstone conversation. It is pure chunk-stringing, so it models non-communication and a wrong use of a just-taught phrase (u15.l2 teaches الخطّ مشغول = "הקו תפוס" correctly). Compare the coherent u15.l6 story.
- Best fix: rewrite the dialogue around one goal. A suggestion, needs native check, every word already taught in u15:
  1. karim: `ألو؟ مين معي؟`
  2. user: `معك دانيال/دانيالا. بتسمعني؟` (say)
  3. karim: `لأ، ما بسمعك. في دوشة. احكي شوي شوي.`
  4. user: `ما في شبكة هون. لحظة.` (say)
  5. karim: `هلّق منيح. شو بدّك؟`
  6. user: `ابعتلي العنوان على الواتساب، لو سمحت.` (tile)
  7. karim: `تمام. وشو نمرتك؟`
  8. user: select an answer about sending the number
  9. karim: `شوف الرسالة على الواتساب.`
  10. user: `بحكيك بعدين. مع السلامة!`

  Move `الخطّ مشغول` to a situation where it fits: "you call Karim and hear the busy tone; say what happened".
- NEW

---

## Medium

### CB-03 · msaContrast notes shown to learners carry authoring jargon, Latin transliteration, wrong notes or "MSA" cards identical to the spoken word
- Severity: medium · Confidence: high (IntroCard renders `msaContrast.note` verbatim: `apps/mobile/src/features/lesson/exercises/IntroCard.tsx:83-101`)
- Locations and evidence:
  - Jargon "בבלוק-ליסט" / "צ'אנק" / "התשובה הנדרשת" / "אסורים כתשובה נדרשת": items.u10 `f.aateeni_X` (L2: "אריד ומן פצ'לך בבלוק-ליסט"), `c.addesh_elkeelo` (L223); items.u11 `c.addesh_issa3a` (L19), `c.rah_aji` (L460: "سوف/سـ בבלוק-ליסט; צ'אנק קפוא, לא נטיית עתיד"); items.u12 `c.shu_shughlak`, `f.bahki_X`, `w.ihna`; items.u13 `c.biddi_arooh`; items.u15 `w.numra` ("התשובה הנדרשת نمرة. رقم רק hear-also"), `c.bahkiik_baadeen`, `w.dawsha`, `c.mish_hallaq`; items.u16 `w.udn`, `c.shu_maalak`, `c.mish_ta3baan`, `c.biddi_ashoof_doktor`.
  - Wrong note: `c.shu_maalak` shows the MSA form `ما بك` with the note "ماذا בבלוק-ליסט" (there is no ماذا); `c.mish_ta3baan` shows `لست` with the note "ليس בבלוק-ליסט".
  - The same spelling under "בדיבור" and "בספרותית": `w.sa3a` ساعة ("הגייה MSA sāʕah עם ة=ah"), `w.elduhr` الظهر ("ẓuhr … ḍuhr"), `w.yom` يوم ("yawm"), `w.abl` قبل ("qabl … ʔabl"). The card puts the word the learner just learned under the MSA label, with Latin phonetics a Hebrew-reading learner cannot read.
  - Contrast that is not an MSA equivalent: `c.ta3al` (items.u10 L368) and `c.yalla` both give `هيا`; MSA "come" is تعالَ.
- Why it matters: learner-facing copy talks about internal lint files and "the required answer". Identical-spelling contrast cards suggest the word is MSA.
- Best fix: rewrite each note as one learner sentence ("כך מדברים בחדשות ובספרים; בדיבור אומרים …"). Drop msaContrast where the spelling is the same (ساعة, الظهر, يوم, قبل), or turn it into a tip about pronunciation. A validator warning on notes containing "בלוק|צ'אנק|נדרש|[a-zA-Zāīūʕḥ]", or on `msaContrast.ar` equal to `text.ar`, would stop recurrence.
- NEW (K10 fixed only the backticks)

### CB-04 · u12.l3 tip teaches a false cognate: سبح ↔ שחה
- Severity: medium · Confidence: high
- Location: `content/units/u12-what-do-you-do/l3.yaml:35-45`
- Evidence: "כך גם {ar:بسبح} (אני שוחה): {ar:سبح} ↔ שחה."
- Why it matters: سبح (s-b-ḥ) is not the cognate of Hebrew שחה (ś-ḥ-h). The tip states a sound correspondence (س ↔ ש) on a pair that does not show it; the ב is missing. Learners who trust it will build false bridges.
- Best fix: keep `سمع ↔ שמע` and replace the second pair with a real one already met: `سبعة ↔ שבע`, `سلام ↔ שלום`, `اسم ↔ שם`.
- NEW

### CB-05 · Arabizi is "taught" but never practised; the canDo claims reading
- Severity: medium · Confidence: high
- Location: `content/units/u15-phone/l5.yaml:21-40` (intro g.arabizi + tip only); `content/units/u15-phone/unit.yaml` goalHe ("ו{b:לקרוא} ערביזי") and canDoHe ("לקרוא ba3den כ-بعدين").
- Evidence: no exercise in u15 (or on origin) shows an Arabizi string; `grep ba3den|mar7aba|2ahwe` finds only the grammar item. The learner never reads one Arabizi word.
- Why it matters: a promised can-do with zero retrieval. ADR 0016 asks for an honest picture of ability.
- Best fix: add two read_select or match_pairs exercises to u15.l5, for example a WhatsApp-style prompt `ba3den` → options بعدين / بكرا / هلّق, and `mar7aba, 2ahwe` → Arabic. Arabizi strings go in Hebrew-side fields or a dedicated field, since ArText.ar rejects Latin; check schema support. If that cannot be done, drop the canDo line.
- NEW

### CB-06 · u14.l4 recall "יש לי פגישה ביום חמישי" expects موعد in the lesson that has just taught اجتماع = "ישיבה / פגישת עבודה"
- Severity: medium · Confidence: high
- Location: `content/units/u14-home-work/l4.yaml:139-143` (say_he_to_ar → `عندي موعد يوم الخميس`); lexicon `w.ijtimaa3` he: "ישיבה / פגישת עבודה" (items.u14.yaml:447), `f.endi_ijtimaa3_X` "יש לי ישיבה ___".
- Why it matters: Hebrew פגישה maps to both items, and the fresh one is اجتماع. A learner who answers `عندي اجتماع يوم الخميس` is marked wrong, or must use "אמרתי נכון".
- Best fix: change the prompt to "יש לי תור ביום חמישי" (u11 glosses موعد as "פגישה / תור"), or add `alsoAccept: عندي اجتماع يوم الخميس ⟨עִנְדִי אִגְ'תִמַאע יוֹם אִלְח'ַמִיס⟩`. Sweep the other "פגישה" prompts from u14 on.
- NEW

### CB-07 · u15 grammar tip contradicts the u15.l2 explanation about مشغول
- Severity: medium · Confidence: high
- Location: `content/units/u15-phone/unit.yaml:82` against `content/units/u15-phone/l2.yaml:66-75`
- Evidence: the grammar tip says "{ar:مشغول} לפי מי שעסוק, לא לפי הקו." The l2 explainHe says "המילה خطّ … שם זכר, ולכן התואר הוא مشغول … הוא מתאים לקו, לא למי שמדברת."
- Why it matters: one says agreement follows the busy person, not the line; the other says it follows the line. Together they leave the learner unsure how الخطّ مشغول agrees. The tip line before it, "הכ״ף נשארת בתוך הביטוי.", is cryptic too.
- Best fix: "{ar:مشغول} מתאים למי שעסוק: {ar:أنا مشغول} / {ar:أنا مشغولة}. על הקו: {ar:الخطّ مشغول} (קו זכר)." Delete the כ״ף line, or say "הסיומת {ar:ـك/ـكِ} היא 'אותך' בתוך הביטוי".
- NEW

### CB-08 · u12.l5 dialogue: شو بتعمل هون؟ is answered with a profession and شو بتشتغل is a wrong tile; "في كمبيوتر." misreads
- Severity: medium · Confidence: medium-high
- Location: `content/units/u12-what-do-you-do/l5.yaml:28-98`; user line 6 (tile `آه. شو بتعمل هون؟`, distractors `شو بتشتغل | وين | قدّيش`) and Karim line 7 (L73 `أنا مبرمج. بكتب إيميل وبرنامج. في كمبيوتر.`).
- Why it matters:
  - The unit tip (l1:35, the culture card) teaches "on a profession you ask شو بتشتغل, not شو بتعمل". Here the learner must build شو بتعمل and gets an answer about a profession, while the taught question is offered as the wrong tile.
  - `في كمبيوتر.` on its own reads as "There is a computer." (the "there is" meaning practised in ex7 of this lesson, `في كمبيوتر هون`). "On a computer" is `على الكمبيوتر`.
  - The u12.l6 story has the same calque, `بشتغل كلّ يوم مع كمبيوتر` (L104, from Hebrew עם מחשב).
- Best fix: make user line 6 `آه. شو بتشتغل هون؟` with distractors `شو بتعمل | وين | قدّيش` (or keep شو بتعمل and remove شو بتشتغل from the tiles). Karim: `أنا مبرمج. بكتب برنامج على الكمبيوتر.` Story: `بشتغل كلّ يوم على الكمبيوتر.` على الكمبيوتر needs native check.
- NEW (the story TODO asks only about بكتب برنامج)

### CB-09 · MSA forms used as tile distractors (CLAUDE.md hard rule 1)
- Severity: medium · Confidence: high (validator flags them as unknown stems)
- Locations:
  - `u13-transport/l5.yaml:115-116` `حافلة`, `إلى`
  - `u15-phone/l5.yaml:95-96` `أرسل`, `انظر`
  - `u16-health/l5.yaml:95-97` `اذهب`, `طبيب`, `سعيد`
  - `u16-health/unit.yaml:170+`, checkpoint turn 6 `يسلمو. في موعد بكرا؟`, with the same `اذهب | طبيب | سعيد`, copy-pasted and unrelated to the sentence
  - `u11-time-days/l5.yaml:145` Egyptian `الساعة كام؟` as a select option
- Why it matters: rule 1 allows MSA only in msaContrast. Tiles show the forms with no 🚫 frame, so learners meet MSA spellings as course Arabic, and the word-gloss and tile layers have no lexicon entry for them. The u13 unit TODO says it was kept on purpose, which conflicts with the rule.
- Best fix: replace them with colloquial distractors already taught (u13: `وين رايح | باص | على`; u15: `ابعتيلي | شوف | مفتاح`; u16: `روح | دكتور | مبسوط`; checkpoint turn 6: `موعد`-related words such as `مبارح | قبل | صيدلية`). If the MSA-trap effect is wanted, use what_would_you_say with an explainHe, which frames the form.
- NEW for u15, u16 and the checkpoint; u13 is acknowledged in its unit TODO 27

### CB-10 · Unit specs u09–u16 are stale against the content and the 1.9.59/1.9.60 decisions
- Severity: medium (it misleads agents; CLAUDE.md says unit specs are the brief source) · Confidence: high
- Evidence:
  - `docs/curriculum/u11.md:6,23,49-50,296,327,371-372` still teach `الحد`, `التلات`, `الأربع` (lexicon: الأحد, الثلاثا, الأربعا).
  - `u12.md:17,31,51,89,154-155,169,234-236,291-351` use `عبريّ ⟨עִבְּרִי⟩` (now عبراني).
  - `u09.md:131` has `وإنتَ ⟨וּאִנְתַ⟩` (now אִנְתֶה).
  - `u13.md:131,349` still describes the L5 "dialogue-story" with umm_samir narration that ADR 0014 replaced.
- Best fix: a doc pass that syncs the §-tables and sentence banks with the lexicon, or a banner at the top of each spec: "Content wins; sections X, Y outdated since 1.9.59/60".
- NEW (K26 covered unit.yaml goals only)

---

## Low

### CB-11 · u16 Section-2 checkpoint: حمص without shadda; وخبز translit
- Location: `content/units/u16-health/unit.yaml:138,184`
- Evidence: `بدّي آكل حمص وخبز.` ⟨…חֻמֻּצ וַח'ֻבְּז⟩ and the rubric `{ar:حمص وخبز وقهوة}`. Everywhere else the course writes `حمّص`, and `و` is ⟨וּ⟩ (`وخبز` ⟨וּח'ֻבְּז⟩ in u09). Without the shadda the word also reads as the city حمص.
- Fix: `حمّص`, ⟨וּח'ֻבְּז⟩. The clip key may change (ElevenLabs take). · Confidence high · NEW

### CB-12 · شباك is missing its shadda
- Location: items.u14.yaml:126 `w.shubbak` `شباك ⟨שֻׁבַּאכּ⟩`; u14.l2 tiles and listen_select.
- §3.3 says shadda always, and the translit already marks the gemination. Fix: `شبّاك`. · Confidence high · NEW

### CB-13 · Holam placed on the consonant before ו: מַעֹו, אִלֹו
- Location: items.u14.yaml:356 (g.prep_pronoun `מַעֹו`, `אִלֹו`), :556 (c.ilo `אִלֹו`); u14.l5 ex9 `المفتاح إلو. الدفتر كمان إلو.` ⟨…אִלֹו…⟩, ex14 option.
- Same entry: عليك ⟨עַלַיכּ⟩ (ʕalēk → עַלֵיכּ) and عليكِ ⟨עַלַיְכִּ⟩ (K30), and معاه ⟨מַעַאָה⟩ with a qamats.
- Fix: מַעוֹ, אִלוֹ, עַלֵיכּ. · Confidence high · NEW (the عليكِ part is KNOWN(K30))

### CB-14 · سلامتك transliterated with a vowel that is not said
- Location: items.u16.yaml:397 `c.salamtak` ⟨סַלַאמִתַכּ / סַלַאמִתִכּ⟩; u16.l3, l5, l6.
- Two native reviewers write סַלַאמְתַכּ (salāmtak); reviewer 3 notes سلامتك is a pronoun suffix, not a construct, so the construct-i rule of u14 does not apply.
- Fix: סַלַאמְתַכּ / סַלַאמְתִכּ (needs native check). · Confidence medium · KNOWN(native-review-u12-u20 q21 responses; u16 unit TODO 17)

### CB-15 · u13.l1 tip "ב' בתחילת מילה פירושה 'ב'" uses an example where ب is the present marker
- Location: `content/units/u13-transport/l1.yaml:49-60`
- Evidence: the tip shows `بالباص` = באוטובוס, then `كيف بوصل لحيفا؟` as its example. The ب of بوصل is the present prefix the course taught in u12, not "in".
- Fix: drop that example or contrast the two explicitly: "{ar:بالباص}: ב = 'ב'. {ar:بوصل}: ב = הווה, כמו ב-u12." · Confidence high · NEW

### CB-16 · Other learner-facing copy that reads like authoring notes
- Locations and quotes:
  - `u10/unit.yaml:73` "רק הצ'אנקים האלה — לא פרדיגמה."
  - `u12/unit.yaml:82` "באני האלף נופלת." and :107 "התשובה הנדרשת: أنا دكتور"
  - `u12/l5.yaml:143` situationHe "{ענה|עני} בתשובה הנדרשת."
  - `u13/unit.yaml:102` "זו פריסה לתרגול, לא מפה." (and the card opens "כמו קודם, לפי מה שרואים:")
  - `u11/unit.yaml` "לא מטים פועל בזוגי."
- Fix: rephrase for learners ("כאן לומדים רק את שלושת הביטויים האלה", "ב'אני' לא שומעים את ה-א: בַּכְּתֻבּ", "{ענה|עני} כמו שעונים על מקצוע"). · Confidence high · NEW

### CB-17 · u16.l5 dialogue ends on an unmotivated "I'm a bit upset"
- Location: `content/units/u16-health/l5.yaml:138-142`
- Evidence: after `الحمد لله. تمّك منيح.` the user (say line) answers `أنا زعلان شوي. مع السلامة!`. Nothing in the scene motivates it, and زعلان itself is under native check.
- Also in this dialogue: Samira says `أنا ممرّضة` (KNOWN K34).
- Fix: close with `يسلمو. بدّي أرتاح هلّق. مع السلامة!` or `الحمد لله. يسلمو!`. · Confidence medium · NEW (K27 and K34 cover the gloss and the nurse)

### CB-18 · "Listening" lessons barely listen
- Location: u09.l3 (one listen_type plus a speak_respond prompt), u10.l3 (one listen_type plus a speak_respond), u12.l3, u13.l3 (one listen_type each).
- docs/04 §1 says L3 = הכתבה, choosing the answer to a heard question. Most L3s here are tile and recall lessons with one dictation.
- Fix: add one listen_select on a full sentence and one listen_type per L3 in a later pass. · Confidence high · NEW

### CB-19 · New items introduced and then never practised in their lesson, or only as distractors
- u09.l5: `w.ghada`, `w.asha` appear only as tile distractors.
- u10.l4: `w.tani` ثاني appears only as a distractor; the same lesson teaches `كمان واحد` for "another one", and the item's hearAlso says ثاني alone sounds wrong.
- u11.l5: `w.usbu3` appears only in a distractor.
- u13.l4: `c.biji`, `w.dawwar` (no exercise). u13.l5: `c.byoosal` (story only).
- u14.l4: `w.ijtimaa3`, `f.endi_ijtimaa3_X` (only distractors in l4).
- u15.l5: `g.arabizi` (CB-05). u16.l5: `w.tumm` (only Samira says it).
- Fix: one recognition and one production use in the introducing lesson, or move the intro to where it is used. Replace `w.tani` with something useful (`شي تاني` comes in u10.l5 anyway). · Confidence high · NEW

### CB-20 · u09.l4 grammar lesson practises its grammar point once
- Location: `content/units/u09-food-drink/l4.yaml` (g.biddi_verb: verb person after بدّ, آكل/تاكل/تاكلي)
- Only one fill_gap (ex11) targets it; no exercise makes the learner produce بدّك تاكل / بدِّك تاكلي (the u09.l5 dialogue has Abu Samir say them).
- Fix: replace one of the three بحبّ tiles with "{שאל|שאלי} את כרים אם הוא רוצה לאכול" → `بدّك تاكل؟`, and one with Samira → `بدِّك تاكلي؟`. · Confidence high · NEW

### CB-21 · Natural answers missing from alsoAccept (في/بـ, mobile, recall variants)
- `بحيفا` / `بشركة` not accepted: u12.l3 ex14 (L87), the u12.l5 dialogue say line 2, u14.l5 ex10 (`بشتغل في شركة في حيفا`). All three native reviewers call بحيفا natural.
- `عندها موبايل/تلفون` not accepted: u15.l3 ex17 (`عندها جوّال`); the reviewers: "בארץ تلفون ו-موبايل; جوّال is the West Bank word".
- `بحكي معك بعدين` neither hear-also nor accepted (two of three reviewers prefer it): u15 c.bahkiik_baadeen.
- `حرارة` for fever: u16 (two reviewers).
- Fix: add them as alsoAccept / acceptedVariants. · Confidence high · KNOWN(K13, K12; u15 unit TODO 7; u16 unit TODO 18)

### CB-22 · u11 w.mbareh hearAlso labels امبارح "מצרית"
- Location: items.u11.yaml:161
- امبارح (imbāreḥ) is everyday Palestinian too, as one native speaker said. The label teaches the learner to treat a common local form as foreign.
- Fix: region "נשמע גם, במיוחד בגליל ובמשולש" and add it to acceptedVariants (needs native check). · Confidence medium · KNOWN(native-review.md q7, unanswered)

### CB-23 · hearAlso used for things that are not spoken variants
- `w.shughol` hearAlso بريك ("break"), `w.tani` hearAlso كمان واحد, `w.ijr` hearAlso رجّال ("גבר לא רגל"), and MSA forms filed as hearAlso: `ضجة` (also missing its shadda), `حمّى`, `فم`, `سرير`, `رجل`, `أذن`, `طماطم`, `بطاطس`. `f.bashtghil_X` and `f.ba3ref_X` hearAlso list the hypercorrections بأشتغل / بأعرف.
- Why it matters: hearAlso feeds word-gloss matching (`packages/core/src/text/word-gloss.ts:93`), so these forms are glossed as if they were course words. The field is meant for "you'll also hear" variants (docs/04 §2).
- Fix: move warnings to tip cards or msaContrast; keep hearAlso for real spoken variants. · Confidence medium · NEW

### CB-24 · رسالة is glossed only as "מכתב" but used as "הודעה"
- Location: items.u14.yaml:494 `w.risale` he: [מכתב]; u15.l3 ex13 prompt "לשלוח את ההודעה" → `ابعتلي الرسالة`; u15.l5/l6 WhatsApp messages.
- Fix: he: [מכתב, הודעה]. · Confidence high · NEW

### CB-25 · u16.l1 tip says ضهر and الظهر share a root while spelling them with different letters
- Location: `content/units/u16-health/l1.yaml:33-38` (the file's own TODO notes الضُّهر vs the lexicon الظهر)
- Reviewer 2 says the dictionary spelling of "back" is ظهر.
- Fix: decide the spelling; if ضهر stays, say "נשמעות דומה, ותנועה מבדילה ביניהן" rather than "אותו שורש". · KNOWN(u16 l1 TODO; native-review-u12-u20 q32)

### CB-26 · u12 catch-up (origin): وظيفة glossed only as "שיעורי בית"
- Location: origin `items.u12.yaml` w.wazeefe; origin u12.l7 dialogue line 6 `أنا كمان عندي وظيفة`, which comes right after the user asked Samira `بتشتغلي؟`.
- وظيفة is also "job/position", and in that context a listener may hear "I also have a job".
- Fix: he: [שיעורי בית, משרה]; in the dialogue `أنا كمان عندي وظيفة بكرا` or `… وظيفة للبيت` (needs native check). · Confidence medium · NEW

### CB-27 · u10.l9 catch-up (origin): Samira's role shifts mid-dialogue
- Location: origin `content/units/u10-market/l9.yaml` dialogue
- Samira opens like a shop seller, `أهلين! شو بدّك؟`, then acts as a shopping friend: `يلّا! الأواعي في السوق أرخص`, the learner tells her to carry the bag, she tells the learner to bring the كيس.
- Fix: open with a friend's line, `يلّا عالسوق؟ شو بدّك تشتري؟` (uses c.biddi_ashtri). · Confidence medium · NEW

### CB-28 · u12.l10 catch-up (origin): "I only watch" followed by "I always lose"
- Location: origin `content/units/u12-what-do-you-do/l10.yaml` dialogue lines 2 and 4
- `لأ، بحضر الكورة بس.` is followed by `بس أنا دايما بخسر!`. A learner who only watches does not lose.
- Fix: line 2 `أحيانا بلعب، بس بحضر الكورة أكتر` is beyond scope; simpler, make line 4 `بس أنا ما بعرف ألعب كورة!` (needs native check) or drop the conflict. · Confidence medium · NEW

### CB-29 · u09.l3 speak_respond to صحّتين accepts only يسلمو / شكرا كتير
- Location: `content/units/u09-food-drink/l3.yaml:124-134`
- The customary reply, confirmed by the teacher, is `على قلبك` (also `الله يسلّمك`). Neither is accepted, and the culture card does not mention them.
- Fix: add `على قلبك ⟨עַלַא אַלְבַּכּ⟩` to expected, and one line in the culture card. Teach it fully in u25. · Confidence medium · NEW

---

## Nit

### CB-30 · Transliteration and spelling inconsistencies within u09–u16 (and origin catch-ups)
- Final ص/ض: `رخيص ⟨רְח'ִיץ⟩` (u10.l3 ex13) vs `أرخص ⟨אַרְחַ'צ⟩`; `بيض ⟨בֵּיצ'⟩` vs `مريض ⟨מַרִיץ'⟩`.
- Shin dot used only sometimes: `עִשְׁרִין`, `שֻׁע'וֹל`, `אִשַׁארַה`, `מַשְׁע'וּל`, `שַׁבַּכֶּה` vs plain ש everywhere else.
- Dagesh on non-geminate ד/ת: `דֹּכְּתוֹר` (u16) vs `דֹכְּתוֹר` (u12); `תַּעְבַּאן`, `תַּכְּסִי`, `דּוֹשֶה`, `דְּע'רִי`, `וּבַּעְדֵין` vs `וּבַעְדֵין`.
- `بريك ⟨בְּרֵיכּ⟩` (items.u12) vs `⟨בְּרֵיק⟩` (items.u14).
- و: `وأنا ⟨וַאַנַא⟩` (u14.l6 L6) vs ⟨וּאַנַא⟩; `وخبز ⟨וַח'ֻבְּז⟩` (checkpoint).
- Fem. بدّك: `بدِّك` (u09–u11) vs `بدّكِ` (u16.l5, u16 checkpoint).
- `لو سمحتِ ⟨סַמַחְתִּי⟩` with yod (u14.l5 Karim f, origin u10.l9) vs ⟨אִנְתִ⟩ / ⟨מַעִכּ⟩ without.
- `باص ⟨בַּאס⟩` and `صالون ⟨סַאלוֹן⟩` with ס against the §4 ص→צ rule.
- `دولاب ⟨דֻלַאבּ⟩` missing ו (validator warning).
- `مرّتين ⟨מַרְתֵין⟩` without the dagesh for the shadda (origin u11.l7).
- `الشاي ⟨אִשָּאי⟩` with a qamats (origin u09.l7, against §4 ā = ַא).
- `سميرة ⟨סְמִירַה⟩` (origin u12.l7 tip) vs ⟨סַמִירַה⟩.
- `حبّة ⟨חַבֵּה⟩` with a tsere vs segol ـֶה elsewhere.
- Several strings differ only in Unicode niqqud order (الساعة, السبت, الصبح, الدكتور, ببعت).
- Fix: one normalisation pass plus a validator rule (NFC-like niqqud order; shin dot policy). · KNOWN(K17, K18, translit-warnings-2026-10 #2/#5 for the yod and دانيال parts); the rest NEW

### CB-31 · u12.l2 ex15 explainHe refers to an option that is not there
- `content/units/u12-what-do-you-do/l2.yaml:110`: "…ולא {ar:عربيّة}". No option is عربيّة. Also masculine-only "(אני מדבר קצת ערבית)". · NEW

### CB-32 · Arabic letters glued inside Hebrew words
- items.u13.yaml:266 "נדרש עלى או לـ", :269 "לא עالحيفا"; items.u10.yaml:64 (shown msa note) "نصف וكيلوغرام" breaks bidi.
- Fix: "על (עַלַא) או ל־". · NEW

### CB-33 · u11.l2 ex13 tile "ארוחת הצהריים בצהריים" → الغدا الظهر
- `content/units/u11-time-days/l2.yaml:87`: tautological Hebrew.
- Fix: "אני רוצה ארוחת צהריים בצהריים" → `بدّي غدا الظهر` (the unit TODO 23 suggests exactly this). · NEW

### CB-34 · Tiles carry punctuation inconsistently
- u14.l3 ex13/14/15 distractors `إلي.`, `دفتر.`, `معي.`, `عليّ.` next to `باب` without a period. · NEW

### CB-35 · Identical gender halves in a prompt
- u16.l4 ex17 "אני {חולה|חולה}" (I14 was closed on origin, so this one survived). Write "אני חולה". · NEW

---

## Known items re-observed (still open, no new finding)
- K13 (في = "in" never taught, بـ not accepted): u09.l6 L1, u12.l1/l3/l5, u14.l6 `ما في مفتاح في المطبخ` (two different في in one sentence).
- K12 جوّال: u14.l3 ex15, u15.l3 ex17.
- K22 `المحطّة مش بعيد`: u13.l3 ex18 questionAudio, u13.l5 dialogue line 3, u13.l6 story line 3.
- K27 زعلان = "מוטרד": items.u16 L310, u16.l3 ex11, u16.l5 line 10.
- K28/K30: `دوّار ⟨דֻוַּאר⟩`, `سوّاق ⟨סֻוַּאא⟩`, `وقّف ⟨וַאְאֵף⟩` vs hearAlso `⟨וּאַף⟩`.
- K34: Samira `أنا ممرّضة` (u16.l5).
- K29 / translit #5: `دانيال ⟨דַּנְיַאל⟩` (u15.l5).
- K17: `إنجليزيّ ⟨אִנְגְּלִיזִי⟩` hard g; `الاثنين ⟨אִלְאִתְנֵין⟩`.
- D10 (تاكل vs توكل): u09 throughout.
- N6: story closing answers.
- A5: story-answer clips.
- Unit TODOs not yet acted on: u14 تبعي for "mine" (reviewer 3, TODO 16); u13 اركب الباص as the unambiguous form (reviewers 2 and 3, decided otherwise 2026-10-03); u16 إدن vs دان (low-confidence reviewer).

## Origin catch-up lessons (u09.l7–l8, u10.l7–l9, u11.l7–l8, u12.l7–l10): overall
They are clean and natural, with good bridges: the months tip ("نيسان הוא תמיד אפריל"), جامعة ↔ ג־מ־ע, بقرا ↔ קרא, the tens tip ending in ־ין, the م-of-place tip. Each has a short coherent dialogue with a say line, ≥2 say_he_to_ar, and alsoAccept on the open recall items. Issues found: CB-26, CB-27, CB-28, plus the nits in CB-30 (אִשָּאי, סְמִירַה, מַרְתֵין) and u09.l8 ex16 `type_ar` "עוגה" accepting only كعكة (add the hear-also كيكة). `موسيقى ⟨מוּסִיאַא⟩` (ق as ʔ in a learned word) needs native check, since §2 allows q in "high" words.

---

## Improvement ideas
1. **Generate the weekday sets in optional-words.ts from the lexicon** (CB-01). Add a core test that runs every say_he_to_ar / type_ar / listen_type target through the matcher with optional يوم and with each `acceptedVariants` form. Any future spelling decision (like 1.9.59) then shows up as a failing test, not as a learner report.
2. **Validator rules for learner-facing copy:** flag "בלוק|צ'אנק|פרדיגמה|התשובה הנדרשת|נדרש" and Latin phonetics in msaContrast.note, grammarTip, cultureCards, explainHe and situationHe; flag `msaContrast.ar === text.ar`; flag tile distractors that are not composed of lexicon stems (CB-09). The stem check already exists as a warning; making it an error for distractors would do.
3. **A "coherence read" step for every real-life dialogue:** one agent pass that paraphrases each dialogue in Hebrew line by line and asks "does each line answer the previous one?". It would have caught CB-02, CB-08, CB-17, CB-27 and CB-28.
4. **Topic gaps worth a catch-up lesson** (several are already in I35):
   - u13: `لوين` (I35), `وصّلني على …` for taxis (u13.l6 TODO).
   - u15: `مين عم يحكي؟`, `بحكي معك بعدين` (reviewers), `ما في إرسال`.
   - u16: `حرارة`, `الله يشفيك` (deferred to u25), `صيدلية` is reviewed but never introduced in u16 itself.
   - u09: `على قلبك` as the answer to `صحّتين`.
5. **Teach في = "in" with one tip card in u09** and accept `بـ` from there on (K13). Every u09–u16 story leans on it.
6. **Arabizi:** add a reading drill (CB-05), with Arabizi strings stored in a non-ArText field so the Arabic-only validator rule holds.
7. **Sync the u09–u16 specs** (CB-10), or mark them historical once the content is the source of truth. The template still points agents at them.
