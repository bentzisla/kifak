# Curriculum audit · Units 17–24 (Section 3: past, weak past, negation, future, describing, was/had, must/can, story about me)

Scope: content/units/u17-* … u24-* (every unit.yaml and l1–l6.yaml read in full), content/lexicon/items.u17.yaml … items.u24.yaml (every item), docs/curriculum/u17.md–u24.md (open-question sections and grammar/MSA/hear-also tables). Read-only. Checked against **origin/main (1.9.80)**: in scope only three lines changed since the local main (c.mish_rah gloss, two `speaker:` fields); none of the findings below is fixed there. NEW/KNOWN tags use `git show origin/main:docs/open-items.md` and docs/plans/2026-10-audit.md (note: origin/main dropped open item I14, so the say_he_to_ar spiral claim is no longer tracked anywhere).

Validator (`node tools/validate-content/index.mjs content --json`): 0 errors; the u17–u24 warnings are translit-tool noise (كتبوا ‑وا, إن شاء الله as one word, construct-state ة, ق hear-also) except the four "not composed of known stems" lines (u21.l5 ×2, u23.l5 l8, u24.l5 l8), discussed below.

Severity counts: **critical 0 · high 4 · medium 8 · low 28 · nit 12** (52 findings).

---

## Cross-unit

### CC-X01 `byGender` used for the gender of a third person / of the thing described, not of the addressee
- Severity: high · Confidence: high · Status: NEW (same family as K1, which was addressee vs learner; this is subject vs learner)
- Location: content/lexicon/items.u18.yaml `f.raah_3ala_X` (l23), `f.ija_min_X` (l128); items.u19.yaml `c.ma_raah` (l81), `c.ma_ija` (l103), `c.lissa_ma_ija` (l421), `c.mish_mneeh` (l315), `c.mish_jaay` (l293); items.u20.yaml `c.rah_trooh` (l125, he[] even lists "היא תלך"); items.u21.yaml `w.taweel`, `w.qaseer`, `w.jdeed`, `w.adeem`, `w.shatir`, `w.hadi`, `w.tayyeb`, `w.kaslaan`, `w.latif`, `w.ahmar`, `w.azraq`, `w.akhdar`, `w.aswad`, `w.abyad`, `c.shu_shaklo`, `f.lawno_X`; items.u22.yaml `c.kaan_byishtghil` (l309), `c.kaan_endu` (l489); items.u23.yaml `c.biqdar` (l225)
- Evidence: `c.kaan_endu: byGender {m: كان عنده, f: كان عندها}, he: [היה לו, היה לה]`; `c.ma_raah: {m: ما راح, f: ما راحت}, he: [הוא לא הלך, היא לא הלכה]`.
- Why it matters: `byGender` is resolved by the **learner's** gender (docs/05 §2; IntroCard plays/shows the learner's form). Generated reviews (`packages/core/src/practice/generate.ts` `askedForm`: for a `byGender` item "its text and `he[0]`"; say_he_to_ar `promptHe: asked.he, target: asked.text`) therefore ask a woman learner "היה לו" and expect كان عندها, "הוא היה עובד" → كانت بتشتغل, "הוא לא הלך" → ما راحت, "גבוה" → طويلة, "איך הוא נראה?" → شو شكلها؟. A man learner never hears the feminine form on the intro card's audio. This teaches wrong agreement exactly in the units whose subject is agreement.
- Fix: write these items in the established "A / B" form without `byGender` (as `c.darast` "درست / درس" with he "למדתי / הוא למד"), so `askedForm` pairs each Arabic form with its own Hebrew: e.g. `c.kaan_endu` ar `كان عنده / كان عندها`, heTranslit `כַּאן עִנְדוֹ / כַּאן עִנְדְהַא`, he[0] `היה לו / היה לה`; `w.taweel` ar `طويل / طويلة`, he[0] `גבוה / גבוהה`, he[1] `ארוך / ארוכה`; `c.rah_trooh` keep `byGender` (it *is* addressee) but drop "היא תלך" from he[]. Also add a validator warning: a `byGender` item whose he[] names 3rd persons (הוא/היא/לו/לה). Keep `byGender` only for addressee forms (شو ناوي؟, لازم تستنّى …) and the learner's own adjective (صرت تعبان/ة, ناوي/ة, مضطرّ/ة).

### CC-X02 ADR 0019 spiral not met in u17–u24: 0 of 58 `say_he_to_ar` recall an earlier unit; two targets are new Arabic
- Severity: medium · Confidence: high · Status: NEW (the old I14 row claimed "about a third recalling earlier units, targets copied verbatim"; origin/main deleted I14)
- Location: every `say_he_to_ar` in u17–u24 (list produced by script); new Arabic: content/units/u20-future-plans/l5.yaml:87 `ناوي أسبح على البحر`, content/units/u23-must-can-allowed/l3.yaml:99 `مش مسموح أدخل هلّق` (appear nowhere else in the course)
- Evidence: all 58 targets copy a sentence of the same unit, mostly from the previous lesson's tile_build (u17.l3 "אני כתבתי אימייל" = u17.l2 tile/speak; u22.l5 three targets = u22.l4 tiles).
- Why it matters: ADR 0019 §1 "about a third of a unit's say_he_to_ar recall sentences of earlier units… no new Arabic, so no native review". Section 3 is where Section 1–2 items (بدّي, عندي, بشتغل, وين, قدّيش, بوجعني…) stop coming back; the two new targets bypassed native review.
- Fix: in each of u17–u24 convert 2–3 targets to verbatim earlier-unit sentences that fit the unit's grammar (e.g. u17: `بدّي آكل` → keep, add `عندي اجتماع` (u14); u19: `ما عندي وقت`, `ما في باص` (u13/u22 wording); u20: `رح أجي بكرا` (u11)); replace the two new targets with existing text (`ناوية أروح على حيفا` exists; for u23 use `مش مسموح آكل هون` from u23.l3 wwys). Re-open I14 or add a row.

### CC-X03 Learning items introduced but never practised after the intro card
- Severity: low · Confidence: high · Status: NEW
- Location: u18 `c.ulna` قلنا, `c.aalu` قالوا (tip only, l4:44); u19 `c.ma_brooh` (tip only), `c.ma_btihki`, `c.lissa_ma_ruht` (intro only); u22 `c.kaan_byishtghil` (tip only), `c.shu_kaan_hon`, `w.hmaar` (distractor only); u23 `c.mish_mumkin` (tip only); u24 `c.3ashaan_shu`, `w.qissa` (only inside the story phrase).
- Why it matters: the item enters FSRS as "seen" with no retrieval; generated reviews later test it cold.
- Fix: one recognition + one production use per item in its lesson, or demote it to a tip example (remove from newItems).

### CC-X04 Bare Arabic inside Hebrew `he` glosses of grammar items
- Severity: low · Confidence: high · Status: KNOWN(K31, remaining instances)
- Location: items.u21.yaml `g.adjective` he "(-ة) … (-ين)", `g.afal` he "משקל أفعل … من"; items.u22.yaml `g.kaan_b` he "كان + הווה".
- Fix: wrap in `{ar:…}`.

### CC-X05 Hear-also entries that are not pronunciation variants
- Severity: low · Confidence: high · Status: NEW
- Location: items.u17.yaml:510 `c.sabht` (see CC-1701), items.u17.yaml:171 `c.katabt` hearAlso `كتبتُ` "כתבתי של בית הספר" (MSA, already in msaContrast); items.u20.yaml:371 `بعد بكرة` "כתיב עם ה" (spelling, identical sound); items.u24.yaml:251 `لما` (same translit לַמַּא); items.u18.yaml:415, u24.yaml:91 region "ق כפרי = k/q" with ק only.
- Why it matters: "🗣️ תשמעו גם" should list what a learner will actually hear; MSA and spelling entries mislead.
- Fix: remove the MSA/spelling rows; for ق give both כַּאל (k) and קַאל (q) or say "q (דרוזים)".

### CC-X06 Loanwords with ص transliterated with ס (باص בַּאס, صالون סַאלוֹן)
- Severity: nit · Confidence: medium · Status: NEW
- Location: items.u13 `w.baas`, items.u14 `w.salon`, used in u18 l3/l5/l6, u21 l4/l5, u22 l2/l3/l6.
- Why: §4 maps ص→צ; consistent across the course, so likely a deliberate loanword choice, but it is undocumented and not `translitOverride`.
- Fix: document the loanword exception in docs/04 §4 or switch to בַּאצ / צַאלוֹן.

---

## U17 · מה עשית אתמול?

### CC-1701 سبحت taught as "שַׁבַּחְת" (ש) in the tip and as a hear-also
- Severity: high · Confidence: high · Status: NEW
- Location: content/units/u17-yesterday/l5.yaml:34; content/lexicon/items.u17.yaml:509-512
- Evidence: tip: `המילה {ar:سبحت} (שַׁבַּחְת) פירושה "שחיתי"`; lexicon hearAlso `ar: سبحت, heTranslit: שַׁבַּחְת, region: מיפוי שגוי ס→ש`.
- Why it matters: س is /s/. The tip shows the wrong transliteration on the card that introduces the word, and the hear-also (an authoring note, "wrong mapping", pasted as data) tells the learner Arabs also say "shabaḥt". Same class as K3 (u12 "س sounds like ש"), which was rated high. The lexicon item and the wwys option use the right סַבַּחְת, so the card contradicts them.
- Fix: tip `המילה {ar:سبحت} (סַבַּחְת) פירושה "שחיתי", ולא "שיבחתי".`; delete the hearAlso row.

### CC-1702 u17.l4 listen_select explanation refers to a word the learner did not hear
- Severity: medium · Confidence: high · Status: NEW
- Location: content/units/u17-yesterday/l4.yaml:49-57
- Evidence: prompt `c.akal` (audio: أكل alone), options include אוכל / הוא אכל; explainHe `"כשיש אחריו חומוס, זה פועל: הוא אכל."`
- Why it matters: there is no حمص in the audio; the only cue is the vowel (ʔakal vs ʔakel, `w.akel`), which the feedback never names, so the learner can't learn the distinction.
- Fix: explainHe `"אַכַל, עם a בסוף, הוא הפועל 'הוא אכל'. השם 'אוכל' הוא אַכֶל."`, or change the prompt to `كريم أكل حمص` (exists in the lesson).

### CC-1703 "الجمعة اللي فاتت is a fixed expression, always exactly so"
- Severity: low · Confidence: high · Status: NEW
- Location: content/units/u17-yesterday/l2.yaml:52
- Evidence: `{ar:الجمعة اللي فاتت} … הוא ביטוי קבוע, ולכן אומרים אותו תמיד בדיוק כך.`
- Why: فاتت agrees with the feminine noun; the spec itself lists `السبت اللي فات`. "Always exactly so" will make learners say *السبت اللي فاتت* in u20+.
- Fix: `…לומדים אותו כביטוי אחד. ({ar:فاتت} כי {ar:الجمعة} נקבה; על שבוע אומרים {ar:الأسبوع اللي فات}.)` — or simply drop the "always" sentence.

### CC-1704 u17.l5 dialogue: non sequiturs
- Severity: low · Confidence: medium · Status: NEW (learner report "u17.l5 dialogue" is about speakers, different)
- Location: content/units/u17-yesterday/l5.yaml:96-113
- Evidence: after the user says he cooked lunch and drank coffee, Samira: `تمام. إحنا أكلنا سوا.` ("we ate together"), then the user: `قبل شوي لعبت رياضة` with no question, then Samira `أنا درست. كريم كتب برنامج.`
- Fix: Samira `تمام! وقبل شوي شو عملت؟ / شو عملتي؟` before the tile line, and `أنا درست، وكريم كتب برنامج.` as her own news (needs native check for flow).

### CC-1705 u17.l6 story: `كتير!` as a reaction to a menu; `بطبخ كمان` ambiguous
- Severity: low · Confidence: medium · Status: NEW
- Location: content/units/u17-yesterday/l6.yaml:126, 151
- Evidence: Karim lists rice, potatoes, tomatoes; Samira: `كتير!` ("a lot!"). Ending `تعالي بكرا. بطبخ كمان.` glossed "אני אבשל עוד".
- Fix: `يا سلام!` or `زاكي!` (needs native check for an existing item; `w.zaaki` exists) ; `بطبخ كمان مرّة` ("I'll cook again"), needs native check.

### CC-1706 كلت hear-also transliterated כִּלְת
- Severity: low · Confidence: medium · Status: NEW
- Location: content/lexicon/items.u17.yaml:82-84
- Evidence: `كلت · כִּלְת`; native responses (native-review-u12-u20/1.md q44) give كلت as כַּלְת (kalt).
- Fix: כַּלְת — needs native check.

### CC-1707 Tile order: fronted/final time adverb not accepted
- Severity: low · Confidence: high · Status: NEW
- Location: u17/l2.yaml:66-83 (`أنا طبخت مبارح`, `الجمعة اللي فاتت لعبت رياضة`), u20/l2.yaml:43-72, u20/l4.yaml:79-105, u22/l3.yaml:72-80, u24/l2.yaml:64-72
- Evidence: other lessons accept both orders (u20.l1, u23.l1 alsoAccept `بكرا …` / `… بكرا`); these do not.
- Fix: add the alternative order as `alsoAccept` (e.g. `مبارح طبخت`, `لعبت رياضة الجمعة اللي فاتت`, `رح نروح على البحر في الصيف`, `رح أروح على عكّا بعد بكرا`).

### CC-1708 Stale TODO / culture-card wording after the story rewrites
- Severity: nit · Confidence: high · Status: KNOWN(K26, leftovers)
- Location: u17/unit.yaml:23-25 (formatter notes on a 3-speaker story and read_select questions that no longer exist); u19/unit.yaml:25 (distractors "لم, لن, ليس" — now مش, رح, شو); u22/unit.yaml:13 ("סבתא מספרת על הכפר" story); u17/unit.yaml:94-95 culture card ("ולכן בסיפור כרים מספר מה עשה مبارح" — non sequitur after "Friday").
- Fix: delete/refresh the comments; rewrite the card sentence.

## U18 · עבר, פעלים חלשים

### CC-1801 Hebrew error: "{שאל|שאלי} אותך"
- Severity: medium · Confidence: high · Status: NEW
- Location: content/units/u18-weak-past/l1.yaml:129
- Evidence: `situationHe: "{שאל|שאלי} אותך לאן הלכת, והלכת הביתה. מה {תגיד|תגידי}?"` — imperative "ask (m/f) you".
- Fix: `"שואלים אותך לאן הלכת, והלכת הביתה. מה {תגיד|תגידי}?"`

### CC-1802 حكى / حكت glossed only "סיפר / סיפרה" though the unit uses "דיבר"
- Severity: medium · Confidence: high · Status: NEW
- Location: content/lexicon/items.u18.yaml:507-514 (`c.haka`), :265-290 (`g.past_weak` heExamples "הוא סיפר / היא סיפרה / סיפרתי"); used as "ג'ודי דיברה עברית" in l4.yaml:92-95
- Why: generated reviews ask "הוא סיפר" (askedForm first part) while the lessons teach حكى = speak; the core meaning in this dialect is "speak/talk".
- Fix: he[0] `הוא דיבר / היא דיברה`, he[1] `הוא סיפר / היא סיפרה`; heExamples "הוא דיבר (סיפר)" etc.

### CC-1803 say_he_to_ar "אני אמרתי: בסדר" → only `أنا قلت: منيح`
- Severity: low · Confidence: medium · Status: NEW
- Location: content/units/u18-weak-past/l5.yaml:152-156 (also l4 speak:110, dialogue:141)
- Why: "בסדר" maps first to ماشي / تمام / طيّب (all known); a learner saying قلت: ماشي is marked wrong. منيح = "טוב".
- Fix: promptHe `אני אמרתי: טוב` everywhere, or alsoAccept `أنا قلت: تمام` / `أنا قلت: ماشي`.

### CC-1804 speak_respond "شو قال كريم؟" accepts one sentence only
- Severity: low · Confidence: high · Status: NEW
- Location: content/units/u18-weak-past/l4.yaml:124-131
- Evidence: expected only `كريم قال: أنا رحت.`; the same lesson's tip models `قال: أنا رحت.` and `كريم قال: رحت.`
- Fix: add both as expected.

### CC-1805 u18.l5 dialogue: chain of unrelated answers ending in a goodbye mid-answer
- Severity: low · Confidence: medium · Status: NEW
- Location: content/units/u18-weak-past/l5.yaml:87-151
- Evidence: `مين إجا؟` → "Karim came from work. We went together."; `وإنتَ شو قلت؟` → `أنا قلت: منيح. وصرت تعبان. مع السلامة.`
- Fix: split the last turn (Samira `يلّا، مع السلامة` line) and make "مين إجا معك؟" the question (needs native check).

### CC-1806 Hebrew calque "הלכנו באוטובוס"
- Severity: nit · Confidence: high · Status: NEW
- Location: u18/l6.yaml:81-82 phrase gloss; u18/l5.yaml:86 hint "הלכתי לחיפה באוטובוס"
- Fix: "נסענו באוטובוס" / "נסעתי לחיפה באוטובוס" (the Arabic stays راح).

### CC-1807 explainHe for إجا contrasts it with أجي by a feature both share
- Severity: nit · Confidence: high · Status: NEW
- Location: content/units/u18-weak-past/l2.yaml:28
- Evidence: `היא מתחילה באל"ף, ושונה מהצורה {ar:أجي}.`
- Fix: `'{ar:إجا} (אִגַ'א) פירושה "הוא בא", בעבר. {ar:أجي} (אַגִ'י) היא "שאבוא", אחרי {ar:بدّي} או {ar:رح}.'`

## U19 · שלילה בכל הזמנים

### CC-1901 Phrase gloss contradicts the unit's own مش رح / مش رايح distinction
- Severity: low · Confidence: high · Status: NEW
- Location: content/units/u19-negation/l6.yaml:78-79
- Evidence: `مش رح أروح هلّق.` glossed "אני לא הולך עכשיו" — l3's tip teaches مش رح أروح = "לא אלך", مش رايح = "לא הולך עכשיו".
- Fix: gloss `אני לא אלך עכשיו.`

### CC-1902 u19.l5 dialogue logic
- Severity: low · Confidence: medium · Status: NEW
- Location: content/units/u19-negation/l5.yaml:122-199
- Evidence: user: "I didn't go to work. The bus didn't come." → Samira `ليش ما رحت؟` → user repeats `الباص ما إجا. وأنا لسّا ما أكلت.`; Samira `لسّا؟` → `لسّا ما نمت…` (TODO line 22 already doubts it).
- Fix: first user line only `ما رحت على الشغل.`; replace Samira's `لسّا؟` with `وأكلت؟ / وأكلتي؟` and adapt (needs native check).

### CC-1903 Malformed base `ar` of a gendered dialogue line
- Severity: nit · Confidence: high · Status: NEW
- Location: content/units/u19-negation/l5.yaml:189-190
- Evidence: `ar: لسّا ما نمت. صرت تعبان. / صرت تعبانة. ما زبط ولا إشي. مع السلامة.` (the slash splits mid-text; heTranslit likewise).
- Fix: base = full m form ` / ` full f form, like every other gendered line.

### CC-1904 say_he_to_ar "אני לא אלך לעבודה" rejects ما رح
- Severity: low · Confidence: high · Status: NEW
- Location: content/units/u19-negation/l4.yaml:128-135
- Evidence: alsoAccept only `مش رح…`; u19.l3 type_ar for "אני לא אלך" accepts `ما رح أروح` (native: both used).
- Fix: alsoAccept `أنا ما رح أروح على الشغل.` and `ما رح أروح على الشغل.`

### CC-1905 لسّا glossed only "עוד לא"; hear-also لسه transliterated לִסֶּה
- Severity: low · Confidence: medium · Status: NEW
- Location: content/lexicon/items.u19.yaml:361-373
- Why: لسّا alone = "not yet" only as a one-word answer; elsewhere it is "still" (لسّا تعبان), which the gloss will make learners mistranslate. Egyptian لسّه is pronounced lissa, not lisse.
- Fix: he `עוד לא (כתשובה)`, `עדיין`; hearAlso translit לִסַּה or remove (needs native check).

### CC-1906 Culture card oversimplifies the ما/مش rule
- Severity: nit · Confidence: high · Status: NEW
- Location: content/units/u19-negation/unit.yaml:93
- Evidence: `{ar:ما} באה לפני פועל, ו-{ar:مش} באה לפני שם ולפני {ar:رح}` — omits في/عندي/بدّي (ما) and participles (مش رايح), which the grammar tip includes.
- Fix: copy the grammar tip's list.

### CC-1907 g.negation intro card (l3) shows لسّا ما before لسّا is taught (l4)
- Severity: nit · Confidence: high · Status: NEW
- Location: content/lexicon/items.u19.yaml:344 (introducedIn u19.l3), c.lissa introducedIn u19.l4
- Fix: drop `لسّا ما` from g.negation or move g.negation's intro to l4.

## U20 · מה תעשה מחר?

### CC-2001 Grammar tip says the verb does not change after رح
- Severity: medium · Confidence: high · Status: NEW
- Location: content/units/u20-future-plans/unit.yaml:68-72; l2.yaml:33-37
- Evidence: `בעברית הפועל עצמו משתנה בעתיד. בערבית לא משנים אותו, אלא שמים לפניו {ar:رح}.`; l2: `בעברית העתיד נמצא בתוך הפועל (ילך, נלך). בערבית הוא מילה נפרדת`.
- Why: the verb *does* change: the ب drops (بروح → رح أروح) and it takes person prefixes أ/ت/ي/ن — the very prefixes of Hebrew future א/ת/י/נ (أروح ~ אלך, يروح ~ ילך, نروح ~ נלך). Saying "don't change it" invites the classic error *رح بروح*, and wastes the best Hebrew bridge of the unit. (l1's tip_card does say "בלי ب" correctly.)
- Fix (grammarTip, ≤40 words): `{ar:رح أروح} = "אני אלך". אחרי {ar:رح} הפועל בלי {ar:ب}, ועם תחילית כמו בעתיד העברי: {ar:أروح} אלך, {ar:تروح} תלך, {ar:يروح} ילך, {ar:نروح} נלך.` and align the l2 tip.

### CC-2002 `بوعدك / بوعدكِ` keyed to the learner's gender
- Severity: high · Confidence: high · Status: NEW (K1 class: addressee vs learner)
- Location: content/lexicon/items.u20.yaml:443-458
- Evidence: byGender m `بوعدك`, f `بوعدكِ`; he `אני מבטיח לך / אני מבטיחה לך` (speaker gender). The ending marks the **addressee** (u20.l4 translate_select does it right: "(מדברים עם גבר)" → بوعدك).
- Why: a woman learner's intro card, audio and generated say_he_to_ar teach her to say بوعدكِ to everyone; the Hebrew implies the form follows the speaker.
- Fix: one item `بوعدك / بوعدِك` without byGender, he[0] `אני מבטיח לך (לגבר) / … (לאישה)`, or two items; explain in the tip "הסיומת לפי מי ששומע". Check lessons using it (l5:135 user to Samira بوعدكِ is right).

### CC-2003 "אני אוכל" for رح آكل is read as present tense
- Severity: low · Confidence: high · Status: NEW
- Location: content/units/u20-future-plans/l1.yaml:66, 87; lexicon items.u20.yaml:44 he `אני אוכל (את הארוחה, בעתיד)`
- Why: unpointed אוכל = present "I eat"; the gloss parenthesis is cryptic.
- Fix: `אני אֹכַל` (pointed) everywhere, lexicon he `אני אֹכַל (בעתיד)`.

### CC-2004 `ناوي أسبح على البحر` — new, unreviewed Arabic; "swim *to/at* the sea"
- Severity: medium · Confidence: medium · Status: NEW
- Location: content/units/u20-future-plans/l5.yaml:85-95
- Why: not copied from the course (ADR 0019 §1); the Hebrew "לשחות בים" is `بالبحر` / `في البحر`; `على البحر` = to the beach.
- Fix: target `ناوية أسبح.` / u20.l3 `ناوي أسبح` with promptHe "אני {מתכוון|מתכוונת} לשחות", or a native-checked `ناوي أسبح بالبحر`.

### CC-2005 Masculine-only "מה תעשה" in a situation
- Severity: low · Confidence: high · Status: KNOWN-class (K7)
- Location: content/units/u20-future-plans/l1.yaml:142
- Fix: `שואלים מה {תעשה|תעשי} מחר. התשובה: {אלך|אלך} הביתה.` (or "אני אלך הביתה").

### CC-2006 docs/04 §5 lists كان رح for U20; not taught, not tracked
- Severity: low · Confidence: high · Status: NEW (only in unit TODO 2)
- Location: docs/04-curriculum.md:190; u20/unit.yaml:2
- Fix: amend 04 §5 row 20 to point to U55 (07-syllabus), or add an open-items row.

### Also confirmed still open: K25 (u20.l5:141 `الأسبوع الجاي في الصيف. شو ناوي؟`), D10 (تاكل/آكل).

## U21 · לתאר אנשים ומקומות

### CC-2101 "أحلى ≠ אחלה" is false: Hebrew אחלה comes from أحلى
- Severity: medium · Confidence: high · Status: NEW
- Location: content/units/u21-describing-people-places/l4.yaml:53-58
- Evidence: title `⚠ {ar:أحلى} היא יפה יותר, לא אחלה`; body `בעברית "אחלה" פירושו "מצוין", אבל {ar:أحلى} … "יפה יותר"`.
- Why: it is a true cognate, not a false friend; أحلى is also the superlative/exclamation used just like "אחלה" (أحلى يوم, أحلى إشي!). Teaching the opposite costs a free bridge.
- Fix: title `{ar:أحلى}: מכאן בא "אחלה"`; body `"אחלה" בעברית הגיע מ-{ar:أحلى}. עם {ar:من} אחריה היא "יפה / טעים יותר": {ar:القهوة أحلى من الشاي}. "טוב יותר" אומרים {ar:أحسن}.`

### CC-2102 ما شاء الله rendered "יפה, ויהיה במזל"
- Severity: low · Confidence: medium · Status: NEW
- Location: content/units/u21-describing-people-places/unit.yaml:90-94
- Why: the formula means "what God willed" and works like "בלי עין הרע / כן ירבו"; "ויהיה במזל" is neither; "לא אומרים מחמאה גדולה בלי המילים האלה" overgeneralises (TODO 24).
- Fix: `{ar:ما شاء الله} ("מה שאלוהים רצה") נאמר עם מחמאה, כמו "בלי עין הרע".` (needs native check on usage across communities).

### CC-2103 speak_respond "شو لونها؟" accepts only `لونها أزرق`
- Severity: low · Confidence: medium · Status: NEW (unit TODO 2)
- Location: content/units/u21-describing-people-places/l3.yaml:89-96
- Why: the natural short answer about a car is `زرقا` / `السيّارة زرقا`; both are known items.
- Fix: add `زرقا.` and `السيّارة زرقا.` to expected (needs native check).

### CC-2104 u21.l5 dialogue: "the old apartment" appears from nowhere; redundant line
- Severity: nit · Confidence: medium · Status: NEW
- Location: content/units/u21-describing-people-places/l5.yaml:121-135
- Evidence: user `هي أحلى من الشقة القديمة` (no old apartment mentioned); Karim `الشقة هون في حيفا. بكرا الصبح؟` after asking "do you want an apartment in Haifa?".
- Fix: user first line `… شقتي قديمة.` is not possible (no possessive), so hint "יותר יפה מהדירה הישנה שלך"; Karim `بدّك تشوفها؟` needs an item — native check.

### CC-2105 `بيضا` transliterated בֵּיצ'א (no vowel on final alef)
- Severity: nit · Confidence: high · Status: NEW
- Location: content/lexicon/items.u21.yaml:645, 652
- Fix: בֵּיצַ'א (pattern of חַמְרַא, זַרְאַא).

### Also confirmed still open: K28 (شاطرة -e; شقة without shadda), K30 (سودا), K34 (u21.l6:66 `قريب من هون`).

## U22 · הייתי / היה לי

### CC-2201 fill_gap may reject a correct agreement (الناس كانت)
- Severity: low · Confidence: medium · Status: NEW (unit TODO 28)
- Location: content/units/u22-was-had/l4.yaml:119-129
- Why: Levantine often treats الناس as feminine singular collective (الناس كانت مبسوطة); كانت is a distractor.
- Fix: replace distractor كانت by كنت (needs native check).

### CC-2202 Dictation accepts a form the audio does not say
- Severity: low · Confidence: high · Status: KNOWN-adjacent (K33)
- Location: content/units/u22-was-had/l3.yaml:91-96
- Evidence: listen_type audio `c.kunt_bashtghil` (بشتغل), answers include `كنت أشتغل`, `كنت اشتغل`.
- Fix: drop the ب-less answers from the dictation (keep them in type_ar).

### CC-2203 `كنت جوعانة كتير` while still waiting to eat
- Severity: low · Confidence: medium · Status: NEW (story TODO 4)
- Location: content/units/u22-was-had/l6.yaml:139-145
- Fix: `صرت جوعانة كتير` or `أنا جوعانة كتير` (needs native check; both known items).

### CC-2204 Tip says "always كان before عندي" while hear-also lists كانت عندي
- Severity: nit · Confidence: high · Status: NEW
- Location: content/units/u22-was-had/l2.yaml:44; items.u22.yaml:167-170
- Fix: "בדרך כלל {ar:كان}".

### Also confirmed still open: N2 (طيّبين), N4 (word order), K30 (بتشتغلي translit).

## U23 · צריך, יכול, מותר

### CC-2301 Typing/recall keys miss common correct answers
- Severity: low · Confidence: medium · Status: NEW
- Location: content/units/u23-must-can-allowed/l3.yaml:96-106 (`مش مسموح أدخل هلّق`, `مسموح آكل هون` only), l4.yaml:125-132 (`ممنوع تدخّن هون` only)
- Why: `ممنوع التدخين هون` (unit TODO 19), `مسموحلي آكل هون؟` (TODO), `ممكن آكل هون؟` for "מותר לי…?" are natural.
- Fix: add as answers/alsoAccept after native check; see CC-X02 for the new target.

### CC-2302 Samira agrees to book the appointment with "بدّي" (want)
- Severity: low · Confidence: medium · Status: NEW (story TODO 3)
- Location: content/units/u23-must-can-allowed/l6.yaml:128
- Fix: `أكيد! رح أعمل موعد قبل الشغل.` (all items known).

### CC-2303 Culture card title "שלטים" but the card is about speech
- Severity: nit · Confidence: high · Status: NEW
- Location: content/units/u23-must-can-allowed/unit.yaml:103-107
- Fix: title "אסור, בעל פה".

### Also confirmed still open: N1 (תְּדַח'ֵּנִי), K34 (يا ممرّضة), A3.

## U24 · סיפור קצר על עצמי

### CC-2401 "שוּ עְמִלְת ג'וּדִי?" — first/second person form for "what did Judy do?"
- Severity: high · Confidence: high · Status: NEW
- Location: content/units/u24-short-story-about-me/l6.yaml:165-167
- Evidence: `questionAudio: ar: شو عملت جودي؟, heTranslit: שוּ עְמִלְת ג'וּדִי?`
- Why: she did = عِمْلَت ʕimlat (u17 spec: היא עִמְלַת), as كتبت כַּתְבַת. עְמִלְת = "I did / you did", so the line reads "What did you do, Judy?" — the learner is then asked to answer in the third person. The clip, keyed from this text, very likely says ʕmilt too (A5: this line was revoiced?).
- Fix: heTranslit `שוּ עִמְלַת ג'וּדִי?` (needs native check of vowelling) and a new ElevenLabs take; consider `شو عملت جودي في آخر الأسبوع؟`.

### CC-2402 Closing comprehension answer in the first person for a question about Judy
- Severity: medium · Confidence: high · Status: NEW (not N6, which covers the speak_respond)
- Location: content/units/u24-short-story-about-me/l6.yaml:152-163
- Evidence: promptHe "מה ג'ודי עשתה קודם, ומה אחר כך?"; answer `أوّل شي رحت على البحر، وبعدين أكلت بطّيخ.` heTranslit `… אַכַלְת` (I ate); the story says أكلنا.
- Fix: `أوّل شي جودي راحت على البحر، وبعدين أكلت بطّيخ.` with أكلت read אַכְלַת (she ate; needs native check), or keep first person and change the prompt to "מה ג'ודי סיפרה?".

### CC-2403 u24.l5 dialogue ending contradicts itself; أنام untaught
- Severity: low · Confidence: medium · Status: KNOWN(K23, new occurrence)
- Location: content/units/u24-short-story-about-me/l5.yaml:126-143
- Evidence: Samira `بس أنا فجأة صرت تعبانة هلّق!` → user `لازم تروحي عند الدكتور!` → Samira `أكيد! عشان هيك رح أنام بكّير.` ("sure, that's why I'll go to sleep early"); validator warns أنام unknown.
- Fix: Samira `أكيد! بكرا الصبح رح أروح عند الدكتور.` (known items).

### CC-2404 Tip: "عشان only before a verb" vs gloss "בגלל" and accepted `عشان عندي سخونة`
- Severity: low · Confidence: high · Status: NEW
- Location: content/units/u24-short-story-about-me/l2.yaml:41; items.u24.yaml:136-137; l2.yaml:123
- Fix: `{ar:عشان} + פועל = "כדי"; {ar:عشان} גם "כי", כמו {ar:لأنّو}.`

### CC-2405 type_ar "כשבאתי, ישנתי" accepts one order only
- Severity: low · Confidence: high · Status: NEW
- Location: content/units/u24-short-story-about-me/l3.yaml:106-111
- Fix: add `نمت لمّا جيت` and `أنا نمت لمّا جيت` (+ translits); the tile and say_he_to_ar of the same sentence accept both orders.

### CC-2406 عشان transliterated with a geminate ש (עַשַּׁאן)
- Severity: nit · Confidence: low · Status: NEW
- Location: content/lexicon/items.u24.yaml:134 and every use
- Fix: native check; if ʕašān, write עַשַאן.

### Also confirmed still open: N1 (וּפַגְ'אַה), K29 (ستّة), N6 (closing answers).

---

## Improvement ideas (u17–u24)

1. **Teach the Hebrew future-prefix bridge** in u20 (أروح/تروح/يروح/نروح ↔ אלך/תלך/ילך/נלך) and reuse it in u23 (لازم/بقدر + same forms); one tip card would prevent *رح بروح* and *لازم بروح*.
2. **A "who is speaking about whom" convention for gendered items**: lexicon items get `byGender` only for addressee or learner-self forms; 3rd-person and adjective pairs use "A / B"; add a validator heuristic (CC-X01).
3. **Spiral recall for Section 3**: per unit, 2–3 say_he_to_ar from Sections 1–2 rewritten in the unit's tense (verbatim targets that already exist, e.g. u17 `مبارح كنت في البيت` is u22 — so pick past forms already in u17–u18; u19 `ما عندي وقت`; u22 `كان عندي اجتماع`).
4. **High-frequency verbs still missing in the past units** and not in I35's catch-up list: وصلت ("I arrived"), نسيت (only u28), خلصت (only as خلّص u14), قعدت, اتّصلت; future time words الشهر الجاي / السنة الجاية. Candidates for u17/u18/u20 catch-up lessons (ADR 0023).
5. **Third-person feminine past of sound verbs** (كتبت katbat, عملت ʕimlat, أكلت ʔaklat) is taught only on كتبت; a short contrast drill (أكلت ʔakalt vs ʔaklat) would prevent CC-2401-type errors in content and in learners.
6. **Stories and dialogues**: several real_life dialogues in u17–u19 and u24 answer questions nobody asked (CC-1704, 1805, 1902, 2403); a native read-through focused only on turn-taking would lift naturalness cheaply.
7. **Open questions in unit.yaml comments** (≈200 TODO(native) lines in u17–u24) are not mirrored in open-items; the teacher answered several already (e.g. 2026-10 responses: رحت ruḥt, نمت nimt, حكت, ما رح also used, لسّا needs ما). Close the answered ones and move the rest into one K-row per unit.
